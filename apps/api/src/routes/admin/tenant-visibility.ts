/**
 * Admin Tenant Visibility Routes (Slice 6.9 read view)
 *
 * Operator read-only view of a tenant's visibility plan: live state badges,
 * persisted requirements (all sources incl. operator_entered + provenance),
 * customer-visible artifacts, and matrix-ranked recommendations.
 *
 * Read-only by design (spec §21 item 17): operator *writes* — requirement
 * entry, overrides — are deferred until the decision_matrix_audit trail
 * pattern is deliberately reused.
 *
 * Auth: authenticateToken + requireAdmin applied at mount (admin.routes.ts).
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../../prisma';
import { logger } from '../../logger';

const router = Router();

async function resolveTenantId(identifier: string): Promise<string | null> {
  const byId = await prisma.tenants.findUnique({
    where: { id: identifier },
    select: { id: true },
  });
  if (byId) return byId.id;
  const bySlug = await prisma.tenants.findFirst({
    where: { slug: identifier },
    select: { id: true },
  });
  return bySlug?.id ?? null;
}

/**
 * GET /api/admin/tenant-visibility/:tenantId
 *
 * Full visibility plan for operator review — accepts tenant id or slug.
 */
router.get('/:tenantId', async (req: Request, res: Response) => {
  try {
    const tenantId = await resolveTenantId(req.params.tenantId);
    if (!tenantId) {
      return res.status(404).json({ success: false, error: 'tenant_not_found' });
    }

    const { getVisibilityPlan } = await import('../../services/VisibilityPlanService');
    const plan = await getVisibilityPlan(tenantId);
    if (!plan) {
      return res.status(404).json({ success: false, error: 'tenant_not_found' });
    }

    res.json({ success: true, data: plan });
  } catch (error) {
    logger.error('[GET /admin/tenant-visibility] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

/**
 * GET /api/admin/tenant-visibility/:tenantId/requirements
 *
 * Requirements bundle only — includes archived rows for audit context.
 */
router.get('/:tenantId/requirements', async (req: Request, res: Response) => {
  try {
    const tenantId = await resolveTenantId(req.params.tenantId);
    if (!tenantId) {
      return res.status(404).json({ success: false, error: 'tenant_not_found' });
    }

    const [goals, constraints, prefs] = await Promise.all([
      prisma.tenant_surface_goals.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ status: 'asc' }, { weight: 'desc' }, { created_at: 'asc' }],
        include: { milestones: { orderBy: { sort_order: 'asc' } } },
      }),
      prisma.tenant_constraints.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ status: 'asc' }, { created_at: 'asc' }],
      }),
      prisma.tenant_mode_preferences.findMany({
        where: { tenant_id: tenantId },
        orderBy: [{ status: 'asc' }, { created_at: 'asc' }],
      }),
    ]);

    res.json({
      success: true,
      data: {
        tenant_id: tenantId,
        goals,
        constraints,
        mode_preferences: prefs,
      },
    });
  } catch (error) {
    logger.error('[GET /admin/tenant-visibility/requirements] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack },
    });
    res.status(500).json({ success: false, error: 'internal_error' });
  }
});

export default router;
