/**
 * Tenant Capabilities API Routes (Authenticated)
 *
 * Authenticated endpoints under /api/tenants that return detailed tenant
 * capability information. All routes here require a valid tenant token and
 * tenant access. Public-facing capability lookup has moved to
 * public-tenant-capabilities.ts under /api/public/tenants per
 * docs/AUTH_SCOPE_ISOLATION_SPEC.md.
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { authenticateToken, checkTenantAccess } from '../middleware/auth';
import { resolveEffectiveCapabilities } from '../services/EffectiveCapabilityResolver';
import { buildExpiredCapabilitiesResponse } from './public-tenant-capabilities';
import { PlanValidationError } from '../services/VisibilityPlanService';
import { logger } from '../logger';

const router = Router({ mergeParams: true });

/**
 * GET /api/tenants/capabilities/tiers-by-capability?capabilityTypeKey=...
 *
 * Returns all tiers that have a given capability type enabled.
 * Accessible with tenant auth (for upgrade messaging in tenant UI).
 *
 * Response: [{ tier_key, tier_name, tier_description, capability_enabled, features: [...] }]
 */

router.get('/capabilities/tiers-by-capability', authenticateToken, async (req: Request, res: Response) => {
  try {
    const { capabilityTypeKey } = req.query;
    if (!capabilityTypeKey || typeof capabilityTypeKey !== 'string') {
      return res.status(400).json({ error: 'capabilityTypeKey required' });
    }

    const capType = await prisma.capability_type_list.findUnique({ where: { key: capabilityTypeKey } });
    if (!capType) return res.status(404).json({ error: 'capability_type_not_found' });

    const tierFeatures = await prisma.tier_features_list.findMany({
      where: { capability_type_id: capType.id, is_enabled: true },
      include: {
        subscription_tiers_list: { select: { tier_key: true, name: true, description: true } },
      },
      orderBy: { tier_id: 'asc' },
    });

    // Group by tier
    const tierMap = new Map<string, {
      tier_key: string;
      tier_name: string;
      tier_description: string;
      capability_enabled: boolean;
      features: { feature_key: string; feature_name: string; is_enabled: boolean }[];
    }>();

    for (const tf of tierFeatures) {
      const tierKey = tf.subscription_tiers_list?.tier_key;
      if (!tierKey) continue;

      if (!tierMap.has(tierKey)) {
        tierMap.set(tierKey, {
          tier_key: tierKey,
          tier_name: tf.subscription_tiers_list?.name || tierKey,
          tier_description: tf.subscription_tiers_list?.description || '',
          capability_enabled: true,
          features: [],
        });
      }
      tierMap.get(tierKey)!.features.push({
        feature_key: tf.feature_key,
        feature_name: tf.feature_name,
        is_enabled: tf.is_enabled,
      });
    }

    res.json(Array.from(tierMap.values()));
  } catch (error) {
    logger.error('[GET /api/tenants/capabilities/tiers-by-capability] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({ error: 'failed_to_list_tiers_by_capability' });
  }
});

/**
 * GET /api/tenants/:tenantId/effective-capabilities
 *
 * Unified capabilities endpoint — returns a flat "effective capability manifest"
 * with tier hard-gates + merchant soft-gates already resolved server-side.
 *
 * Query params:
 *   ?detail=full  — includes raw `gates` section for settings/debug pages
 */
router.get('/:tenantId/effective-capabilities', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;
    const detail = req.query.detail === 'full' ? 'full' : 'summary';

    const result = await resolveEffectiveCapabilities(tenantId, { detail });

    if (!result) {
      // Tenant not resolved by the service — check if it exists but has no resolvable
      // capabilities (e.g. expired subscription with no tier data).
      // Try ID first, then slug fallback.
      const tenantData = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { id: true, subscription_status: true, subscription_tier: true, trial_ends_at: true, subscription_ends_at: true },
      }) ?? await prisma.tenants.findFirst({
        where: { slug: tenantId },
        select: { id: true, subscription_status: true, subscription_tier: true, trial_ends_at: true, subscription_ends_at: true },
      });

      if (tenantData) {
        return res.status(200).json({
          success: true,
          data: buildExpiredCapabilitiesResponse(tenantData),
        });
      }

      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
    res.setHeader('Vary', 'Accept-Encoding, Accept-Language');
    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    logger.error('[GET /effective-capabilities] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve effective capabilities',
    });
  }
});

/**
 * GET /api/tenants/:tenantId/system-status
 *
 * Returns a capability-aware system status summary.
 * All detection logic runs server-side via EffectiveCapabilityResolver
 * + business state queries in a single round-trip.
 */
router.get('/:tenantId/system-status', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;

    const { resolveSystemStatus } = await import('../services/SystemStatusService');
    const result = await resolveSystemStatus(tenantId);

    if (!result) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    logger.error('[GET /system-status] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve system status',
    });
  }
});

/**
 * GET /api/tenants/:tenantId/visibility-state
 *
 * Returns the platform-native visibility-state strip: live operational
 * truth badges (claimed, connected, live, stale, missing) for the tenant
 * dashboard. Read-only; all detection runs server-side.
 */
