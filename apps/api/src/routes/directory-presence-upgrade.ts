/**
 * Directory Presence Upgrade Routes
 *
 *   GET  /api/tenant/:tenantId/upgrade/options — tier comparison for upgrade
 *   POST /api/tenant/:tenantId/upgrade         — initiate upgrade (free or Stripe)
 *
 * These routes let a claimed directory_presence tenant upgrade to a paid tier.
 * Free-tier upgrades are instant; paid-tier upgrades go through Stripe via
 * SubscriptionBillingService.subscribe.
 *
 * Merchant-communication pivot (D1): when the current tier is
 * `directory_presence` (the free gateway), the GET handler returns the
 * published package rungs — `discovery` (Get Nearby), `storefront` (Get
 * Seen), `omnichannel` (Get Sales), `professional` (Get Scale) — as peer
 * visibility surfaces with surface labels, instead of a flat sort_order
 * ladder. Storefront is the primary CTA. (The V3.1 Entry Presence triad —
 * presence/discovery/storefront — was retired in the pivot; presence is
 * inactive_legacy and must never be a new-upgrade target.)
 *
 * The option-building logic lives in DirectoryPresenceUpgradeOptionsService
 * and is shared with the claim accept response (claim handoff spec — the
 * claimant has no platform session, so the accept response embeds the
 * gateway upgrade preview directly).
 */
import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { getSubscriptionBillingService } from '../services/subscription/SubscriptionBillingService';
import { buildTenantUpgradeOptions } from '../services/DirectoryPresenceUpgradeOptionsService';

const router = Router();

/**
 * GET /api/tenant/:tenantId/upgrade/options
 * Returns the current tier and all upgrade-eligible tiers with feature deltas.
 */
