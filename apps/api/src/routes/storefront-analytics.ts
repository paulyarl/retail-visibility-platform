/**
 * Storefront Analytics Routes
 *
 * Tenant endpoint (auth required):
 *   GET /api/tenants/:tenantId/storefront-clicks — storefront click lane
 *   rollup (user_behavior_simple, page_type='storefront',
 *   context->>'event'='click') for the tenant dashboard.
 */

import express from 'express';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { logger } from '../logger';
import { AnalyticsService } from '../services/analytics/AnalyticsService';

const router = express.Router();
const analyticsService = AnalyticsService.getInstance();

/**
 * GET /api/tenants/:tenantId/storefront-clicks
 * Query params: period (day|week|month|quarter|year, default: month),
 *               startDate, endDate
 */
router.get('/tenants/:tenantId/storefront-clicks', authenticateToken, checkTenantAccess, async (req, res) => {
  try {
    const { tenantId } = req.params;
    const data = await analyticsService.getStorefrontClicks(tenantId, req.query as any);
    res.json(data);
  } catch (error) {
    logger.error('[Storefront Analytics] Clicks error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'Failed to fetch storefront click analytics' });
  }
});

export default router;
