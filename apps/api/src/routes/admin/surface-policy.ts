/**
 * Admin Surface Policy API (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md)
 *
 * The policy registry — mounted at /api/admin/surface-policy:
 *   GET    /                      policies + term/flagged counts
 *   PATCH  /:id                   toggle enforcement (report|enforce), active, channels
 *   GET    /:id/terms             lexicon terms for a policy
 *   POST   /:id/terms             add term (kind=positive|negative) — bumps lexicon_version
 *   DELETE /terms/:termId         remove term — bumps lexicon_version
 *   GET    /flagged-items         the Policy review queue (flagged items + evidence)
 *   GET    /readout/:tenantId     §3.1 per-tenant SurfacePolicyReadout (cockpit cards)
 *   GET    /category-readout      §3.1 category-level readout (?category= — pre-tenant surfaces)
 *   POST   /items/:itemId/override       one-click override — operator's call survives re-sweeps
 *   POST   /items/:itemId/clear-override clears the override + re-derives
 *   PATCH  /categories/:id/policy-tags   retag a platform category → triggers re-sweep
 *
 * surface_policies/surface_policy_terms/policy_flags/surface_policy are
 * raw-migration columns (437) — no schema.prisma models; all access is SQL.
 */
import { Router, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { prisma } from '../../prisma';
import { audit } from '../../audit';
import { logger } from '../../logger';
import { surfacePolicyService } from '../../services/SurfacePolicyService';

const router = Router();

const actorOf = (req: Request): string =>
  (req as any).user?.id || (req as any).user?.email || 'admin';

/** GET / — every policy with term count + live flagged-item count. */
router.get('/', async (_req: Request, res: Response) => {
  try {
    const policies = await prisma.$queryRaw<any[]>`
      SELECT p.*,
        (SELECT count(*)::int FROM surface_policy_terms t WHERE t.policy_id = p.id) AS term_count,
        (SELECT count(*)::int FROM inventory_items i
          WHERE i.item_status = 'active'
            AND i.policy_flags ? p.id) AS flagged_items
      FROM surface_policies p
      ORDER BY p.id
    `;
    res.json({ success: true, data: policies });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] list error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'policy_list_failed' });
  }
});

