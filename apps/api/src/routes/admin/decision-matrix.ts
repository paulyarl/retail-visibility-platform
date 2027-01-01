/**
 * Admin Decision Matrix Routes (Slice 6.4/6.5 backend)
 *
 * Working-set CRUD for surfaces/modes/cells, publish with validation,
 * release rollback, release + audit listings.
 * Auth: authenticateToken + requireAdmin applied at mount (admin.routes.ts).
 *
 * Spec: docs/HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC.md §15.4, Slice 6.
 */

import { Router, Request, Response } from 'express';
import { z } from 'zod';
import {
  listWorkingSet, upsertSurface, upsertMode, upsertCell,
  publish, rollback, listReleases, listAudit, previewPublish,
} from '../../services/DecisionMatrixService';
import { TemplateRegistryService } from '../../services/TemplateRegistryService';
import { prisma } from '../../prisma';
import { logger } from '../../logger';

const router = Router();

const surfaceSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/),
  label: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  journey_stage: z.string().max(40).nullable().optional(),
  sort_order: z.number().int().optional(),
  is_active: z.boolean().optional(),
});

const modeSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/),
  label: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  is_operational: z.boolean().optional(),
  fulfillment_kind: z.enum(['self_serve', 'human_crm', 'platform_ops']).nullable().optional(),
  sort_order: z.number().int().optional(),
  is_active: z.boolean().optional(),
});

const cellSchema = z.object({
  surface_key: z.string().min(1),
  mode_key: z.string().min(1),
  slot: z.number().int().min(0).max(20).optional(),
  compatibility: z.enum(['compatible', 'unsupported', 'hidden']).optional(),
  package_key: z.string().max(60).regex(/^[a-z0-9_]+$/).nullable().optional(),
  tier_key: z.string().max(60).nullable().optional(),
  feature_key: z.string().max(120).nullable().optional(),
  cta_label: z.string().max(120).nullable().optional(),
  cta_href: z.string().max(300).nullable().optional(),
  evidence: z.array(z.unknown()).optional(),
  notes: z.string().max(2000).nullable().optional(),
  sort_order: z.number().int().optional(),
});

// Actor stamp: full name → user id → email (last resort only).
const actorOf = (req: Request) => {
  const u = (req as any).user;
  const name = [u?.first_name, u?.last_name].filter(Boolean).join(' ').trim();
  return (name || u?.userId || u?.user_id || u?.email) as string | undefined;
};

// GET / — working set + latest release summary (?all=1 includes inactive rows)
router.get('/', async (req: Request, res: Response) => {
  try {
    const includeInactive = req.query.all === '1' || req.query.all === 'true';
    const [working, releases] = await Promise.all([
      listWorkingSet({ includeInactive }),
      listReleases(),
    ]);
    res.json({ success: true, ...working, latestRelease: releases[0] ?? null });
  } catch (error) {
    logger.error('[DecisionMatrix] GET / failed', undefined, { error });
    res.status(500).json({ success: false, error: 'matrix_load_failed' });
  }
});

// GET /options — validated picklists for the cell editor (Slice 6.7):
// package catalog (name/tier-binding/scope/public vocab), tiers with
// tier_class flags, active bsaas_catalog features.
router.get('/options', async (_req: Request, res: Response) => {
  try {
    const [packages, tiers, features] = await Promise.all([
      TemplateRegistryService.listPackageCatalog(),
      TemplateRegistryService.listPackageTiers(),
      prisma.bsaas_catalog.findMany({
        where: { is_active: true },
        select: { feature_key: true, marketing_name: true, price_cents: true, billing_cycle: true },
        orderBy: { feature_key: 'asc' },
      }),
    ]);
    res.json({ success: true, packages, tiers, features });
  } catch (error) {
    logger.error('[DecisionMatrix] GET /options failed', undefined, { error });
    res.status(500).json({ success: false, error: 'options_load_failed' });
  }
});

// GET /preview — validation + diff vs the serving release/fallback
router.get('/preview', async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, ...(await previewPublish()) });
  } catch (error) {
    logger.error('[DecisionMatrix] GET /preview failed', undefined, { error });
    res.status(500).json({ success: false, error: 'preview_failed' });
  }
});

// PUT /surfaces — upsert by key
router.put('/surfaces', async (req: Request, res: Response) => {
  const parsed = surfaceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
  try {
    const row = await upsertSurface(parsed.data, actorOf(req));
    res.json({ success: true, surface: row });
  } catch (error) {
    logger.error('[DecisionMatrix] PUT /surfaces failed', undefined, { error });
    res.status(500).json({ success: false, error: 'surface_upsert_failed' });
  }
});

// PUT /modes — upsert by key
router.put('/modes', async (req: Request, res: Response) => {
  const parsed = modeSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
  try {
    const row = await upsertMode(parsed.data, actorOf(req));
    res.json({ success: true, mode: row });
  } catch (error) {
    logger.error('[DecisionMatrix] PUT /modes failed', undefined, { error });
    res.status(500).json({ success: false, error: 'mode_upsert_failed' });
  }
});

// PUT /cells — upsert by surface_key × mode_key
router.put('/cells', async (req: Request, res: Response) => {
  const parsed = cellSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: 'invalid_payload', details: parsed.error.flatten() });
  try {
    const row = await upsertCell(parsed.data, actorOf(req));
    res.json({ success: true, cell: row });
  } catch (error: any) {
    if (error?.statusCode === 404) return res.status(404).json({ success: false, error: 'surface_or_mode_not_found' });
    logger.error('[DecisionMatrix] PUT /cells failed', undefined, { error });
    res.status(500).json({ success: false, error: 'cell_upsert_failed' });
  }
});

// POST /publish — validate working set, freeze snapshot into a new release
router.post('/publish', async (req: Request, res: Response) => {
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 2000) : undefined;
  try {
    const result = await publish(actorOf(req), notes);
    if (!result.ok) {
      return res.status(422).json({ success: false, error: 'validation_failed', issues: result.issues });
    }
    res.json({ success: true, release: result.release });
  } catch (error) {
    logger.error('[DecisionMatrix] POST /publish failed', undefined, { error });
    res.status(500).json({ success: false, error: 'publish_failed' });
  }
});

// GET /releases — release history
router.get('/releases', async (req: Request, res: Response) => {
  try {
    res.json({ success: true, releases: await listReleases() });
  } catch (error) {
    logger.error('[DecisionMatrix] GET /releases failed', undefined, { error });
    res.status(500).json({ success: false, error: 'releases_load_failed' });
  }
});

// POST /releases/:version/rollback — republish an older snapshot's status
router.post('/releases/:version/rollback', async (req: Request, res: Response) => {
  const version = Number(req.params.version);
  if (!Number.isInteger(version) || version < 1) {
    return res.status(400).json({ success: false, error: 'invalid_version' });
  }
  try {
    const result = await rollback(version, actorOf(req));
    res.json({ success: true, ...result });
  } catch (error: any) {
    if (error?.statusCode === 404) return res.status(404).json({ success: false, error: 'release_not_found' });
    logger.error('[DecisionMatrix] rollback failed', undefined, { error });
    res.status(500).json({ success: false, error: 'rollback_failed' });
  }
});

// GET /audit — admin action trail
router.get('/audit', async (req: Request, res: Response) => {
  try {
    res.json({ success: true, entries: await listAudit() });
  } catch (error) {
    logger.error('[DecisionMatrix] GET /audit failed', undefined, { error });
    res.status(500).json({ success: false, error: 'audit_load_failed' });
  }
});

export default router;
