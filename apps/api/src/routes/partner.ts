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
import { authenticateToken, optionalAuth } from '../middleware/auth';
import { requireOrgMember, requireTenantAdmin } from '../middleware/permissions';
import { getPartnerLedgerService } from '../services/partner/PartnerLedgerService';
import { getPartnerConsentService } from '../services/partner/PartnerConsentService';
import { getPartnerLinkService, PartnerLinkService } from '../services/partner/PartnerLinkService';
import { getPartnerFeatureService } from '../services/partner/PartnerFeatureService';
import { getPartnerAnalyticsService } from '../services/partner/PartnerAnalyticsService';
import { getPartnerWebhookService, PARTNER_WEBHOOK_EVENTS } from '../services/partner/PartnerWebhookService';
import { getPartnerProgramService } from '../services/partner/PartnerProgramService';
import { resolveTenantAgencySignals } from '../utils/tenant-agency-signals';
import { andVisibleLocationTenants } from '../utils/seed-tenant-visibility';
import { getPartnerApiKeyService } from '../services/partner/PartnerApiKeyService';
import { getPartnerCertificationService } from '../services/partner/PartnerCertificationService';
import { CLAIM_LEGAL_DOCUMENTS, legalAcceptanceSchema } from '../lib/legal-documents';
import { audit } from '../audit';
import { logger } from '../logger';

const router = Router();

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'period must be YYYY-MM');

const createMerchantSchema = z.object({
  merchantEmail: z.string().email().max(255),
  tenantId: z.string().min(1).max(255).optional(),
  scope: z.array(z.enum(['claim', 'pos', 'billing', 'gbp'])).min(1).max(4),
  packageKey: z.string().min(1).max(64).optional(),
  retailPriceCents: z.number().int().min(0).optional(),
});

const setFeaturesSchema = z.object({
  grants: z.array(z.string().min(1).max(120)).max(200).optional(),
  revocations: z.array(z.string().min(1).max(120)).max(200).optional(),
  reason: z.string().max(500).optional(),
});

const createClaimSchema = z.object({
  seedId: z.string().min(1).max(60),
  merchantEmail: z.string().email().max(255).optional(),
});

const connectSchema = z.object({
  provider: z.enum(['clover', 'google']),
  emailMerchant: z.boolean().optional(),
});

/** Provider → consent scope (§9.5.2 vocabulary). */
const CONNECT_SCOPE = { clover: 'pos', google: 'gbp' } as const;

const registerWebhookSchema = z.object({
  url: z.string().min(8).max(2000),
  events: z.array(z.string().min(1).max(40)).min(1).max(8),
});

const patchMerchantSchema = z.object({
  retailPriceCents: z.number().int().min(0).nullable().optional(),
  packageKey: z.string().min(1).max(64).nullable().optional(),
}).refine((b) => b.retailPriceCents !== undefined || b.packageKey !== undefined, {
  message: 'nothing_to_update',
});

function orgMetadata(meta: unknown): Record<string, any> {
  return meta && typeof meta === 'object' ? (meta as Record<string, any>) : {};
}

async function requireAgencyOrg(req: Request, res: Response): Promise<Record<string, any> | null> {
  const org = await prisma.organizations_list.findUnique({
    where: { id: req.params.orgId },
    select: { id: true, partner_type: true, metadata: true },
  });
  if (!org) {
    res.status(404).json({ success: false, error: 'organization_not_found' });
    return null;
  }
  if ((org.partner_type ?? orgMetadata(org.metadata).type) !== 'agency') {
    res.status(403).json({ success: false, error: 'not_an_agency_org' });
    return null;
  }
  return org;
}

/** Resolve the caller's agency-org membership (the /me lookup, factored for
 *  the §9.5.2 invite routes that don't take an :orgId param). */
async function resolveAgencyMembership(userId: string): Promise<{ org: any; role: string } | null> {
  const memberships = await prisma.user_organizations.findMany({
    where: { user_id: userId },
    select: {
      role: true,
      organizations_list: { select: { id: true, name: true, partner_type: true, metadata: true } },
    },
  });
  const m = memberships.find((row) => (row.organizations_list?.partner_type ?? orgMetadata(row.organizations_list?.metadata).type) === 'agency');
  return m?.organizations_list ? { org: m.organizations_list, role: m.role } : null;
}