router.get('/:tenantId/upgrade/options', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'authentication_required' });
    }

    // Load the tenant (existence check)
    const tenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });

    if (!tenant) {
      return res.status(404).json({ error: 'tenant_not_found' });
    }

    // Verify the user has access to this tenant
    const membership = await prisma.user_tenants.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
    });
    if (!membership) {
      return res.status(403).json({ error: 'no_tenant_access' });
    }

    const payload = await buildTenantUpgradeOptions(tenantId);

    res.json({
      success: true,
      currentTier: payload.currentTier,
      isGatewayUpgrade: payload.isGatewayUpgrade,
      upgradeOptions: payload.upgradeOptions,
      solutions: payload.solutions,
      establishedOffer: payload.establishedOffer ?? null,
    });
  } catch (error) {
    logger.error('[GET /api/tenant/:tenantId/upgrade/options] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/tenant/:tenantId/upgrade
 * Body: { targetTier: string, billingCycle?: 'monthly'|'annual', paymentMethodId?: string }
 *
 * Gateway rules (pivot-aligned):
 * - From directory_presence (gateway), only the published package tiers —
 *   discovery/storefront/omnichannel/professional — are valid targets.
 * - Paid tiers require a paymentMethodId — no free short-circuit to paid.
 * - Free tiers (billing_type = 'none') upgrade instantly via updateTenantTier.
 * - Paid tiers go through Stripe via SubscriptionBillingService.subscribe.
 */
router.post('/:tenantId/upgrade', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'authentication_required' });
    }

    const { targetTier, billingCycle = 'monthly', paymentMethodId, src } = req.body || {};
    if (!targetTier || typeof targetTier !== 'string') {
      return res.status(400).json({ error: 'target_tier_required' });
    }

    // Optional upgrade-page attribution (claim handoff spec — `src` query
    // param on the claim success CTA). Sanitized: short slug only.
    const upgradeSrc =
      typeof src === 'string' && /^[a-z0-9_-]{1,64}$/i.test(src) ? src : undefined;

    // Verify the user is an OWNER of this tenant
    const membership = await prisma.user_tenants.findFirst({
      where: { user_id: userId, tenant_id: tenantId },
    });
    if (!membership || (membership.role !== 'OWNER' && membership.role !== 'ADMIN')) {
      return res.status(403).json({ error: 'owner_or_admin_required' });
    }

    // Load target tier
    const targetTierRow = await prisma.subscription_tiers_list.findUnique({
      where: { tier_key: targetTier },
    });
    if (!targetTierRow || !targetTierRow.is_active) {
      return res.status(404).json({ error: 'tier_not_found' });
    }

    // Load current tenant tier to enforce gateway rules
    const currentTenant = await prisma.tenants.findUnique({
      where: { id: tenantId },
      select: { subscription_tier: true },
    });
    const currentTierKey = currentTenant?.subscription_tier;
    const isGatewayUpgrade = currentTierKey === 'directory_presence';

    // Only the published package rungs are valid self-serve targets for
    // merchant-ladder tenants. This prevents flipping to arbitrary tiers
    // bypassing the package picker — and must mirror the rungs offered by
    // buildTenantUpgradeOptions (pivot alignment: the retired V3.1 triad
    // list presence/discovery/storefront rejected omnichannel/professional
    // selections while still permitting demoted presence). The rung set also
    // blocks paid→directory_presence free flips, trial_* targets (trials go
    // through trial-setup), and self-serve organization/enterprise purchases
    // — the org-scope step is Get Franchised, sales-assisted. Managed tiers
    // (chain_*/organization/enterprise) are exempt: those accounts are
    // operator-driven, not self-serve.
    if (!/^(chain_|organization$|enterprise$)/.test(currentTierKey ?? '')) {
      if (!['discovery', 'storefront', 'deposits', 'omnichannel', 'professional'].includes(targetTier)) {
        return res.status(400).json({
          error: isGatewayUpgrade ? 'invalid_gateway_upgrade_target' : 'invalid_upgrade_target',
        });
      }
    }

    const billingService = getSubscriptionBillingService();
    const priceMonthly = Number(targetTierRow.price_monthly);

    // directory_presence is a free gateway (billing_type = 'none').
    // It cannot self-serve flip into a paid tier without a payment method.
    // Free-tier upgrade (price === 0) is only allowed for tiers with
    // billing_type = 'none' (e.g., directory_presence itself).
    if (priceMonthly === 0) {
      // Path E (TENANT_PACKAGE_TEMPLATE_SPEC §3.5): a gateway upgrade IS the
      // rung-selection motion — the template applies post-commit with
      // source='rung_selection' via updateTenantTier's autoApply hook.
      await billingService.updateTenantTier(
        tenantId, targetTier, undefined, billingCycle,
        isGatewayUpgrade ? 'rung_selection' : undefined,
      );

      audit({
        actor: userId,
        actorType: 'user',
        action: 'directory_tier_upgrade',
        payload: { tenantId, targetTier, billingCycle, free: true, ...(upgradeSrc ? { src: upgradeSrc } : {}) },
      });

      return res.json({
        success: true,
        tier: targetTier,
        status: 'active',
        message: 'upgraded',
      });
    }

    // Paid-tier upgrade — requires a payment method
    if (!paymentMethodId) {
      return res.status(400).json({ error: 'payment_method_required' });
    }

    const result = await billingService.subscribe(
      tenantId, targetTier, paymentMethodId, billingCycle,
      isGatewayUpgrade ? 'rung_selection' : undefined,
    );

    audit({
      actor: userId,
      actorType: 'user',
      action: 'directory_tier_upgrade',
      payload: { tenantId, targetTier, billingCycle, stripeSubscriptionId: result.stripeSubscriptionId, ...(upgradeSrc ? { src: upgradeSrc } : {}) },
    });

    res.json({
      success: result.success,
      tier: result.tier,
      status: result.status,
      activatedAt: result.activatedAt,
      stripeSubscriptionId: result.stripeSubscriptionId,
      requiresAction: result.requiresAction,
      clientSecret: result.clientSecret,
      error: result.error,
    });
  } catch (error) {
    logger.error('[POST /api/tenant/:tenantId/upgrade] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