/** PATCH /:id — enforcement toggle, active, channels. Audit-logged. */
router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { enforcement, active, channels, description } = req.body || {};
    if (enforcement !== undefined && !['report', 'enforce'].includes(enforcement)) {
      return res.status(400).json({ success: false, error: 'invalid_enforcement' });
    }
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE surface_policies SET
        enforcement = COALESCE(${enforcement ?? null}, enforcement),
        active = COALESCE(${active ?? null}, active),
        channels = COALESCE(${channels ?? null}::text[], channels),
        description = COALESCE(${description ?? null}, description),
        updated_at = now()
      WHERE id = ${id}
      RETURNING *
    `;
    if (!rows.length) return res.status(404).json({ success: false, error: 'policy_not_found' });
    await audit({
      actor: actorOf(req),
      actorType: 'user',
      action: 'surface_policy.update',
      payload: { entity_type: 'policy', id, enforcement, active, channels },
    });
    res.json({ success: true, data: rows[0] });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] update error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'policy_update_failed' });
  }
});

/** GET /:id/terms — the lexicon for one policy. */
router.get('/:id/terms', async (req: Request, res: Response) => {
  try {
    const terms = await prisma.$queryRaw<any[]>`
      SELECT * FROM surface_policy_terms WHERE policy_id = ${req.params.id}
      ORDER BY kind, term
    `;
    res.json({ success: true, data: terms });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] terms error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'term_list_failed' });
  }
});

/** POST /:id/terms — add a term; bumps the policy's lexicon_version. */
router.post('/:id/terms', async (req: Request, res: Response) => {
  try {
    const { term, kind } = req.body || {};
    if (!term || !['positive', 'negative'].includes(kind)) {
      return res.status(400).json({ success: false, error: 'term_and_kind_required' });
    }
    const rows = await prisma.$queryRaw<any[]>`
      INSERT INTO surface_policy_terms (id, policy_id, term, kind, created_by, created_at)
      VALUES (${'spt-' + Math.random().toString(36).slice(2, 15)}, ${req.params.id}, ${term.toLowerCase().trim()}, ${kind}, ${actorOf(req)}, now())
      RETURNING *
    `;
    await prisma.$executeRaw`
      UPDATE surface_policies SET lexicon_version = lexicon_version + 1, updated_at = now()
      WHERE id = ${req.params.id}
    `;
    res.json({ success: true, data: rows[0] });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] add term error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'term_add_failed' });
  }
});

/** DELETE /terms/:termId — remove a term; bumps lexicon_version. */
router.delete('/terms/:termId', async (req: Request, res: Response) => {
  try {
    const rows = await prisma.$queryRaw<{ policy_id: string }[]>`
      DELETE FROM surface_policy_terms WHERE id = ${req.params.termId} RETURNING policy_id
    `;
    if (!rows.length) return res.status(404).json({ success: false, error: 'term_not_found' });
    await prisma.$executeRaw`
      UPDATE surface_policies SET lexicon_version = lexicon_version + 1, updated_at = now()
      WHERE id = ${rows[0].policy_id}
    `;
    res.json({ success: true });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] delete term error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'term_delete_failed' });
  }
});

/** GET /flagged-items — the Policy review queue: flagged items + matched evidence. */
router.get('/flagged-items', async (req: Request, res: Response) => {
  try {
    const tenantId = req.query.tenant_id as string | undefined;
    const tenantClause = tenantId ? Prisma.sql`AND i.tenant_id = ${tenantId}` : Prisma.empty;
    const items = await prisma.$queryRaw<any[]>`
      SELECT i.id, i.tenant_id, i.name, i.sku, i.directory_category_id,
             i.policy_flags, i.policy_flag_evidence, i.policy_flags_overridden,
             i.policy_flags_evaluated_at,
             t.name AS tenant_name
      FROM inventory_items i
      JOIN tenants t ON t.id = i.tenant_id
      WHERE i.item_status = 'active'
        AND jsonb_array_length(COALESCE(i.policy_flags, '[]'::jsonb)) > 0
        ${tenantClause}
      ORDER BY i.policy_flags_evaluated_at DESC NULLS LAST
      LIMIT 500
    `;
    res.json({ success: true, data: items });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] flagged items error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'flagged_list_failed' });
  }
});

/** GET /readout/:tenantId — §3.1 SurfacePolicyReadout for one tenant. */
router.get('/readout/:tenantId', async (req: Request, res: Response) => {
  try {
    const readout = await surfacePolicyService.resolveReadout(req.params.tenantId);
    res.json({ success: true, data: readout });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] readout error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'readout_failed' });
  }
});

/** GET /category-readout?category= — §3.1 category-level readout (pre-tenant surfaces). */
router.get('/category-readout', async (req: Request, res: Response) => {
  try {
    const readout = await surfacePolicyService.resolveReadoutForCategory(
      (req.query.category as string) ?? null,
    );
    res.json({ success: true, data: readout });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] category readout error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'category_readout_failed' });
  }
});

/**
 * GET /regulated-categories — the category keys carrying policy tags.
 * Lightweight membership list for admin surfaces that badge regulated
 * categories without a per-row readout call (suggestions queue, seed form).
 */
router.get('/regulated-categories', async (_req: Request, res: Response) => {
  try {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, slug, name AS display_name, google_category_id, gcid, policy_tags
      FROM platform_categories
      WHERE COALESCE(array_length(policy_tags, 1), 0) > 0
        AND is_active IS DISTINCT FROM false
      ORDER BY slug
    `;
    res.json({ success: true, data: rows });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] regulated categories error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'regulated_categories_failed' });
  }
});

