/**
 * Admin Partner Certification Routes (AGENCY_ENGAGEMENT_SPEC §9.4)
 *
 * The human assessment step: partners self-mark modules in the portal
 * (enrolled → in_progress → completed); an operator reviews and issues the
 * certificate here — `certify` mints `certificate_id` only from `completed`.
 *
 *   GET  /orgs/:orgId/enrollments                     — org-wide LMS view
 *   POST /orgs/:orgId/enrollments/:userId/certify     — issue certificate
 *
 * Mounted at /api/admin/partner-certification with authenticateToken +
 * requireAdmin applied at the mount in admin.routes.ts.
 */

import { Router } from 'express';
import { getPartnerCertificationService } from '../../services/partner/PartnerCertificationService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

router.get('/orgs/:orgId/enrollments', async (req, res) => {
  try {
    const enrollments = await getPartnerCertificationService().listEnrollments(req.params.orgId);
    res.json({ success: true, enrollments });
  } catch (error) {
    logger.error('[PartnerCertification] enrollments failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load enrollments' });
  }
});

router.post('/orgs/:orgId/enrollments/:userId/certify', async (req, res) => {
  try {
    const reviewer = (req as any).user?.userId || (req as any).user?.id || 'admin';
    const result = await getPartnerCertificationService().certify(req.params.orgId, req.params.userId, reviewer);
    if (!result.ok) {
      const status = result.error === 'not_enrolled' ? 404 : 409;
      return res.status(status).json({ success: false, error: result.error });
    }
    await audit({
      actor: reviewer,
      actorType: 'user',
      action: 'partner.certification.issued',
      payload: { orgId: req.params.orgId, userId: req.params.userId, certificateId: result.certificate_id },
    });
    res.json({ success: true, certificate_id: result.certificate_id });
  } catch (error) {
    logger.error('[PartnerCertification] certify failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to issue certificate' });
  }
});

export default router;
