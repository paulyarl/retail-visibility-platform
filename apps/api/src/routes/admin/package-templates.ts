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
import { TemplateRegistryService } from '../../services/TemplateRegistryService';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

// §7.3 operator variant lock — '__base' forces the base artifact.
const variantSchema = z.string().regex(/^(__base|[a-z0-9_]+)$/).optional();
const applySchema = z.object({
  package_key: z.string().regex(/^get_[a-z]+$/),
  skip_samples: z.boolean().optional(),
  variant: variantSchema,
});

const dryRunSchema = z.object({
  package_key: z.string().regex(/^get_[a-z]+$/),
  variant: variantSchema,
});

// Golden-tenant capture (§2.3) — produces the draft artifact + manifest
// patch; the repo write is operator-side (artifacts are committed files,
// never API-written per §7.6).
const captureSchema = z
  .object({
    tenant_id: z.string().min(1).optional(),
    package_key: z.string().regex(/^[a-z][a-z0-9_]*$/),
    variant: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
    include_samples: z.boolean().optional(),
    sample_count: z
      .union([z.literal(5), z.literal(10), z.literal(20), z.literal(40)])
      .optional(),
    include_module_picks: z.boolean().optional(),
    include_all_settings: z.boolean().optional(),
    fan_out: z.boolean().optional(),
    // Package→package copy: clone a serving/approved artifact as the
    // draft's base — no donor tenant involved.
    source_package: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
    source_variant: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
    source_version: z.number().int().positive().optional(),
  })
  .refine((d) => d.tenant_id || d.source_package, {
    message: 'tenant_id or source_package required',
  })
  .refine((d) => !(d.source_package && d.fan_out), {
    message: 'source_package cannot fan out (no tenant shelves)',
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

// ── Tenant categories (§7.3 slot vocabulary) ──────────────────────────
// Any tenant's live category shelves — the same dsl ∪ queue-snapshot ∪
// stub-listing union coverage rows carry. The capture modal looks this
// up on selection so tenants outside coverage still suggest theirs.
router.get('/tenant-categories', async (req: Request, res: Response) => {
  try {
    const tenantId = typeof req.query.tenant_id === 'string' ? req.query.tenant_id : '';
    if (!tenantId) return res.status(400).json({ error: 'tenant_id required' });
    res.json(await TenantPackageTemplateService.tenantCategories(tenantId));
  } catch (err) {
    logger.error('[Admin package-templates] tenant-categories failed', undefined, {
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
      includeUnclaimedSeeds:
        req.query.include_unclaimed === '1' || req.query.include_unclaimed === 'true',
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

// ── Composer vocabulary — module→keys, settings columns, feature keys ──
router.get('/vocabulary', async (_req: Request, res: Response) => {
  try {
    res.json(await TenantPackageTemplateService.composerVocabulary());
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[Admin package-templates] vocabulary failed', undefined, { error: msg });
    res.status(500).json({ error: msg });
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
      parsed.data.variant,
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
        variant: parsed.data.variant,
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
    if (msg.startsWith('seed_unclaimed')) {
      return res.status(409).json({ error: msg });
    }
    res.status(msg.includes('not found') || msg.includes('Unknown package') ? 404 : 500)
      .json({ error: msg });
  }
});

// ── Golden-tenant capture (§2.3) ───────────────────────────────────────
// Platform-registry: writes a status='draft' registry row (source='captured')
// instead of emitting repo JSON — the row is the reviewable artifact.
router.post('/capture', async (req: Request, res: Response) => {
  const parsed = captureSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'invalid_capture_request' });
  }
  try {
    const { tenant_id, package_key, variant, include_samples, sample_count, include_module_picks, include_all_settings, fan_out, source_package, source_variant, source_version } = parsed.data;
    if (source_package) {
      // Package→package copy — clone the source artifact into a draft
      // under the target package, reconciled to the target's bound tier.
      const { draft, reconcile } = await TemplateRegistryService.capturePackageToDraft({
        sourcePackageKey: source_package,
        sourceCategory: source_variant,
        sourceVersion: source_version,
        packageKey: package_key,
        variant,
        actor: userId(req),
      });
      audit({
        actor: userId(req),
        actorType: 'user',
        action: 'package_template_capture',
        payload: {
          packageKey: package_key,
          sourcePackage: `${source_package}${source_variant ? `/${source_variant}` : ''}${source_version ? ` v${source_version}` : ''}`,
          variant: variant ?? null,
          versionId: draft.id,
        },
      });
      return res.json({ draft, reconcile });
    }
    if (!tenant_id) {
      return res.status(400).json({ error: 'invalid_capture_request' });
    }
    if (fan_out) {
      // One draft per live category shelf (primary + all secondaries)
      const { drafts, categories, reconcile } = await TemplateRegistryService.captureFanOut({
        tenantId: tenant_id,
        packageKey: package_key,
        includeSamples: include_samples,
        sampleCount: sample_count,
        includeModulePicks: include_module_picks,
        includeAllSettings: include_all_settings,
        actor: userId(req),
      });
      audit({
        actor: userId(req),
        actorType: 'user',
        action: 'package_template_capture',
        payload: { tenantId: tenant_id, packageKey: package_key, fanOut: true, categories, versionIds: drafts.map((d) => d.id) },
      });
      return res.json({ drafts, categories, reconcile });
    }
    const { draft, reconcile } = await TemplateRegistryService.captureToDraft({
      tenantId: tenant_id,
      packageKey: package_key,
      variant,
      includeSamples: include_samples,
      sampleCount: sample_count,
      includeModulePicks: include_module_picks,
      includeAllSettings: include_all_settings,
      actor: userId(req),
    });
    audit({
      actor: userId(req),
      actorType: 'user',
      action: 'package_template_capture',
      payload: { tenantId: tenant_id, packageKey: package_key, variant: variant ?? null, versionId: draft.id },
    });
    res.json({ draft, reconcile });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error('[Admin package-templates] capture failed', undefined, { error: msg });
    res.status(msg.includes('not found') ? 404 : 500).json({ error: msg });
  }
});

// ── Registry lifecycle (platform-registry spec §7) ──────────────────────
const draftSchema = z.object({
  package_key: z.string().regex(/^[a-z][a-z0-9_]*$/),
  category: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
  content: z.record(z.string(), z.unknown()),
});
const patchSchema = z.object({ content: z.record(z.string(), z.unknown()) });
const rejectSchema = z.object({ note: z.string().min(1) });
const rollbackSchema = z.object({
  category: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
  reason: z.string().min(1),
  to_version_id: z.string().optional(),
});

function registryError(res: Response, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  const validation = (err as { validation?: unknown }).validation;
  if (validation) return res.status(422).json({ error: 'validation_failed', validation });
  const status = msg.includes('not_found') || msg.includes('not found') ? 404
    : msg.includes('four_eyes') ? 403
    : msg === 'validation_failed' ? 422
    : 409; // state-guard failures (wrong status, current-version, no prior)
  return res.status(status).json({ error: msg });
}

router.get('/registry', async (_req: Request, res: Response) => {
  try {
    res.json({ versions: await TemplateRegistryService.listRegistry() });
  } catch (err) { registryError(res, err); }
});

router.get('/registry/drift', async (_req: Request, res: Response) => {
  try {
    res.json({ drift: await TemplateRegistryService.driftReport() });
  } catch (err) { registryError(res, err); }
});

router.get('/registry/diff', async (req: Request, res: Response) => {
  try {
    const from = await TemplateRegistryService.getVersion(String(req.query.from));
    const to = await TemplateRegistryService.getVersion(String(req.query.to));
    if (!from || !to) return res.status(404).json({ error: 'version_not_found' });
    res.json({ from: { id: from.id, label: `${from.package_key}${from.category ? `.${from.category}` : ''} v${from.version}` },
               to: { id: to.id, label: `${to.package_key}${to.category ? `.${to.category}` : ''} v${to.version}` },
               diff: TemplateRegistryService.diffContents(from.content, to.content) });
  } catch (err) { registryError(res, err); }
});

router.get('/registry/export', async (req: Request, res: Response) => {
  try {
    res.json({ bundle: await TemplateRegistryService.exportBundle(String(req.query.id)) });
  } catch (err) { registryError(res, err); }
});

router.post('/registry/import', async (req: Request, res: Response) => {
  try {
    const row = await TemplateRegistryService.importBundle(req.body?.bundle ?? req.body, userId(req));
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_import',
            payload: { versionId: row.id, packageKey: row.package_key, category: row.category, version: row.version } });
    res.json({ version: row });
  } catch (err) { registryError(res, err); }
});

// ── Package catalog (catalog spec §4) — registered before /registry/:id ──
const packageCreateSchema = z.object({
  display_name: z.string().min(1),
  package_key: z.string().regex(/^[a-z][a-z0-9_]*$/).optional(),
  expected_tier_key: z.string().regex(/^[a-z][a-z0-9_]*$/).nullable().optional(),
  scope: z.enum(['tenant', 'organization']).optional(),
  public_key: z.string().regex(/^[a-z][a-z0-9_]*$/).nullable().optional(),
  auto_apply: z.boolean().optional(),
  notes: z.string().nullable().optional(),
});
const packagePatchSchema = packageCreateSchema.partial().omit({ package_key: true });

router.get('/registry/package-tiers', async (_req: Request, res: Response) => {
  try {
    res.json({ tiers: await TemplateRegistryService.listPackageTiers() });
  } catch (err) { registryError(res, err); }
});

router.get('/registry/packages', async (_req: Request, res: Response) => {
  try {
    res.json({ packages: await TemplateRegistryService.listPackageCatalog() });
  } catch (err) { registryError(res, err); }
});

router.post('/registry/packages', async (req: Request, res: Response) => {
  const parsed = packageCreateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_package', issues: parsed.error.issues });
  try {
    const d = parsed.data;
    const row = await TemplateRegistryService.createPackage({
      displayName: d.display_name,
      packageKey: d.package_key,
      expectedTierKey: d.expected_tier_key ?? null,
      scope: d.scope,
      publicKey: d.public_key ?? null,
      autoApply: d.auto_apply,
      notes: d.notes ?? null,
      actor: userId(req),
    });
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_package_create',
            payload: { packageKey: row.package_key, expectedTierKey: d.expected_tier_key ?? null, scope: d.scope ?? 'tenant' } });
    res.status(201).json({ package: row });
  } catch (err) { registryError(res, err); }
});

