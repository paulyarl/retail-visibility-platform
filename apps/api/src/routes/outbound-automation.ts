/**
 * Outbound Automation Admin Routes
 *
 *   GET  /api/admin/outbound-automation/senders            — sender inventory (registry + control state)
 *   POST /api/admin/outbound-automation/senders/:key/enabled — flip the enabled gate
 *   POST /api/admin/outbound-automation/senders/:key/review  — stamp the operator review (approved_at/by)
 *   GET  /api/admin/outbound-automation/senders/:key/preview?seedId= — composed draft, no send
 *   POST /api/admin/outbound-automation/senders/:key/test    — [TEST] send to an operator address
 *   GET  /api/admin/outbound-automation/seed-candidates?q=   — seed picker for test/preview
 *
 * Reads are platform-staff; mutations (gate flips, review stamps, test sends)
 * are platform-admin.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { outboundAutomationService } from '../services/OutboundAutomationService';
import { logger } from '../logger';

const router = Router();

// Auth: authenticateToken applied at mount level in routeRegistry; these
// guards mirror directory-presence-admin.
const requirePlatformStaff = (req: Request, res: Response, next: any) => {
  if (!['PLATFORM_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_VIEWER'].includes((req as any).user?.role)) {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

const requirePlatformAdmin = (req: Request, res: Response, next: any) => {
  if ((req as any).user?.role !== 'PLATFORM_ADMIN') {
    return res.status(403).json({ error: 'forbidden' });
  }
  next();
};

router.get('/senders', requirePlatformStaff, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, senders: await outboundAutomationService.listSenders() });
  } catch (error: any) {
    logger.error('[GET /api/admin/outbound-automation/senders] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

const enabledSchema = z.object({ enabled: z.boolean() });

router.post('/senders/:key/enabled', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const parsed = enabledSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_body' });
    const sender = await outboundAutomationService.setEnabled(
      req.params.key,
      parsed.data.enabled,
      (req as any).user?.id,
    );
    res.json({ success: true, sender });
  } catch (error: any) {
    if (error?.message === 'unknown_sender') return res.status(404).json({ error: 'unknown_sender' });
    logger.error('[POST /api/admin/outbound-automation/senders/:key/enabled] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

const reviewSchema = z.object({ note: z.string().max(2000).optional() });

router.post('/senders/:key/review', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const parsed = reviewSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'invalid_body' });
    const sender = await outboundAutomationService.markReviewed(
      req.params.key,
      (req as any).user?.id,
      parsed.data.note,
    );
    res.json({ success: true, sender });
  } catch (error: any) {
    if (error?.message === 'unknown_sender') return res.status(404).json({ error: 'unknown_sender' });
    logger.error('[POST /api/admin/outbound-automation/senders/:key/review] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

router.get('/senders/:key/preview', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const seedId = String(req.query.seedId || '').trim();
    if (!seedId) return res.status(400).json({ error: 'seedId required' });
    const draft = await outboundAutomationService.draft(req.params.key, seedId, (req as any).user?.id);
    res.json({ success: true, draft });
  } catch (error: any) {
    if (error?.message === 'draft_not_supported') return res.status(400).json({ error: 'draft_not_supported' });
    if (error?.message === 'seed_not_composable') return res.status(404).json({ error: 'seed_not_composable' });
    logger.error('[GET /api/admin/outbound-automation/senders/:key/preview] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

const testSchema = z.object({
  to: z.string().email(),
  seedId: z.string().min(1),
});

router.post('/senders/:key/test', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const parsed = testSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_body', detail: 'to (email) + seedId required' });
    const result = await outboundAutomationService.testSend(
      req.params.key,
      { to: parsed.data.to, seedId: parsed.data.seedId },
      (req as any).user?.id,
    );
    if (!result.sent) return res.status(502).json({ success: false, ...result });
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (error?.message === 'test_send_not_supported') return res.status(400).json({ error: 'test_send_not_supported' });
    logger.error('[POST /api/admin/outbound-automation/senders/:key/test] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

router.get('/seed-candidates', requirePlatformStaff, async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    res.json({ success: true, seeds: await outboundAutomationService.seedCandidates(q) });
  } catch (error: any) {
    logger.error('[GET /api/admin/outbound-automation/seed-candidates] Error:', undefined, { error: error?.message });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
