/**
 * Tenant Curated Reviews Routes (merchant lane)
 *
 * - GET    /api/tenants/:tenantId/curated-reviews/candidates — verbatim evidence pool
 * - GET    /api/tenants/:tenantId/curated-reviews            — merchant's curated rows
 * - POST   /api/tenants/:tenantId/curated-reviews            — persist a selection
 * - PATCH  /api/tenants/:tenantId/curated-reviews/:id        — show/hide, surfaces, order
 * - DELETE /api/tenants/:tenantId/curated-reviews/:id        — remove a merchant-owned row
 *
 * Gated by the `testimonial_display` capability (tier_features_list —
 * enabled on all tiers today; à la carte via tenant_feature_purchases when
 * tier gating narrows). Operator-owned rows (campaign_id set) are read-only
 * in this lane.
 */

import { Router } from 'express';
import curatedPublicReviewsService from '../services/CuratedPublicReviewsService';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { requireTierFeature } from '../middleware/tier-access';
import { HttpError } from '../middleware/errorHandler';
import type { RequestCtx } from '../context';
import { logger } from '../logger';

const router = Router();
const GATE = 'testimonial_display';

function getCtx(req: any): RequestCtx {
  return {
    region: 'us-east-1',
    tenantId: req.params.tenantId,
    userId: req.user?.id,
    correlationId: req.headers['x-correlation-id'],
  };
}

function handleError(res: any, error: any, tag: string) {
  if (error instanceof HttpError) {
    return res.status(error.statusCode).json({ success: false, error: error.message });
  }
  logger.error(`[TENANT CURATED REVIEWS] ${tag}:`, undefined, {
    error: { name: error?.name || 'Error', message: error?.message || String(error), stack: error?.stack },
  });
  return res.status(500).json({ success: false, error: 'Internal server error' });
}

router.get(
  '/:tenantId/curated-reviews/candidates',
  authenticateToken,
  checkTenantAccess,
  requireTierFeature(GATE),
  async (req, res) => {
    try {
      const result = await curatedPublicReviewsService.listCandidatesForTenant(
        req.params.tenantId,
        getCtx(req),
      );
      res.json({ success: true, data: result });
    } catch (error) {
      handleError(res, error, 'list candidates');
    }
  },
);

router.get(
  '/:tenantId/curated-reviews',
  authenticateToken,
  checkTenantAccess,
  requireTierFeature(GATE),
  async (req, res) => {
    try {
      const reviews = await curatedPublicReviewsService.listForTenant(req.params.tenantId);
      res.json({ success: true, data: { reviews } });
    } catch (error) {
      handleError(res, error, 'list curated reviews');
    }
  },
);

router.post(
  '/:tenantId/curated-reviews',
  authenticateToken,
  checkTenantAccess,
  requireTierFeature(GATE),
  async (req, res) => {
    try {
      const { reviews, surfaces } = req.body ?? {};
      if (!Array.isArray(reviews) || reviews.length === 0) {
        return res.status(400).json({ success: false, error: 'reviews[] is required' });
      }
      const result = await curatedPublicReviewsService.persistForTenant(
        req.params.tenantId,
        { reviews, surfaces },
        getCtx(req),
      );
      res.status(201).json({ success: true, data: result });
    } catch (error) {
      handleError(res, error, 'persist curated reviews');
    }
  },
);

router.patch(
  '/:tenantId/curated-reviews/:id',
  authenticateToken,
  checkTenantAccess,
  requireTierFeature(GATE),
  async (req, res) => {
    try {
      const { showOnPublic, surfaces, displayOrder, sourceUrl } = req.body ?? {};
      const updated = await curatedPublicReviewsService.updateForTenant(
        req.params.id,
        req.params.tenantId,
        { showOnPublic, surfaces, displayOrder, sourceUrl },
        getCtx(req),
      );
      res.json({ success: true, data: updated });
    } catch (error) {
      handleError(res, error, 'update curated review');
    }
  },
);

router.delete(
  '/:tenantId/curated-reviews/:id',
  authenticateToken,
  checkTenantAccess,
  requireTierFeature(GATE),
  async (req, res) => {
    try {
      await curatedPublicReviewsService.removeForTenant(
        req.params.id,
        req.params.tenantId,
        getCtx(req),
      );
      res.json({ success: true });
    } catch (error) {
      handleError(res, error, 'delete curated review');
    }
  },
);

export default router;
