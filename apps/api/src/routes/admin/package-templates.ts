/**
 * Package Templates Admin Routes — TENANT_PACKAGE_TEMPLATE_SPEC §7 cockpit.
 *
 * Auth: authenticateToken + requireAdmin (mounted in admin.routes.ts)
 *
 * GET  /api/admin/package-templates                       — fleet ledger (§7.1) + package list
 * GET  /api/admin/package-templates/coverage              — never-templated tenants (§7.2)
 * GET  /api/admin/package-templates/distribution          — version distribution (§7.4)
 * GET  /api/admin/package-templates/analytics             — cohort acceleration (Phase 3)
 * GET  /api/admin/package-templates/tenants/:tenantId     — per-tenant history + sample status (§7.3)
 * POST /api/admin/package-templates/tenants/:tenantId/dry-run { package_key }
 * POST /api/admin/package-templates/tenants/:tenantId/apply   { package_key, skip_samples? }
 * POST /api/admin/package-templates/capture    { tenant_id, package_key, variant?, include_samples? }
 *                                              — golden-tenant capture → draft artifact + manifest patch (§2.3)
 *
 * Guardrail (§7.6): the only write is apply-with-confirmation via the
 * service; template *content* is never editable here — repo artifacts only.
 */
import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { TenantPackageTemplateService } from '../../services/TenantPackageTemplateService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

const applySchema = z.object({
  package_key: z.string().regex(/^get_[a-z]+$/),
  skip_samples: z.boolean().optional(),
});

const dryRunSchema = z.object({
  package_key: z.string().regex(/^get_[a-z]+$/),
});

// Golden-tenant capture (§2.3) — produces the draft artifact + manifest
// patch; the repo write is operator-side (artifacts are committed files,
// never API-written per §7.6).
const captureSchema = z.object({
  tenant_id: z.string().min(1),
  package_key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  variant: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
  include_samples: z.boolean().optional(),
});

function userId(req: Request): string {
  return (req as any).user?.userId || (req as any).user?.id || 'unknown';
}

// ── Fleet ledger (§7.1) ────────────────────────────────────────────────
router.get('/', async (req: Request, res: Response) => {
  try {
    const { rows, total } = await TenantPackageTemplateService.fleetLedger({
      packageKey: typeof req.query.package === 'string' ? req.query.package : undefined,
      version: req.query.version !== undefined ? Number(req.query.version) : undefined,
      source: typeof req.query.source === 'string' ? req.query.source : undefined,
      from: typeof req.query.from === 'string' ? req.query.from : undefined,
      to: typeof req.query.to === 'string' ? req.query.to : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      offset: req.query.offset !== undefined ? Number(req.query.offset) : undefined,
    });
    res.json({
      packages: TenantPackageTemplateService.listPackages(),
      ledger: rows,
      total,
    });
  } catch (err) {
    logger.error('[Admin package-templates] ledger failed', undefined, {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Coverage (§7.2) ────────────────────────────────────────────────────
router.get('/coverage', async (req: Request, res: Response) => {
  try {
    const result = await TenantPackageTemplateService.coverage({
      tier: typeof req.query.tier === 'string' ? req.query.tier : undefined,
      limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      offset: req.query.offset !== undefined ? Number(req.query.offset) : undefined,
    });
    res.json(result);
  } catch (err) {
    logger.error('[Admin package-templates] coverage failed', undefined, {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Version distribution (§7.4) ────────────────────────────────────────
router.get('/distribution', async (_req: Request, res: Response) => {
  try {
    res.json({
      packages: TenantPackageTemplateService.listPackages(),
      distribution: await TenantPackageTemplateService.versionDistribution(),
    });
  } catch (err) {
    logger.error('[Admin package-templates] distribution failed', undefined, {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Cohort analytics (Phase 3 — acceleration metrics) ─────────────────
router.get('/analytics', async (_req: Request, res: Response) => {
  try {
    res.json(await TenantPackageTemplateService.cohortAnalytics());
  } catch (err) {
    logger.error('[Admin package-templates] analytics failed', undefined, {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Per-tenant history + activation signals (§7.3) ─────────────────────
router.get('/tenants/:tenantId', async (req: Request, res: Response) => {
  try {
    const tenantId = req.params.tenantId;
    const [history, sampleStatus] = await Promise.all([
      TenantPackageTemplateService.getHistory(tenantId),
      TenantPackageTemplateService.sampleStatus(tenantId),
    ]);
    res.json({ tenantId, history, sample_status: sampleStatus });
  } catch (err) {
    logger.error('[Admin package-templates] tenant history failed', undefined, {
      error: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

// ── Dry-run diff preview (Path C, §7.2 one-click) ──────────────────────
router.post('/tenants/:tenantId/dry-run', async (req: Request, res: Response) => {
  const parsed = dryRunSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_package_key' });
  }
  try {
    const result = await TenantPackageTemplateService.dryRun(
      req.params.tenantId,
      parsed.data.package_key,
    );
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[Admin package-templates] dry-run failed', undefined, { error: msg });
    res.status(msg.includes('not found') || msg.includes('Unknown package') ? 404 : 500)
      .json({ error: msg });
  }
});

// ── Apply with confirmation (Path C — the only write, §7.6) ────────────
router.post('/tenants/:tenantId/apply', async (req: Request, res: Response) => {
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_package_key' });
  }
  const actor = userId(req);
  try {
    const result = await TenantPackageTemplateService.apply(
      req.params.tenantId,
      parsed.data.package_key,
      {
        source: 'operator',
        appliedBy: actor,
        skipSamples: parsed.data.skip_samples ?? false,
      },
    );
    audit({
      actor,
      actorType: 'user',
      action: 'package_template_apply',
      payload: {
        tenantId: req.params.tenantId,
        packageKey: parsed.data.package_key,
        skipSamples: parsed.data.skip_samples ?? false,
        ledgerId: result.ledgerId ?? null,
      },
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[Admin package-templates] apply failed', undefined, { error: msg });
    res.status(msg.includes('not found') || msg.includes('Unknown package') ? 404 : 500)
      .json({ error: msg });
  }
});

// ── Golden-tenant capture (§2.3) ───────────────────────────────────────
router.post('/capture', async (req: Request, res: Response) => {
  const parsed = captureSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_capture_request' });
  }
  try {
    const { tenant_id, package_key, variant, include_samples } = parsed.data;
    const draft = await TenantPackageTemplateService.captureAsDraft(tenant_id, package_key, {
      includeSampleCatalog: include_samples ?? true,
    });
    const slot = TenantPackageTemplateService.describeDraftSlot(package_key, variant);
    draft.meta.version = slot.version;
    if (variant) (draft.meta as Record<string, unknown>).category = variant;
    audit({
      actor: userId(req),
      actorType: 'user',
      action: 'package_template_capture',
      payload: { tenantId: tenant_id, packageKey: package_key, variant: variant ?? null, version: slot.version },
    });
    res.json({ file: slot.file, manifest_patch: slot.manifestPatch, template: draft });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[Admin package-templates] capture failed', undefined, { error: msg });
    res.status(msg.includes('not found') ? 404 : 500).json({ error: msg });
  }
});

export default router;