/** GET /me — the caller's agency org (portal bootstrap: which org am I?). */
router.get('/me', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'authentication_required' });
    }

    // Explicit org memberships first — any partner kind (agency or
    // white_label); kind-specific surfaces gate on feature keys after this.
    const memberships = await prisma.user_organizations.findMany({
      where: { user_id: userId },
      select: {
        role: true,
        organizations_list: {
          select: { id: true, name: true, subscription_tier: true, subscription_status: true, partner_type: true, metadata: true },
        },
      },
    });

    const agencyMembership = memberships.find(
      (m) => (m.organizations_list?.partner_type ?? orgMetadata(m.organizations_list?.metadata).type) != null,
    );

    if (!agencyMembership?.organizations_list) {
      return res.status(404).json({ success: false, error: 'no_agency_org' });
    }

    const org = agencyMembership.organizations_list;
    const meta = orgMetadata(org.metadata);
    const tenants = await prisma.tenants.findMany({
      // Unclaimed seeds aren't clients yet — their home is the seeds cockpit.
      where: andVisibleLocationTenants({ organization_id: org.id }),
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

/** GET /merchants — §9.1 roster: linked tenants + active consent scopes. */
router.get('/merchants', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });

    const tenants = await prisma.tenants.findMany({
      // Unclaimed seeds aren't clients yet — their home is the seeds cockpit.
      where: andVisibleLocationTenants({ organization_id: membership.org.id }),
      select: { id: true, name: true, slug: true, metadata: true, subscription_status: true, subscription_tier: true, trial_ends_at: true, is_demo: true },
      orderBy: { created_at: 'asc' },
    });
    const authorizations = await prisma.$queryRaw<{ tenant_id: string; scope: string[] }[]>`
      SELECT tenant_id, scope FROM agency_client_authorizations
      WHERE organization_id = ${membership.org.id} AND revoked_at IS NULL
    `;
    const scopeByTenant = new Map(authorizations.map((a) => [a.tenant_id, a.scope]));
    res.json({ success: true, merchants: tenants.map((t) => ({ ...t, consentScopes: scopeByTenant.get(t.id) ?? [] })) });
  } catch (error) {
    logger.error('[Partner] merchants list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load merchants' });
  }
});

/**
 * PATCH /merchants/:tenantId — §9.1 member-tenant writes. v1 surface:
 * retailPriceCents + packageKey metadata (the wholesale ledger reads these).
 * Consent-gated on the 'billing' scope — these fields move money.
 */
router.patch('/merchants/:tenantId', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }

    const parsed = patchMerchantSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }

    const tenant = await prisma.tenants.findFirst({
      where: { id: req.params.tenantId, organization_id: membership.org.id },
      select: { id: true },
    });
    if (!tenant) return res.status(404).json({ success: false, error: 'client_not_in_org' });

    const consented = await getPartnerConsentService().hasScope(membership.org.id, tenant.id, 'billing');
    if (!consented) {
      return res.status(403).json({ success: false, error: 'consent_scope_missing', scope: 'billing' });
    }

    const patch: Record<string, any> = {};
    if (parsed.data.retailPriceCents !== undefined) patch.retailPriceCents = parsed.data.retailPriceCents;
    if (parsed.data.packageKey !== undefined) patch.packageKey = parsed.data.packageKey;

    await prisma.$executeRaw`
      UPDATE tenants
      SET metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb,
          updated_at = now()
      WHERE id = ${tenant.id}
    `;

    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.merchant.patched',
      payload: { orgId: membership.org.id, tenantId: tenant.id, patch },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[Partner] merchant patch failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to update merchant' });
  }
});

/**
 * POST /:orgId/clients/:tenantId/features — §4.2 per-client feature grants.
 * Writes tenant_feature_purchases (source='agency_grant') on the member
 * tenant; revocations set status='cancelled'; re-grants reactivate the row.
 * Consent-gated on 'billing' — grants move the wholesale ledger.
 */