router.patch('/registry/packages/:packageKey', async (req: Request, res: Response) => {
  const parsed = packagePatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_package', issues: parsed.error.issues });
  try {
    const d = parsed.data;
    const row = await TemplateRegistryService.updatePackage(req.params.packageKey, {
      displayName: d.display_name,
      expectedTierKey: d.expected_tier_key,
      scope: d.scope,
      publicKey: d.public_key,
      autoApply: d.auto_apply,
      notes: d.notes,
      actor: userId(req),
    });
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_package_update',
            payload: { packageKey: req.params.packageKey, fields: Object.keys(d) } });
    res.json({ package: row });
  } catch (err) { registryError(res, err); }
});

router.post('/registry/drafts', async (req: Request, res: Response) => {
  const parsed = draftSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_draft' });
  try {
    const row = await TemplateRegistryService.createDraft({
      packageKey: parsed.data.package_key,
      category: parsed.data.category,
      content: parsed.data.content,
      actor: userId(req),
    });
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_draft_create',
            payload: { versionId: row.id, packageKey: row.package_key, version: row.version } });
    res.status(201).json({ draft: row });
  } catch (err) { registryError(res, err); }
});

router.patch('/registry/drafts/:id', async (req: Request, res: Response) => {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid_draft' });
  try {
    const row = await TemplateRegistryService.updateDraft(req.params.id, parsed.data.content, userId(req));
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_draft_edit',
            payload: { versionId: row.id } });
    res.json({ draft: row });
  } catch (err) { registryError(res, err); }
});

