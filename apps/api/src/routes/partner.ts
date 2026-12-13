/**
 * Partner Portal Routes (AGENCY_ENGAGEMENT_SPEC §2.3/§9.1)
 *
 * Read-only partner-facing API for `/partner/app`. Mutating actions stay
 * admin-assisted during pilot (D6) — the §9.1 self-serve write surface
 * (merchants, feature grants, consent handshake) is Phase 2.
 *
 *   GET /me                        — resolve the caller's agency org
 *   GET /:orgId/billing/invoice/:period — wholesale invoice render (§9.4, D1)
 *   GET /:orgId/billing/payout/:period  — rev-share payout render (§9.4)
 *
 * Billing renders are org-member scoped (requireOrgMember) and refuse
 * non-agency orgs — an org-admin of a chain org cannot read partner ledgers.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { requireOrgMember, requireTenantAdmin } from '../middleware/permissions';
import { getPartnerLedgerService } from '../services/partner/PartnerLedgerService';
import { getPartnerConsentService } from '../services/partner/PartnerConsentService';
import { logger } from '../logger';

const router = Router();

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'period must be YYYY-MM');

function orgMetadata(meta: unknown): Record<string, any> {
  return meta && typeof meta === 'object' ? (meta as Record<string, any>) : {};
}

async function requireAgencyOrg(req: Request, res: Response): Promise<Record<string, any> | null> {
  const org = await prisma.organizations_list.findUnique({
    where: { id: req.params.orgId },
    select: { id: true, metadata: true },
  });
  if (!org) {
    res.status(404).json({ success: false, error: 'organization_not_found' });
    return null;
  }
  if (orgMetadata(org.metadata).type !== 'agency') {
    res.status(403).json({ success: false, error: 'not_an_agency_org' });
    return null;
  }
  return org;
}

/** GET /me — the caller's agency org (portal bootstrap: which org am I?). */
router.get('/me', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'authentication_required' });
    }

    // Explicit org memberships first — agency orgs only.
    const memberships = await prisma.user_organizations.findMany({
      where: { user_id: userId },
      select: {
        role: true,
        organizations_list: {
          select: { id: true, name: true, subscription_tier: true, subscription_status: true, metadata: true },
        },
      },
    });

    const agencyMembership = memberships.find(
      (m) => orgMetadata(m.organizations_list?.metadata).type === 'agency',
    );

    if (!agencyMembership?.organizations_list) {
      return res.status(404).json({ success: false, error: 'no_agency_org' });
    }

    const org = agencyMembership.organizations_list;
    const meta = orgMetadata(org.metadata);
    const tenants = await prisma.tenants.findMany({
      where: { organization_id: org.id },
      select: { id: true, name: true, slug: true, metadata: true, subscription_status: true, subscription_tier: true, trial_ends_at: true, is_demo: true },
      orderBy: { created_at: 'asc' },
    });

    // Active consent scopes per member tenant (§9.5.0 — pilot records are
    // admin-recorded 'signed_form' proofs).
    const authorizations = await prisma.$queryRaw<{ tenant_id: string; scope: string[] }[]>`
      SELECT tenant_id, scope FROM agency_client_authorizations
      WHERE organization_id = ${org.id} AND revoked_at IS NULL
    `;
    const scopeByTenant = new Map(authorizations.map((a) => [a.tenant_id, a.scope]));

    res.json({
      success: true,
      organization: {
        id: org.id,
        name: org.name,
        subscriptionTier: org.subscription_tier,
        subscriptionStatus: org.subscription_status,
        agencyTier: meta.agencyTier || 'certified',
        billingMode: meta.billingMode || 'platform_billed',
        whitelabel: meta.whitelabel === true,
      },
      orgRole: agencyMembership.role,
      heroTenantId: tenants.find((t) => orgMetadata(t.metadata).isHeroLocation === true)?.id ?? tenants[0]?.id ?? null,
      tenants: tenants.map((t) => ({ ...t, consentScopes: scopeByTenant.get(t.id) ?? [] })),
    });
  } catch (error) {
    logger.error('[Partner] /me failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to resolve partner org' });
  }
});

/** GET /:orgId/billing/invoice/:period — wholesale invoice render (D1). */
router.get('/:orgId/billing/invoice/:period', authenticateToken, requireOrgMember, async (req: Request, res: Response) => {
  try {
    if (!(await requireAgencyOrg(req, res))) return;
    const period = periodSchema.parse(req.params.period);
    const invoice = await getPartnerLedgerService().renderWholesaleInvoice(req.params.orgId, period);
    if (!invoice) return res.status(404).json({ success: false, error: 'organization_not_found' });
    res.json({ success: true, invoice });
  } catch (error: any) {
    const status = error?.name === 'ZodError' ? 400 : 500;
    res.status(status).json({ success: false, error: error?.message || 'Failed to render invoice' });
  }
});

