/**
 * Admin Partner Program Routes (AGENCY_ENGAGEMENT_SPEC §9 — operator cockpit)
 *
 * Cross-org read/triage surface for the /settings/admin/partner page. The
 * org-scoped admin ops live on partner-consent/partner-billing/partner-review/
 * partner-certification; this router answers "show me every agency" and owns
 * the two queues that have no other admin surface (co-marketing intake and
 * certification enrollments) plus machine-surface oversight.
 *
 *   GET   /orgs                          — every agency org with client/consent counts
 *   GET   /partners                      — every partner org (metadata.type non-null), ?type= filters the kind
 *   GET   /orgs/:orgId/clients           — a partner's client view (member/linked tenants + consent + invites)
 *   GET   /co-marketing                  — all co-marketing requests across orgs
 *   PATCH /co-marketing/:id              — status transition (in_review|approved|declined|completed)
 *   GET   /machine                       — cross-org API keys + webhook endpoints/deliveries
 *   GET   /certifications                — all LMS enrollments across orgs
 *
 * Mounted at /api/admin/partner-program with authenticateToken + requireAdmin
 * applied at the mount in admin.routes.ts.
 */

import { Router } from 'express';
import { z } from 'zod';
import { getAdminPartnerProgramService } from '../../services/partner/AdminPartnerProgramService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

const coMarketingStatusSchema = z.object({
  status: z.enum(['in_review', 'approved', 'declined', 'completed']),
});

router.get('/orgs', async (_req, res) => {
  try {
    const orgs = await getAdminPartnerProgramService().listAgencies();
    res.json({ success: true, orgs });
  } catch (error) {
    logger.error('[PartnerProgram] orgs list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load agency organizations' });
  }
});

// GET /partners — the external-platform-relation roster. Agencies are one
// partner kind; ?type=agency reproduces /orgs. Other kinds surface the moment
// an org is stamped with a new metadata.type value.
router.get('/partners', async (req, res) => {
  try {
    const partnerType = typeof req.query.type === 'string' && req.query.type.trim() ? req.query.type.trim() : undefined;
    const partners = await getAdminPartnerProgramService().listPartners(partnerType);
    res.json({ success: true, partners });
  } catch (error) {
    logger.error('[PartnerProgram] partners list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load partner organizations' });
  }
});

// GET /orgs/:orgId/clients — the roster drawer's client-management payload.
router.get('/orgs/:orgId/clients', async (req, res) => {
  try {
    const result = await getAdminPartnerProgramService().getPartnerClients(req.params.orgId);
    res.json({ success: true, ...result });
  } catch (error) {
    logger.error('[PartnerProgram] partner clients failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load partner clients' });
  }
});

router.get('/co-marketing', async (req, res) => {
  try {
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const rows = await getAdminPartnerProgramService().listCoMarketing(status);
    res.json({ success: true, requests: rows });
  } catch (error) {
    logger.error('[PartnerProgram] co-marketing list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load co-marketing requests' });
  }
});

router.patch('/co-marketing/:id', async (req, res) => {
  try {
    const parsed = coMarketingStatusSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const reviewer = (req as any).user?.userId || (req as any).user?.id || 'admin';
    const n = await getAdminPartnerProgramService().updateCoMarketingStatus(req.params.id, parsed.data.status);
    if (!n) return res.status(404).json({ success: false, error: 'not_found' });
    await audit({
      actor: reviewer,
      actorType: 'user',
      action: `partner.co_marketing.${parsed.data.status}`,
      payload: { requestId: req.params.id },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[PartnerProgram] co-marketing update failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to update co-marketing request' });
  }
});

router.get('/machine', async (_req, res) => {
  try {
    const surface = await getAdminPartnerProgramService().machineSurface();
    res.json({ success: true, ...surface });
  } catch (error) {
    logger.error('[PartnerProgram] machine surface failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load machine surface' });
  }
});

router.get('/certifications', async (_req, res) => {
  try {
    const rows = await getAdminPartnerProgramService().listCertifications();
    res.json({ success: true, enrollments: rows });
  } catch (error) {
    logger.error('[PartnerProgram] certifications list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load certifications' });
  }
});

export default router;
