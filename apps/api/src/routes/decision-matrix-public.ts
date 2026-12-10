/**
 * Public Decision Matrix route (Slice 6.6 backend)
 *
 * GET /api/public/decision-matrix — serves the latest published release
 * snapshot, or a contract-derived fallback when nothing is published.
 * No auth; the matrix is a public marketing/decision surface.
 */

import { Router, Request, Response } from 'express';
import { getPublicMatrix } from '../services/DecisionMatrixService';
import { logger } from '../logger';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  try {
    const matrix = await getPublicMatrix();
    res.json({ success: true, matrix });
  } catch (error) {
    logger.error('[DecisionMatrixPublic] GET / failed', undefined, { error });
    res.status(500).json({ success: false, error: 'matrix_unavailable' });
  }
});

export default router;