router.post('/:orgId/clients/:tenantId/features', authenticateToken, requireOrgMember, async (req: Request, res: Response) => {
  try {
    if (!(await requireAgencyOrg(req, res))) return;
    const userId = (req as any).user?.userId || (req as any).user?.id;

    const parsed = setFeaturesSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    if (!parsed.data.grants?.length && !parsed.data.revocations?.length) {
      return res.status(400).json({ success: false, error: 'nothing_to_update' });
    }

    const tenant = await prisma.tenants.findFirst({
      where: { id: req.params.tenantId, organization_id: req.params.orgId },
      select: { id: true },
    });
    if (!tenant) return res.status(404).json({ success: false, error: 'client_not_in_org' });

    const consented = await getPartnerConsentService().hasScope(req.params.orgId, tenant.id, 'billing');
    if (!consented) {
      return res.status(403).json({ success: false, error: 'consent_scope_missing', scope: 'billing' });
    }

    const result = await getPartnerFeatureService().setFeatures({
      organizationId: req.params.orgId,
      tenantId: tenant.id,
      grants: parsed.data.grants,
      revocations: parsed.data.revocations,
      grantedBy: userId,
      reason: parsed.data.reason,
    });

    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.client_features.set',
      payload: { orgId: req.params.orgId, tenantId: tenant.id, ...result },
    });
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[Partner] set client features failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to update features' });
  }
});

/**
 * POST /:orgId/clients/:tenantId/connect — agency-initiated integration
 * connect (§9.1). Produces the provider OAuth URL for a consented client and
 * optionally emails it to the merchant's owner. Consent-gated: clover→'pos',
 * google→'gbp'. The merchant still completes OAuth with their own provider
 * credentials — the scope authorizes the agency to initiate, not to provide
 * the merchant's sign-in.
 */
router.post('/:orgId/clients/:tenantId/connect', authenticateToken, requireOrgMember, async (req: Request, res: Response) => {
  try {
    if (!(await requireAgencyOrg(req, res))) return;
    const userId = (req as any).user?.userId || (req as any).user?.id;

    const parsed = connectSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const provider = parsed.data.provider;

    const tenant = await prisma.tenants.findFirst({
      where: { id: req.params.tenantId, organization_id: req.params.orgId },
      select: { id: true },
    });
    if (!tenant) return res.status(404).json({ success: false, error: 'client_not_in_org' });

    const scope = CONNECT_SCOPE[provider];
    const consented = await getPartnerConsentService().hasScope(req.params.orgId, tenant.id, scope);
    if (!consented) {
      return res.status(403).json({ success: false, error: 'consent_scope_missing', scope });
    }

    const result = await getPartnerLinkService().initiateIntegrationConnect({
      organizationId: req.params.orgId,
      tenantId: tenant.id,
      provider,
      initiatedBy: userId,
      emailMerchant: parsed.data.emailMerchant,
    });

    if (!result.ok) {
      return res.status(result.error === 'already_connected' ? 409 : 400)
        .json({ success: false, error: result.error });
    }

    await audit({
      actor: userId,
      actorType: 'user',
      action: `partner.${provider}_connect.initiated`,
      payload: { orgId: req.params.orgId, tenantId: tenant.id, emailSent: result.emailSent },
    });

    res.json({ success: true, connectUrl: result.connectUrl, emailSent: result.emailSent, emailedTo: result.emailedTo });
  } catch (error) {
    logger.error('[Partner] client connect failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to initiate connect' });
  }
});

/**
 * GET /managed-badge/:tenantId — PUBLIC. The §9.5.4 "Managed by [Agency]"
 * badge payload for storefront/listing/support surfaces. Derived from org
 * membership (an agency-managed tenant is one whose org is metadata.type
 * 'agency') — no auth, returns only the agency display name.
 *
 * `linked` is the wider partner-signal set — agency-org membership OR an
 * `agencyOrgId` metadata link OR any consent row (active or revoked). The
 * tenant settings "Agency Management" card gates on it: a merchant with no
 * agency relationship shouldn't see the card at all. Booleans only —
 * no internal IDs or emails leak on this public route.
 */
