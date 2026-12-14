/**
 * Admin Partner Review Routes (AGENCY_ENGAGEMENT_SPEC §AI-3.1)
 *
 * The Partner Manager's human-review gate for generated comms — every
 * human-gated agent output (per §3.2's review column) lands in
 * `review_queue` and is approved/rejected here. Decisions mirror onto
 * `ai_generation_log.review_status` for the monthly eval loop.
 *
 *   GET  /queue            — pending/resolved items (filter: status, orgId)
 *   POST /queue/:id/decide — { status: 'approved'|'rejected' }
 *   GET  /generations      — the generation log (filter: agent, orgId)
 *
 * Mounted at /api/admin/partner-review with authenticateToken + requireAdmin
 * applied at the mount in admin.routes.ts.
 */

import { Router } from 'express';
import { z } from 'zod';
import { getPartnerAgentService } from '../../services/partner/PartnerAgentService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

const decideSchema = z.object({
  status: z.enum(['approved', 'rejected']),
});

router.get('/queue', async (req, res) => {
  try {
    const items = await getPartnerAgentService().listQueue({
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
      organizationId: typeof req.query.orgId === 'string' ? req.query.orgId : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, items });
  } catch (error) {
    logger.error('[PartnerReview] queue list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load review queue' });
  }
});

router.post('/queue/:id/decide', async (req, res) => {
  try {
    const parsed = decideSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: 'invalid_request', details: parsed.error.flatten() });
    }
    const reviewer = (req as any).user?.userId || (req as any).user?.id || 'admin';
    const result = await getPartnerAgentService().review(req.params.id, {
      status: parsed.data.status,
      reviewedBy: reviewer,
    });
    if (!result.ok) return res.status(404).json({ success: false, error: result.error });
    await audit({
      actor: reviewer,
      actorType: 'user',
      action: `partner.review.${parsed.data.status}`,
      payload: { queueId: req.params.id },
    });
    res.json({ success: true });
  } catch (error) {
    logger.error('[PartnerReview] decide failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to record review' });
  }
});

router.get('/generations', async (req, res) => {
  try {
    const generations = await getPartnerAgentService().listGenerations({
      agent: typeof req.query.agent === 'string' ? req.query.agent : undefined,
      organizationId: typeof req.query.orgId === 'string' ? req.query.orgId : undefined,
      limit: typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined,
    });
    res.json({ success: true, generations });
  } catch (error) {
    logger.error('[PartnerReview] generations failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) } });
    res.status(500).json({ success: false, error: 'Failed to load generations' });
  }
});

export default router;
