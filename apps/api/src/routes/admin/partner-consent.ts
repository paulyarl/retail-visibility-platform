/**
 * Admin Partner Consent Routes (AGENCY_ENGAGEMENT_SPEC §9.5.0, D6)
 *
 * The pilot's consent rail: per D6, merchant authorization is a signed
 * per-client form inside the agency agreement — an admin records it here
 * (`consent_proof.kind='signed_form'`), which is the paper trail that
 * satisfies §8.2 for admin-assisted linking. The self-serve §9.5.2
 * handshake (portal_acceptance / intake_verification proofs) is Phase 2.
 *
 *   GET  /orgs/:orgId/authorizations            — list consent records
 *   POST /orgs/:orgId/authorizations            — record signed-form consent
 *   POST /orgs/:orgId/authorizations/:tenantId/revoke — revoke (merchant request)
 *
 * Mounted at /api/admin/partner-consent with authenticateToken + requireAdmin
 * applied at the mount in admin.routes.ts.
 */

import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../prisma';
import { getPartnerConsentService, AGENCY_CONSENT_SCOPES } from '../../services/partner/PartnerConsentService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

const recordSchema = z.object({
  tenantId: z.string().min(1),
  scope: z.array(z.enum(AGENCY_CONSENT_SCOPES)).min(1),
  consentedBy: z.string().optional(),
  /** Reference to the signed authorization (e.g. agreement doc id / file ref). */
  proofRef: z.string().optional(),
  legalVersions: z.record(z.string(), z.string()).optional(),
});

const revokeSchema = z.object({
  reason: z.string().optional(),
  linkDisposition: z.enum(['cleared', 'retained_read_only']).optional(),
});

async function requireAgencyOrg(orgId: string, res: any): Promise<boolean> {
  const org = await prisma.organizations_list.findUnique({
    where: { id: orgId },
    select: { id: true, partner_type: true, metadata: true },
  });
  if (!org) {
    res.status(404).json({ success: false, error: 'organization_not_found' });
    return false;
  }
  const meta = org.metadata && typeof org.metadata === 'object' ? (org.metadata as any) : {};
  if ((org.partner_type ?? meta.type) !== 'agency') {
    res.status(422).json({ success: false, error: 'not_an_agency_org' });
    return false;
  }
  return true;
}

/** GET /orgs/:orgId/authorizations */
router.get('/orgs/:orgId/authorizations', async (req, res) => {
  try {
    const rows = await getPartnerConsentService().listForOrg(req.params.orgId);
    res.json({ success: true, authorizations: rows });
  } catch (error: any) {
    logger.error('[PartnerConsent] list failed:', undefined, { error: { name: error?.name || 'Error', message: error?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to list authorizations' });
  }
});

/** POST /orgs/:orgId/authorizations — record the pilot's signed-form consent (D6). */
router.post('/orgs/:orgId/authorizations', async (req, res) => {
  try {
    if (!(await requireAgencyOrg(req.params.orgId, res))) return;
    const body = recordSchema.parse(req.body);

    const tenant = await prisma.tenants.findUnique({ where: { id: body.tenantId }, select: { id: true } });
    if (!tenant) return res.status(404).json({ success: false, error: 'tenant_not_found' });

    const existing = await getPartnerConsentService().activeAuthorization(req.params.orgId, body.tenantId);
    if (existing) {
      return res.status(409).json({ success: false, error: 'authorization_exists', authorizationId: existing.id });
    }

    const row = await getPartnerConsentService().recordAuthorization({
      organizationId: req.params.orgId,
      tenantId: body.tenantId,
      scope: body.scope,
      consentedBy: body.consentedBy ?? null,
      consentProof: { kind: 'signed_form', ...(body.proofRef ? { ref: body.proofRef } : {}) },
      legalVersions: body.legalVersions ?? null,
    });

    await audit({
      actor: (req as any).user?.id || 'admin',
      action: 'agency_authorization.recorded',
      payload: { organizationId: req.params.orgId, tenantId: body.tenantId, scope: body.scope, authorizationId: row.id },
    }).catch(() => {});

    res.status(201).json({ success: true, authorization: row });
  } catch (error: any) {
    const status = error?.name === 'ZodError' ? 400 : 500;
    if (status === 500) {
      logger.error('[PartnerConsent] record failed:', undefined, { error: { name: error?.name || 'Error', message: error?.message || String(error) } });
    }
    res.status(status).json({ success: false, error: error?.message || 'Failed to record authorization' });
  }
});

/** POST /orgs/:orgId/authorizations/:tenantId/revoke */
router.post('/orgs/:orgId/authorizations/:tenantId/revoke', async (req, res) => {
  try {
    const body = revokeSchema.parse(req.body ?? {});
    const n = await getPartnerConsentService().revokeAuthorization({
      organizationId: req.params.orgId,
      tenantId: req.params.tenantId,
      revokedBy: (req as any).user?.id || 'admin',
      reason: body.reason,
      linkDisposition: body.linkDisposition,
    });
    if (n === 0) return res.status(404).json({ success: false, error: 'no_active_authorization' });

    await audit({
      actor: (req as any).user?.id || 'admin',
      action: 'agency_authorization.revoked',
      payload: { organizationId: req.params.orgId, tenantId: req.params.tenantId, ...body },
    }).catch(() => {});

    res.json({ success: true, revoked: n });
  } catch (error: any) {
    const status = error?.name === 'ZodError' ? 400 : 500;
    res.status(status).json({ success: false, error: error?.message || 'Failed to revoke authorization' });
  }
});

export default router;