router.get('/managed-badge/:tenantId', async (req: Request, res: Response) => {
  try {
    const tenant = await prisma.tenants.findUnique({
      where: { id: req.params.tenantId },
      select: { id: true, organization_id: true, metadata: true },
    });
    if (!tenant) {
      return res.json({ managed: false, linked: false });
    }
    const signals = await resolveTenantAgencySignals(tenant);
    res.json({ managed: signals.managed, agencyName: signals.agencyName, linked: signals.linked });
  } catch (error) {
    logger.error('[Partner] managed-badge failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ managed: false, linked: false });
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

/* ─── §9.5.2 consent handshake ───────────────────────────────────────────
 * POST /merchants creates the pending link (tenant.organization_id NOT yet
 * set) and emails the merchant a consent link; the public /consent/:token
 * endpoints carry the merchant-side flow. The mutating gate for all future
 * self-serve writes is PartnerConsentService.hasScope — an accepted invite
 * is what creates that consent.
 */

/** POST /merchants — initiate "Onboard client" (§9.5.2 step 1). */
router.post('/merchants', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });

    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }

    const parsed = createMerchantSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const body = parsed.data;

    const result = await getPartnerLinkService().createInvitation({
      organizationId: membership.org.id,
      invitedBy: userId,
      merchantEmail: body.merchantEmail,
      tenantId: body.tenantId,
      scope: body.scope,
      packageKey: body.packageKey,
      retailPriceCents: body.retailPriceCents,
    });

    if (!result.ok) {
      const status =
        result.error === 'merchant_not_found' ? 404
        : result.error === 'merchant_ambiguous' || result.error === 'consent_exists'
          || result.error === 'tenant_already_linked' || result.error.startsWith('invite_pending') ? 409
        : 400;
      return res.status(status).json({ success: false, error: result.error, candidates: result.candidates });
    }

    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.client_invite.created',
      payload: { orgId: membership.org.id, tenantId: result.invitation.tenant_id, scope: body.scope, emailSent: result.emailSent },
    });

    res.status(201).json({
      success: true,
      invitation: {
        id: result.invitation.id,
        tenantId: result.invitation.tenant_id,
        merchantEmail: result.invitation.merchant_email,
        scope: result.invitation.scope,
        status: result.invitation.status,
        expiresAt: result.invitation.expires_at,
      },
      emailSent: result.emailSent,
    });
  } catch (error) {
    logger.error('[Partner] create merchant invite failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to create client invite' });
  }
});

/** POST /merchants/claims — agency-initiated claim (§9.5.1 "claim new
 *  listing"): mint an agency-annotated claim token for an unclaimed seed and
 *  email the merchant the standard /place/claim link. The claim flow's OTP +
 *  owner verification is the §8.2 consent; on acceptance the tenant links to
 *  this org (DirectoryClaimService → PartnerLinkService.activateFromClaim). */
router.post('/merchants/claims', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });

    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }

    const parsed = createClaimSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }

    const result = await getPartnerLinkService().createClaimInvite({
      organizationId: membership.org.id,
      invitedBy: userId,
      seedId: parsed.data.seedId,
      merchantEmail: parsed.data.merchantEmail,
    });

    if (!result.ok) {
      const status =
        result.error === 'seed_not_found' ? 404
        : result.error === 'seed_already_claimed' || result.error === 'tenant_already_linked'
          || result.error === 'client_already_onboard' || (result.error || '').startsWith('claim_invite_pending') ? 409
        : 400;
      return res.status(status).json({ success: false, error: result.error });
    }

    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.claim_invite.created',
      payload: { orgId: membership.org.id, seedId: parsed.data.seedId, emailSent: result.emailSent },
    });

    res.status(201).json({
      success: true,
      claimUrl: result.claimUrl,
      expiresAt: result.expiresAt,
      emailSent: result.emailSent,
      businessName: result.businessName,
      operatorApprovalRequired: result.operatorApprovalRequired,
    });
  } catch (error) {
    logger.error('[Partner] create claim invite failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to create claim invite' });
  }
});

/** GET /merchants/claims — the agency's pending/resolved claim invites. */
router.get('/merchants/claims', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const claims = await getPartnerLinkService().listClaimInvites(membership.org.id);
    res.json({ success: true, claims });
  } catch (error) {
    logger.error('[Partner] list claim invites failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load claim invites' });
  }
});