/** GET /:orgId/billing/payout/:period — rev-share payout render. */
router.get('/:orgId/billing/payout/:period', authenticateToken, requireOrgMember, async (req: Request, res: Response) => {
  try {
    if (!(await requireAgencyOrg(req, res))) return;
    const period = periodSchema.parse(req.params.period);
    const payout = await getPartnerLedgerService().renderRevsharePayout(req.params.orgId, period);
    if (!payout) return res.status(404).json({ success: false, error: 'organization_not_found' });
    res.json({ success: true, payout });
  } catch (error: any) {
    const status = error?.name === 'ZodError' ? 400 : 500;
    res.status(status).json({ success: false, error: error?.message || 'Failed to render payout' });
  }
});

/**
 * GET /:orgId/clients/:tenantId/features — a member tenant's active feature
 * grants (tenant_feature_purchases). Read-only: grant writes stay
 * admin-assisted during pilot (§9.6/D6).
 */
router.get('/:orgId/clients/:tenantId/features', authenticateToken, requireOrgMember, async (req: Request, res: Response) => {
  try {
    if (!(await requireAgencyOrg(req, res))) return;
    const tenant = await prisma.tenants.findFirst({
      where: { id: req.params.tenantId, organization_id: req.params.orgId },
      select: { id: true, name: true, slug: true, subscription_tier: true, subscription_status: true, metadata: true, is_demo: true },
    });
    if (!tenant) {
      return res.status(404).json({ success: false, error: 'client_not_in_org' });
    }
    const grants = await prisma.$queryRaw<Array<{
      feature_key: string; source: string; status: string;
      purchased_at: string; expires_at: string | null; metadata: any;
    }>>`
      SELECT feature_key, source, status, purchased_at, expires_at, metadata
      FROM tenant_feature_purchases
      WHERE tenant_id = ${req.params.tenantId}
      ORDER BY feature_key
    `;
    res.json({ success: true, tenant, grants });
  } catch (error) {
    logger.error('[Partner] client features failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load client features' });
  }
});

/**
 * GET /managed-badge/:tenantId — PUBLIC. The §9.5.4 "Managed by [Agency]"
 * badge payload for storefront/listing/support surfaces. Derived from org
 * membership (an agency-managed tenant is one whose org is metadata.type
 * 'agency') — no auth, returns only the agency display name.
 */
router.get('/managed-badge/:tenantId', async (req: Request, res: Response) => {
  try {
    const tenant = await prisma.tenants.findUnique({
      where: { id: req.params.tenantId },
      select: { id: true, organization_id: true, metadata: true },
    });
    if (!tenant?.organization_id) {
      return res.json({ managed: false });
    }
    const org = await prisma.organizations_list.findUnique({
      where: { id: tenant.organization_id },
      select: { name: true, metadata: true },
    });
    if (!org || orgMetadata(org.metadata).type !== 'agency') {
      return res.json({ managed: false });
    }
    res.json({ managed: true, agencyName: org.name });
  } catch (error) {
    logger.error('[Partner] managed-badge failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ managed: false });
  }
});

/**
 * GET /client/:tenantId/authorizations — MERCHANT-facing: which agencies
 * hold consent on this tenant and for what scopes (§9.5.4 settings surface).
 */
router.get('/client/:tenantId/authorizations', authenticateToken, requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const rows = await getPartnerConsentService().listForTenant(req.params.tenantId);
    res.json({ success: true, authorizations: rows });
  } catch (error) {
    logger.error('[Partner] merchant authorizations failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load authorizations' });
  }
});

/**
 * POST /client/:tenantId/revoke-agency — MERCHANT-facing direct-transfer
 * path (§9.5.4). The tenant's OWNER/ADMIN revokes every active agency
 * authorization on their tenant; body { reason?, linkDisposition? }.
 * Does not unlink the tenant from the org — that stays an admin action
 * until the full transfer flow ships.
 */
router.post('/client/:tenantId/revoke-agency', authenticateToken, requireTenantAdmin, async (req: Request, res: Response) => {
  try {
    const actor = (req as any).user?.userId || (req as any).user?.id || 'merchant';
    const body = req.body || {};
    const n = await getPartnerConsentService().revokeForTenant(
      req.params.tenantId,
      actor,
      typeof body.reason === 'string' ? body.reason : 'merchant_revoked',
      ['cleared', 'retained_read_only'].includes(body.linkDisposition) ? body.linkDisposition : 'cleared',
    );
    res.json({ success: true, revoked: n });
  } catch (error) {
    logger.error('[Partner] merchant revoke failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to revoke agency access' });
  }
});

export default router;
