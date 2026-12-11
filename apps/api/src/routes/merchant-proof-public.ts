/**
 * Merchant Proof — public platform-level testimonial feed (merchant-comm
 * pivot, D6 / Phase 2 wiring for MerchantProofStrip).
 *
 * GET /api/public/merchant-proof?limit=6 — published merchant_proof_list
 * rows, display payload only. `merchant_proof_list` was created by
 * migration 396 and has no Prisma model yet (db pull pending), so this
 * reads via $queryRaw. Composites never existed (D6); rows reach
 * status='published' only with consent provenance.
 */

import { Router } from 'express';
import { basePrisma } from '../prisma';
import { logger } from '../logger';

const router = Router();

router.get('/public/merchant-proof', async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '6'), 10) || 6), 24);
    const rows = await basePrisma.$queryRaw<any[]>`
      SELECT
        merchant_name,
        business_name,
        business_slug,
        photo_url,
        rating,
        quote,
        proof_type,
        outcome_metric,
        founding_merchant,
        incentive_disclosed,
        is_composite,
        disclosure_text
      FROM merchant_proof_list
      WHERE status = 'published'
      ORDER BY display_order ASC, created_at DESC
      LIMIT ${limit}
    `;
    res.json({ proofs: rows });
  } catch (error) {
    logger.error('[merchant-proof] public list failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to load merchant proof' });
  }
});

export default router;