/** GET /seeds/search?q= — unclaimed published/invited seeds for the
 *  "claim a listing" picker. Org-member scoped. */
router.get('/seeds/search', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const q = String(req.query.q || '').trim();
    if (q.length < 2) return res.json({ success: true, seeds: [] });
    const seeds = await getPartnerLinkService().searchClaimableSeeds(membership.org.id, q);
    res.json({ success: true, seeds });
  } catch (error) {
    logger.error('[Partner] seed search failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to search listings' });
  }
});

/** GET /analytics — §9.1 aggregated org metrics (roster mix, consent
 *  coverage, onboarding funnel, ledger revenue). Optional ?period=YYYY-MM
 *  overrides the current-month wholesale figure. */
router.get('/analytics', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });

    const periodQ = typeof req.query.period === 'string' ? req.query.period : undefined;
    if (periodQ && !periodSchema.safeParse(periodQ).success) {
      return res.status(400).json({ success: false, error: 'invalid_period' });
    }
    const analytics = await getPartnerAnalyticsService().resolve(membership.org.id, periodQ);
    res.json({ success: true, analytics });
  } catch (error) {
    logger.error('[Partner] analytics failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load analytics' });
  }
});

/** POST /webhooks — §9.1 endpoint registration. HTTPS only, curated event
 *  vocabulary + '*'. The signing secret is returned once — rotate it via
 *  POST /webhooks/:id/rotate-secret. */
router.post('/webhooks', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }

    const parsed = registerWebhookSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }

    const result = await getPartnerWebhookService().registerEndpoint({
      organizationId: membership.org.id,
      url: parsed.data.url,
      events: parsed.data.events,
      createdBy: userId,
    });
    if (!result.ok) {
      const status = result.error === 'endpoint_exists' ? 409 : result.error === 'endpoint_limit_reached' ? 429 : 400;
      return res.status(status).json({ success: false, error: result.error });
    }

    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.webhook.registered',
      payload: { orgId: membership.org.id, endpointId: result.endpoint!.id, url: parsed.data.url, events: parsed.data.events },
    });

    res.status(201).json({ success: true, endpoint: result.endpoint, signingSecret: result.signingSecret });
  } catch (error) {
    logger.error('[Partner] register webhook failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to register webhook' });
  }
});

/** GET /webhooks — endpoints (secrets never listed) + the event vocabulary. */
router.get('/webhooks', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const endpoints = await getPartnerWebhookService().listEndpoints(membership.org.id);
    res.json({ success: true, endpoints, eventTypes: PARTNER_WEBHOOK_EVENTS });
  } catch (error) {
    logger.error('[Partner] list webhooks failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load webhooks' });
  }
});

/** GET /webhooks/:endpointId/deliveries — recent delivery log. */
router.get('/webhooks/:endpointId/deliveries', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const deliveries = await getPartnerWebhookService().listDeliveries(membership.org.id, req.params.endpointId);
    res.json({ success: true, deliveries });
  } catch (error) {
    logger.error('[Partner] list deliveries failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load deliveries' });
  }
});

/** POST /webhooks/:endpointId/rotate-secret — mint a new signing secret. */
router.post('/webhooks/:endpointId/rotate-secret', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const result = await getPartnerWebhookService().rotateSecret(membership.org.id, req.params.endpointId);
    if (!result.ok) return res.status(404).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.webhook.secret_rotated',
      payload: { orgId: membership.org.id, endpointId: req.params.endpointId },
    });
    res.json({ success: true, signingSecret: result.signingSecret });
  } catch (error) {
    logger.error('[Partner] rotate webhook secret failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to rotate secret' });
  }
});

/** DELETE /webhooks/:endpointId — remove the endpoint (deliveries cascade). */
router.delete('/webhooks/:endpointId', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const result = await getPartnerWebhookService().deleteEndpoint(membership.org.id, req.params.endpointId);
    if (!result.ok) return res.status(404).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.webhook.deleted',
      payload: { orgId: membership.org.id, endpointId: req.params.endpointId },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[Partner] delete webhook failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to delete webhook' });
  }
});