/** POST /items/:itemId/override — operator confirm/override; survives re-sweeps. */
router.post('/items/:itemId/override', async (req: Request, res: Response) => {
  try {
    const { flags } = req.body || {}; // optional replacement flag set; default: keep derived
    await prisma.$executeRaw`
      UPDATE inventory_items SET
        policy_flags = COALESCE(${flags ? JSON.stringify(flags) : null}::jsonb, policy_flags),
        policy_flags_overridden = true,
        updated_at = now()
      WHERE id = ${req.params.itemId}
    `;
    await audit({
      actor: actorOf(req),
      actorType: 'user',
      action: 'surface_policy.item_override',
      payload: { entity_type: 'inventory_item', id: req.params.itemId, flags },
    });
    res.json({ success: true });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] override error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'override_failed' });
  }
});

/** POST /items/:itemId/clear-override — release the override and re-derive. */
router.post('/items/:itemId/clear-override', async (req: Request, res: Response) => {
  try {
    const { itemId } = req.params;
    await prisma.$executeRaw`
      UPDATE inventory_items SET policy_flags_overridden = false, updated_at = now()
      WHERE id = ${itemId}
    `;
    const item = await prisma.inventory_items.findUnique({
      where: { id: itemId },
      select: { id: true, name: true, title: true, directory_category_id: true, category_path: true },
    });
    if (item) await surfacePolicyService.applyFlagsToItem(item as any);
    await audit({
      actor: actorOf(req),
      actorType: 'user',
      action: 'surface_policy.item_clear_override',
      payload: { entity_type: 'inventory_item', id: itemId },
    });
    res.json({ success: true });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] clear override error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'clear_override_failed' });
  }
});

/**
 * PATCH /categories/:id/policy-tags — retag a platform category.
 * Tags changing means derived flags are stale — kicks an async re-sweep of
 * every un-overridden item pointing at this category.
 */
router.patch('/categories/:id/policy-tags', async (req: Request, res: Response) => {
  try {
    const { policyTags } = req.body || {};
    if (!Array.isArray(policyTags)) {
      return res.status(400).json({ success: false, error: 'policyTags_array_required' });
    }
    const rows = await prisma.$queryRaw<any[]>`
      UPDATE platform_categories SET policy_tags = ${policyTags}::text[], updated_at = now()
      WHERE id = ${req.params.id}
      RETURNING id, slug, policy_tags
    `;
    if (!rows.length) return res.status(404).json({ success: false, error: 'category_not_found' });
    await audit({
      actor: actorOf(req),
      actorType: 'user',
      action: 'surface_policy.category_retag',
      payload: { entity_type: 'policy', id: req.params.id, policyTags },
    });

    // Re-sweep: re-derive flags for un-overridden items that reference this
    // category (by directory_category_id or category_path slug). Fire-and-
    // forget — the retag has already committed.
    surfacePolicyService.invalidateCache();
    const cat = rows[0];
    prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM inventory_items
      WHERE item_status = 'active' AND policy_flags_overridden = false
        AND (directory_category_id = ${cat.id} OR ${cat.slug} = ANY(category_path))
    `.then(async (items) => {
      for (const it of items) {
        const row = await prisma.inventory_items.findUnique({
          where: { id: it.id },
          select: { id: true, name: true, title: true, directory_category_id: true, category_path: true },
        });
        if (row) await surfacePolicyService.applyFlagsToItem(row as any);
      }
    }).catch((e) =>
      logger.warn('[Admin SurfacePolicy] retag re-sweep failed', undefined, { error: { name: e?.name, message: e?.message } }),
    );

    res.json({ success: true, data: cat, resweep: 'queued' });
  } catch (e: any) {
    logger.error('[Admin SurfacePolicy] retag error', undefined, { error: { name: e?.name, message: e?.message } });
    res.status(500).json({ success: false, error: 'retag_failed' });
  }
});

export default router;
