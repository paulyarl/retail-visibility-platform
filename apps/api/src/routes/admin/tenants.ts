/**
 * Admin Tenant Management API Routes
 * 
 * Provides endpoints for platform admins to list and manage tenants.
 * All routes require admin authentication.
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../../prisma';
import { requirePlatformAdmin } from '../../middleware/auth';
import { andVisibleLocationTenants } from '../../utils/seed-tenant-visibility';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

/**
 * GET /api/admin/tenants
 * List all tenants for platform admin management
 * Permission: Platform admin only
 */
router.get('/', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    console.log('[ADMIN TENANTS] Request received from platform admin');

    const tenants = await prisma.tenants.findMany({
      // Unclaimed seeds aren't members — their home is the seeds cockpit.
      where: andVisibleLocationTenants(),
      select: {
        id: true,
        name: true,
        subscription_tier: true,
        subscription_status: true,
        location_status: true,
        created_at: true,
        _count: {
          select: {
            inventory_items: true,
            user_tenants: true,
          },
        },
        organizations_list: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { created_at: 'desc' },
    });

    console.log(`[ADMIN TENANTS] Found ${tenants.length} tenants`);

    // Transform for frontend compatibility
    const transformedTenants = tenants.map(tenant => ({
      id: tenant.id,
      name: tenant.name,
      subscriptionTier: tenant.subscription_tier,
      subscriptionStatus: tenant.subscription_status,
      locationStatus: tenant.location_status,
      createdAt: tenant.created_at,
      organization: tenant.organizations_list,
      stats: {
        productCount: tenant._count.inventory_items,
        userCount: tenant._count.user_tenants,
      },
    }));

    res.json(transformedTenants);
  } catch (error: any) {
    logger.error('[ADMIN TENANTS] Error fetching tenants:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      error: 'internal_error',
      message: 'Failed to fetch tenants',
    });
  }
});

/**
 * GET /api/admin/tenants/list
 * Simple list of tenants for ticker targeting
 * Permission: Platform admin only
 */
router.get('/list', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    console.log('[ADMIN TENANTS LIST] Request received from platform admin');

    const tenants = await prisma.tenants.findMany({
      // Unclaimed seeds aren't members — their home is the seeds cockpit.
      where: andVisibleLocationTenants(),
      select: {
        id: true,
        name: true,
        subscription_tier: true,
      },
      orderBy: { name: 'asc' }
    });

    const simplifiedList = tenants.map(tenant => ({
      id: tenant.id,
      name: tenant.name,
      tier: tenant.subscription_tier
    }));

    res.json(simplifiedList);
  } catch (error: any) {
    logger.error('[ADMIN TENANTS LIST] Error fetching tenant list:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    res.status(500).json({
      error: 'internal_error',
      message: 'Failed to fetch tenant list',
    });
  }
});

/**
 * PATCH /api/admin/tenants/:id/surface-policy
 * §2.2 escape hatch — operator set/clear of tenants.surface_policy.
 * `regulated: false` clears the veto on next capability resolve; `set_by`
 * is always 'operator' here so derivation never silently re-flips it.
 * Audit-logged; requires a note so the call is explainable later.
 * (surface_policy is a raw-migration column — not in schema.prisma.)
 */
router.patch('/:id/surface-policy', requirePlatformAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { regulated, matchedCategory, note } = req.body || {};
    if (typeof regulated !== 'boolean') {
      return res.status(400).json({ error: 'regulated_boolean_required' });
    }
    if (regulated && !note) {
      return res.status(400).json({ error: 'note_required', message: 'Setting a regulated flag requires a note' });
    }

    const surfacePolicy = {
      regulated,
      matched_category: matchedCategory ?? null,
      set_by: 'operator',
      set_at: new Date().toISOString(),
      note: note ?? null,
    };
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE tenants
      SET surface_policy = ${JSON.stringify(surfacePolicy)}::jsonb, updated_at = now()
      WHERE id = ${id}
      RETURNING id, surface_policy
    `;
    if (!rows.length) return res.status(404).json({ error: 'tenant_not_found' });

    await audit({
      actor: (req as any).user?.id || 'admin',
      actorType: 'user',
      action: 'surface_policy.tenant_update',
      payload: { entity_type: 'tenant', id, ...surfacePolicy },
    });
    res.json({ success: true, data: rows[0] });
  } catch (error: any) {
    logger.error('[ADMIN TENANTS] surface-policy update error:', undefined, { error: { name: error?.name, message: error?.message } });
    res.status(500).json({ error: 'internal_error', message: 'Failed to update surface policy' });
  }
});

export default router;