/** GET /merchants/invitations — pending + resolved invites for the roster. */
router.get('/merchants/invitations', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const invitations = await getPartnerLinkService().listForOrg(membership.org.id);
    res.json({ success: true, invitations });
  } catch (error) {
    logger.error('[Partner] list invitations failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load invitations' });
  }
});

/** POST /merchants/invitations/:invitationId/resend — rotate token + re-email. */
router.post('/merchants/invitations/:invitationId/resend', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const result = await getPartnerLinkService().resend(membership.org.id, req.params.invitationId);
    if (!result.ok) return res.status(result.error === 'invitation_not_found' ? 404 : 409).json({ success: false, error: result.error });
    res.json({ success: true, emailSent: result.emailSent });
  } catch (error) {
    logger.error('[Partner] resend invite failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to resend invite' });
  }
});

/** POST /merchants/invitations/:invitationId/cancel — withdraw a pending invite. */
router.post('/merchants/invitations/:invitationId/cancel', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const result = await getPartnerLinkService().cancel(membership.org.id, req.params.invitationId, userId);
    if (!result.ok) return res.status(409).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.client_invite.cancelled',
      payload: { orgId: membership.org.id, invitationId: req.params.invitationId },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[Partner] cancel invite failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to cancel invite' });
  }
});

/**
 * GET /consent/:token — PUBLIC. The consent page's bootstrap: agency name,
 * business, requested scopes, masked email, expiry + the current legal doc
 * versions the acceptance must carry (CLAIM_LEGAL_DOCUMENTS).
 */
router.get('/consent/:token', async (req: Request, res: Response) => {
  try {
    const summary = await getPartnerLinkService().summaryByToken(req.params.token);
    if (!summary.ok) {
      const status = summary.error === 'invalid_token' ? 404 : 410;
      return res.status(status).json({ success: false, error: summary.error });
    }
    res.json({ success: true, ...summary, legalDocuments: CLAIM_LEGAL_DOCUMENTS });
  } catch (error) {
    logger.error('[Partner] consent summary failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load consent request' });
  }
});

/** POST /consent/:token/send-otp — PUBLIC. Emails a fresh 10-min code. */
router.post('/consent/:token/send-otp', async (req: Request, res: Response) => {
  try {
    const result = await getPartnerLinkService().sendOtp(req.params.token);
    if (!result.ok) {
      const status = result.error === 'invalid_token' ? 404 : 410;
      return res.status(status).json({ success: false, error: result.error });
    }
    res.json({ success: true, sentTo: result.sentTo, emailSent: result.emailSent });
  } catch (error) {
    logger.error('[Partner] consent OTP failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to send verification code' });
  }
});

/**
 * POST /consent/:token/accept — PUBLIC + optional auth. A signed-in merchant
 * who admins the invited tenant accepts with 'portal_acceptance' proof;
 * everyone else needs the emailed OTP ('intake_verification'). Both paths
 * require the Terms/Privacy acceptance versions (legal_acceptance).
 */
router.post('/consent/:token/accept', optionalAuth, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const legal = legalAcceptanceSchema.safeParse(body.legalAcceptance || body.legal || {});
    const result = await getPartnerLinkService().accept({
      token: req.params.token,
      otpCode: typeof body.otpCode === 'string' ? body.otpCode : undefined,
      authedUserId: (req as any).user?.userId || (req as any).user?.id,
      legal: legal.success ? legal.data : (body.legalAcceptance || body.legal || null),
      ctx: {
        ip: (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.socket?.remoteAddress || undefined,
        userAgent: req.get('user-agent') || undefined,
      },
    });
    if (!result.ok) {
      const status =
        result.error === 'invalid_token' ? 404
        : result.error?.startsWith('invitation_') ? 410
        : result.error === 'tenant_already_linked' ? 409
        : result.error === 'otp_expired' ? 410
        : result.error === 'invalid_otp' || result.error === 'otp_attempts_exceeded' ? 403
        : 400;
      return res.status(status).json({ success: false, error: result.error, legalAcceptanceRequired: result.legalAcceptanceRequired });
    }
    await audit({
      actor: (req as any).user?.userId || (req as any).user?.id || 'merchant',
      actorType: 'user',
      action: 'partner.client_invite.accepted',
      payload: { orgId: result.organizationId, tenantId: result.tenantId, proof: result.proof },
    });
    res.json({ success: true, tenantId: result.tenantId, proof: result.proof });
  } catch (error) {
    logger.error('[Partner] consent accept failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to record authorization' });
  }
});