router.get('/:tenantId/visibility-state', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;

    const { resolveVisibilityState } = await import('../services/VisibilityStateService');
    const result = await resolveVisibilityState(tenantId);

    if (!result) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({
      success: true,
      data: result,
    });
  } catch (error) {
    logger.error('[GET /visibility-state] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve visibility state',
    });
  }
});

// ─── Visibility plan + requirements (Slice 6.7) ────────────────────────────
// Tenant-scoped visibility plan: published decision matrix × live
// visibility-state × persisted merchant requirements → fit-gap
// recommendations. Requirements carry explicit provenance
// (merchant_declared | operator_entered | observed) per spec §1443.

const planActor = (req: Request) =>
  ((req as any).user?.email as string | undefined) ??
  ((req as any).user?.userId as string | undefined) ??
  ((req as any).user?.user_id as string | undefined);

const handlePlanError = (res: Response, error: unknown, context: string) => {
  if (error instanceof PlanValidationError) {
    return res.status(422).json({ success: false, error: 'validation_failed', issues: error.issues });
  }
  logger.error(`[${context}] Error:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
  res.status(500).json({ success: false, error: 'internal_error', message: 'Request failed' });
};

/**
 * GET /api/tenants/:tenantId/visibility-plan
 * Composed plan: badges + requirements + matrix-ranked recommendations.
 */
router.get('/:tenantId/visibility-plan', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { getVisibilityPlan } = await import('../services/VisibilityPlanService');
    const plan = await getVisibilityPlan(req.params.tenantId);
    if (!plan) {
      return res.status(404).json({ success: false, error: 'tenant_not_found', message: 'Tenant not found' });
    }
    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({ success: true, data: plan });
  } catch (error) {
    handlePlanError(res, error, 'GET /visibility-plan');
  }
});

/** GET /api/tenants/:tenantId/visibility-requirements */
router.get('/:tenantId/visibility-requirements', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { listRequirements } = await import('../services/VisibilityPlanService');
    res.json({ success: true, data: await listRequirements(req.params.tenantId) });
  } catch (error) {
    handlePlanError(res, error, 'GET /visibility-requirements');
  }
});

/** POST /api/tenants/:tenantId/visibility-requirements/goals */
router.post('/:tenantId/visibility-requirements/goals', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { createGoal } = await import('../services/VisibilityPlanService');
    const b = req.body ?? {};
    const goal = await createGoal(req.params.tenantId, {
      surface_key: b.surface_key,
      title: b.title,
      target_date: b.target_date,
      weight: b.weight,
      parent_id: b.parent_id,
      source: b.source ?? 'merchant_declared',
      note: b.note,
      evidence_ref: b.evidence_ref,
    }, planActor(req));
    res.status(201).json({ success: true, data: goal });
  } catch (error) {
    handlePlanError(res, error, 'POST /visibility-requirements/goals');
  }
});

/** PATCH /api/tenants/:tenantId/visibility-requirements/goals/:goalId */
router.patch('/:tenantId/visibility-requirements/goals/:goalId', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { updateGoal } = await import('../services/VisibilityPlanService');
    const goal = await updateGoal(req.params.tenantId, req.params.goalId, req.body ?? {}, planActor(req));
    if (!goal) return res.status(404).json({ success: false, error: 'not_found' });
    res.json({ success: true, data: goal });
  } catch (error) {
    handlePlanError(res, error, 'PATCH /visibility-requirements/goals/:goalId');
  }
});

/** POST /api/tenants/:tenantId/visibility-requirements/goals/:goalId/archive */
router.post('/:tenantId/visibility-requirements/goals/:goalId/archive', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { archiveGoal } = await import('../services/VisibilityPlanService');
    const ok = await archiveGoal(req.params.tenantId, req.params.goalId);
    if (!ok) return res.status(404).json({ success: false, error: 'not_found' });
    res.json({ success: true });
  } catch (error) {
    handlePlanError(res, error, 'POST /visibility-requirements/goals/:goalId/archive');
  }
});

/** POST /api/tenants/:tenantId/visibility-requirements/goals/:goalId/milestones */
router.post('/:tenantId/visibility-requirements/goals/:goalId/milestones', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { addMilestone } = await import('../services/VisibilityPlanService');
    const b = req.body ?? {};
    const ms = await addMilestone(req.params.tenantId, req.params.goalId, {
      title: b.title,
      target_date: b.target_date,
      sort_order: b.sort_order,
    });
    if (!ms) return res.status(404).json({ success: false, error: 'goal_not_found' });
    res.status(201).json({ success: true, data: ms });
  } catch (error) {
    handlePlanError(res, error, 'POST /visibility-requirements/goals/:goalId/milestones');
  }
});

/** PATCH /api/tenants/:tenantId/visibility-requirements/goals/:goalId/milestones/:milestoneId */
router.patch('/:tenantId/visibility-requirements/goals/:goalId/milestones/:milestoneId', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { updateMilestone } = await import('../services/VisibilityPlanService');
    const ms = await updateMilestone(req.params.tenantId, req.params.goalId, req.params.milestoneId, req.body ?? {});
    if (!ms) return res.status(404).json({ success: false, error: 'not_found' });
    res.json({ success: true, data: ms });
  } catch (error) {
    handlePlanError(res, error, 'PATCH /visibility-requirements/goals/:goalId/milestones/:milestoneId');
  }
});

/** POST /api/tenants/:tenantId/visibility-requirements/constraints */
router.post('/:tenantId/visibility-requirements/constraints', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { createConstraint } = await import('../services/VisibilityPlanService');
    const b = req.body ?? {};
    const c = await createConstraint(req.params.tenantId, {
      constraint_key: b.constraint_key,
      constraint_value: b.constraint_value,
      note: b.note,
      source: b.source ?? 'merchant_declared',
      evidence_ref: b.evidence_ref,
    }, planActor(req));
    res.status(201).json({ success: true, data: c });
  } catch (error) {
    handlePlanError(res, error, 'POST /visibility-requirements/constraints');
  }
});

/** PATCH /api/tenants/:tenantId/visibility-requirements/constraints/:id */
router.patch('/:tenantId/visibility-requirements/constraints/:id', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { updateConstraint } = await import('../services/VisibilityPlanService');
    const c = await updateConstraint(req.params.tenantId, req.params.id, req.body ?? {});
    if (!c) return res.status(404).json({ success: false, error: 'not_found' });
    res.json({ success: true, data: c });
  } catch (error) {
    handlePlanError(res, error, 'PATCH /visibility-requirements/constraints/:id');
  }
});

/** POST /api/tenants/:tenantId/visibility-requirements/mode-preferences */
router.post('/:tenantId/visibility-requirements/mode-preferences', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { createModePreference } = await import('../services/VisibilityPlanService');
    const b = req.body ?? {};
    const p = await createModePreference(req.params.tenantId, {
      surface_key: b.surface_key,
      mode_key: b.mode_key,
      strength: b.strength,
      note: b.note,
      source: b.source ?? 'merchant_declared',
      evidence_ref: b.evidence_ref,
    }, planActor(req));
    res.status(201).json({ success: true, data: p });
  } catch (error) {
    handlePlanError(res, error, 'POST /visibility-requirements/mode-preferences');
  }
});

/** PATCH /api/tenants/:tenantId/visibility-requirements/mode-preferences/:id */
router.patch('/:tenantId/visibility-requirements/mode-preferences/:id', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { updateModePreference } = await import('../services/VisibilityPlanService');
    const p = await updateModePreference(req.params.tenantId, req.params.id, req.body ?? {});
    if (!p) return res.status(404).json({ success: false, error: 'not_found' });
    res.json({ success: true, data: p });
  } catch (error) {
    handlePlanError(res, error, 'PATCH /visibility-requirements/mode-preferences/:id');
  }
});

/**
 * GET /api/tenants/:tenantId/next-steps
 *
 * Returns a tier-and-capability-aware onboarding task list.
 * All detection logic runs server-side in a single round-trip.
 */
router.get('/:tenantId/next-steps', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;

    const { resolveNextSteps } = await import('../services/NextStepsService');
    const tasks = await resolveNextSteps(tenantId);

    if (tasks === null) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({
      success: true,
      data: tasks,
    });
  } catch (error) {
    logger.error('[GET /next-steps] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve next steps',
    });
  }
});

/**
 * GET /api/tenants/:tenantId/growth-tips
 *
 * Returns tier-and-capability-aware growth tips.
 * Multi-dimensional: tier level, capabilities, usage, subscription status,
 * location status, visibility status, and growth path.
 *
 * Query params:
 *   ?limit=N  — max tips to return (default 5)
 */
router.get('/:tenantId/growth-tips', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;
    const limit = Math.min(parseInt(req.query.limit as string) || 5, 20);

    const { resolveGrowthTips } = await import('../services/GrowthTipService');
    const tips = await resolveGrowthTips(tenantId, limit);

    if (tips === null) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({
      success: true,
      data: tips,
    });
  } catch (error) {
    logger.error('[GET /growth-tips] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve growth tips',
    });
  }
});

/**
 * GET /api/tenants/:tenantId/quick-links
 *
 * Returns a tier-and-capability-aware quick links list for the dashboard.
 * All detection logic runs server-side via EffectiveCapabilityResolver
 * + business state queries in a single round-trip.
 */
router.get('/:tenantId/quick-links', authenticateToken, checkTenantAccess, async (req: Request, res: Response) => {
  try {
    const { tenantId } = req.params;

    const { resolveQuickLinks } = await import('../services/QuickLinksService');
    const links = await resolveQuickLinks(tenantId);

    if (links === null) {
      return res.status(404).json({
        success: false,
        error: 'tenant_not_found',
        message: 'Tenant not found',
      });
    }

    res.setHeader('Cache-Control', 'private, max-age=30, s-maxage=30');
    res.json({
      success: true,
      data: links,
    });
  } catch (error) {
    logger.error('[GET /quick-links] Error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      success: false,
      error: 'internal_error',
      message: 'Failed to resolve quick links',
    });
  }
});

export default router;