router.delete('/registry/drafts/:id', async (req: Request, res: Response) => {
  try {
    await TemplateRegistryService.discardDraft(req.params.id);
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_draft_discard',
            payload: { versionId: req.params.id } });
    res.json({ ok: true });
  } catch (err) { registryError(res, err); }
});

router.get('/registry/:id', async (req: Request, res: Response) => {
  try {
    const row = await TemplateRegistryService.getVersion(req.params.id);
    if (!row) return res.status(404).json({ error: 'version_not_found' });
    res.json({ version: row });
  } catch (err) { registryError(res, err); }
});

router.post('/registry/:id/validate', async (req: Request, res: Response) => {
  try {
    res.json(await TemplateRegistryService.validateDraft(req.params.id));
  } catch (err) { registryError(res, err); }
});

// Lifecycle transitions — one handler shape; the service owns state guards.
const transition = (
  verb: 'submit' | 'approve' | 'publish' | 'retire',
  fn: (id: string, actor: string) => Promise<unknown>,
) => async (req: Request, res: Response) => {
  try {
    const row = await fn(req.params.id, userId(req));
    audit({ actor: userId(req), actorType: 'user', action: `package_template_${verb}`,
            payload: { versionId: req.params.id } });
    res.json({ version: row });
  } catch (err) { registryError(res, err); }
};

router.post('/registry/:id/submit', transition('submit', (id, a) => TemplateRegistryService.submit(id, a)));
router.post('/registry/:id/approve', transition('approve', (id, a) => TemplateRegistryService.approve(id, a)));
router.post('/registry/:id/publish', transition('publish', (id, a) => TemplateRegistryService.publish(id, a)));
router.post('/registry/:id/retire', transition('retire', (id, a) => TemplateRegistryService.retire(id, a)));

router.post('/registry/:id/reject', async (req: Request, res: Response) => {
  const parsed = rejectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'rejection_note required' });
  try {
    const row = await TemplateRegistryService.reject(req.params.id, userId(req), parsed.data.note);
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_reject',
            payload: { versionId: req.params.id } });
    res.json({ version: row });
  } catch (err) { registryError(res, err); }
});

router.post('/registry/:packageKey/rollback', async (req: Request, res: Response) => {
  const parsed = rollbackSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'rollback reason required' });
  try {
    const row = await TemplateRegistryService.rollback(
      req.params.packageKey, parsed.data.category ?? '', userId(req), parsed.data.reason, parsed.data.to_version_id,
    );
    audit({ actor: userId(req), actorType: 'user', action: 'package_template_rollback',
            payload: { packageKey: req.params.packageKey, category: parsed.data.category ?? '', toVersionId: row.id, reason: parsed.data.reason } });
    res.json({ version: row });
  } catch (err) { registryError(res, err); }
});

export default router;