/** POST /consent/:token/decline — PUBLIC. Merchant declines the request. */
router.post('/consent/:token/decline', async (req: Request, res: Response) => {
  try {
    const result = await getPartnerLinkService().decline(req.params.token);
    if (!result.ok) {
      const status = result.error === 'invalid_token' ? 404 : 410;
      return res.status(status).json({ success: false, error: result.error });
    }
    res.json({ success: true });
  } catch (error) {
    logger.error('[Partner] consent decline failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to decline' });
  }
});

// --------------------
// §2.1 program tabs — gated on the org_tab_* capability keys (per-org grants
// via the get_agency template / rung changes; resolveOrgOptions admits them
// to allowed_tabs, and these endpoints re-check server-side).
// --------------------

const whiteLabelSchema = z.object({
  brandName: z.string().max(100).optional(),
  logoUrl: z.string().max(2048).optional(),
  primaryColor: z.string().max(16).optional(),
  supportEmail: z.string().max(255).optional(),
  supportUrl: z.string().max(2048).optional(),
  storefrontDomain: z.string().max(255).optional(),
});

const coMarketingSchema = z.object({
  type: z.enum(['webinar', 'case_study', 'joint_campaign', 'event', 'other']),
  title: z.string().min(1).max(200),
  description: z.string().max(4000).optional(),
  quarter: z.string().regex(/^\d{4}-Q[1-4]$/).optional(),
});

/** GET /white-label — current white-label brand settings (metadata.whiteLabel). */
router.get('/white-label', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const svc = getPartnerProgramService();
    if (!(await svc.hasOrgTab(membership.org.id, 'org_tab_white_label'))) {
      return res.status(403).json({ success: false, error: 'white_label_not_enabled' });
    }
    res.json({ success: true, settings: await svc.getWhiteLabel(membership.org.id) });
  } catch (error) {
    logger.error('[Partner] get white-label failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load white-label settings' });
  }
});

/** PUT /white-label — update brand settings (org-admin roles only). */
router.put('/white-label', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const svc = getPartnerProgramService();
    if (!(await svc.hasOrgTab(membership.org.id, 'org_tab_white_label'))) {
      return res.status(403).json({ success: false, error: 'white_label_not_enabled' });
    }
    const parsed = whiteLabelSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const result = await svc.updateWhiteLabel(membership.org.id, parsed.data);
    if (!result.ok) return res.status(400).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.white_label.updated',
      payload: { orgId: membership.org.id, fields: Object.keys(parsed.data) },
    });
    res.json({ success: true, settings: result.settings });
  } catch (error) {
    logger.error('[Partner] update white-label failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to update white-label settings' });
  }
});

/** GET /co-marketing — the org's request queue (Growth+). */
router.get('/co-marketing', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const svc = getPartnerProgramService();
    if (!(await svc.hasOrgTab(membership.org.id, 'org_tab_co_marketing'))) {
      return res.status(403).json({ success: false, error: 'co_marketing_not_enabled' });
    }
    res.json({ success: true, requests: await svc.listCoMarketing(membership.org.id) });
  } catch (error) {
    logger.error('[Partner] list co-marketing failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load co-marketing requests' });
  }
});

/** POST /co-marketing — submit an activity request to the Partner Ops queue. */
router.post('/co-marketing', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const svc = getPartnerProgramService();
    if (!(await svc.hasOrgTab(membership.org.id, 'org_tab_co_marketing'))) {
      return res.status(403).json({ success: false, error: 'co_marketing_not_enabled' });
    }
    const parsed = coMarketingSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const result = await svc.createCoMarketingRequest({
      organizationId: membership.org.id,
      createdBy: userId,
      ...parsed.data,
    });
    if (!result.ok) return res.status(400).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.co_marketing.submitted',
      payload: { orgId: membership.org.id, requestId: result.request!.id, type: parsed.data.type },
    });
    res.status(201).json({ success: true, request: result.request });
  } catch (error) {
    logger.error('[Partner] submit co-marketing failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to submit co-marketing request' });
  }
});

// --------------------
// §9.1 Agency API v1 — key management for the machine surface at /api/v1/agency.
// Keys mint here (session auth) and authenticate there (Bearer). Plaintext is
// returned once at mint; the list shows prefix + status only.
// --------------------

/** POST /api-keys — mint a v1 credential. */
router.post('/api-keys', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const result = await getPartnerApiKeyService().mint({
      organizationId: membership.org.id,
      label: typeof req.body?.label === 'string' ? req.body.label : undefined,
      createdBy: userId,
    });
    if (!result.ok) return res.status(429).json({ success: false, error: result.error });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.api_key.minted',
      payload: { orgId: membership.org.id, keyId: result.record!.id, label: result.record!.label },
    });
    res.status(201).json({ success: true, apiKey: result.key, record: result.record });
  } catch (error) {
    logger.error('[Partner] mint api key failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to mint API key' });
  }
});

/** GET /api-keys — list credentials (hashes never exposed). */
router.get('/api-keys', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    res.json({ success: true, keys: await getPartnerApiKeyService().list(membership.org.id) });
  } catch (error) {
    logger.error('[Partner] list api keys failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load API keys' });
  }
});

/** DELETE /api-keys/:keyId — revoke a credential. */
router.delete('/api-keys/:keyId', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    if (!PartnerLinkService.canInvite(membership.role)) {
      return res.status(403).json({ success: false, error: 'org_admin_required' });
    }
    const ok = await getPartnerApiKeyService().revoke(membership.org.id, req.params.keyId);
    if (!ok) return res.status(404).json({ success: false, error: 'key_not_found' });
    await audit({
      actor: userId,
      actorType: 'user',
      action: 'partner.api_key.revoked',
      payload: { orgId: membership.org.id, keyId: req.params.keyId },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[Partner] revoke api key failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to revoke API key' });
  }
});

// --------------------
// §9.4 certification — self-serve LMS enrollment + module progress.
// Assessment/certification is the human step (admin route, not here).
// --------------------

/** GET /certification — the caller's enrollment + module progress (null-safe:
 *  returns enrolled:false when no row yet). */
router.get('/certification', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const enrollment = await getPartnerCertificationService().getStatus(membership.org.id, userId);
    res.json({ success: true, enrolled: !!enrollment, enrollment });
  } catch (error) {
    logger.error('[Partner] certification status failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load certification' });
  }
});

/** POST /certification/enroll — self-enroll (idempotent). */
router.post('/certification/enroll', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const result = await getPartnerCertificationService().enroll(membership.org.id, userId);
    res.status(201).json({ success: true, enrollment: result.enrollment });
  } catch (error) {
    logger.error('[Partner] certification enroll failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to enroll' });
  }
});

/** POST /certification/modules/:key/complete — mark a module done. */
router.post('/certification/modules/:key/complete', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    const result = await getPartnerCertificationService().completeModule(membership.org.id, userId, req.params.key);
    if (!result.ok) {
      const status = result.error === 'not_enrolled' ? 404 : result.error === 'unknown_module' ? 400 : 409;
      return res.status(status).json({ success: false, error: result.error });
    }
    res.json({ success: true, status: result.status });
  } catch (error) {
    logger.error('[Partner] module complete failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to record progress' });
  }
});

/** GET /certification/roster — org-wide enrollment view. */
router.get('/certification/roster', authenticateToken, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    if (!userId) return res.status(401).json({ success: false, error: 'authentication_required' });
    const membership = await resolveAgencyMembership(userId);
    if (!membership) return res.status(404).json({ success: false, error: 'no_agency_org' });
    res.json({ success: true, enrollments: await getPartnerCertificationService().listEnrollments(membership.org.id) });
  } catch (error) {
    logger.error('[Partner] certification roster failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load roster' });
  }
});

export default router;
