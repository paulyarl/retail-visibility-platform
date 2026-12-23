/**
 * Tenant Sample Catalog Routes — merchant-facing affordance over
 * TENANT_PACKAGE_TEMPLATE_SPEC sample items (source='TEMPLATE_DEMO').
 *
 * Auth: authenticateToken per route; writes require requireTenantAdmin.
 *
 * GET  /:tenantId/sample-catalog                 — status (remaining count)
 * POST /:tenantId/sample-catalog/replace         — remove all sample items
 * POST /:tenantId/sample-catalog/convert-all     — claim all samples as real
 * POST /:tenantId/sample-catalog/items/:itemId/convert { edits } — one item
 * POST /:tenantId/apply-template                 — Path B (§3.2): merchant
 *        self-apply "Start with the essentials" — { packageKey, skipSamples?,
 *        dryRun? } → { diff, ledgerId }. Up-only: 409 template_would_downgrade.
 */
import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth';
import { requireTenantAdmin } from '../middleware/permissions';
import { TenantPackageTemplateService } from '../services/TenantPackageTemplateService';
import { prisma } from '../prisma';
import { z } from 'zod';

const router = Router();

const convertSchema = z.object({
  edits: z.record(z.string(), z.unknown()).optional(),
});

const applyTemplateSchema = z.object({
  packageKey: z.string().regex(/^get_[a-z]+$/),
  skipSamples: z.boolean().optional(),
  dryRun: z.boolean().optional(),
});

// ── Path B (spec §3.2): "Start with the essentials" on an existing tenant ──
router.post(
  '/:tenantId/apply-template',
  authenticateToken,
  requireTenantAdmin,
  async (req: Request, res: Response) => {
    const parsed = applyTemplateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_body' });
    }
    const { packageKey, skipSamples, dryRun } = parsed.data;

    let resolution;
    try {
      resolution = await TenantPackageTemplateService.resolveCurrent(packageKey);
    } catch {
      return res.status(404).json({ error: 'unknown_package' });
    }

    try {
      const tenant = await prisma.tenants.findUnique({
        where: { id: req.params.tenantId },
        select: { subscription_tier: true },
      });
      if (!tenant) {
        return res.status(404).json({ error: 'tenant_not_found' });
      }

      // Up-only (spec §3.2): the target package's tier must not sit below
      // the tenant's current rung — a downgrade shape gets a 409.
      const targetTier = resolution.template.tier?.tier_key;
      const currentTier = tenant.subscription_tier ?? 'directory_presence';
      if (
        targetTier &&
        !TenantPackageTemplateService.isSameOrHigherTier(currentTier, targetTier)
      ) {
        return res.status(409).json({
          error: 'template_would_downgrade',
          currentTier,
          targetTier,
        });
      }

      const actor =
        (req as any).user?.userId || (req as any).user?.id || 'unknown';
      const result = await TenantPackageTemplateService.apply(
        req.params.tenantId,
        packageKey,
        { source: 'claim', appliedBy: actor, skipSamples, dryRun },
      );
      res.json({
        success: true,
        diff: result.diff,
        ledgerId: result.ledgerId,
        warnings: result.warnings,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'internal_error';
      res.status(msg.startsWith('seed_unclaimed') ? 409 : 500).json({
        error: msg,
      });
    }
  },
);

router.get('/:tenantId/sample-catalog', authenticateToken, async (req: Request, res: Response) => {
  try {
    const status = await TenantPackageTemplateService.sampleStatus(req.params.tenantId);
    res.json({ success: true, ...status });
  } catch (err) {
    res.status(500).json({ error: 'internal_error' });
  }
});

router.post(
  '/:tenantId/sample-catalog/replace',
  authenticateToken,
  requireTenantAdmin,
  async (req: Request, res: Response) => {
    try {
      const result = await TenantPackageTemplateService.replaceSampleCatalog(req.params.tenantId);
      res.json({ success: true, ...result });
    } catch (err) {
      res.status(500).json({ error: 'internal_error' });
    }
  },
);

router.post(
  '/:tenantId/sample-catalog/convert-all',
  authenticateToken,
  requireTenantAdmin,
  async (req: Request, res: Response) => {
    try {
      const result = await prisma.inventory_items.updateMany({
        where: { tenant_id: req.params.tenantId, source: 'TEMPLATE_DEMO' },
        data: { source: 'MANUAL' },
      });
      res.json({ success: true, converted: result.count });
    } catch (err) {
      res.status(500).json({ error: 'internal_error' });
    }
  },
);

router.post(
  '/:tenantId/sample-catalog/items/:itemId/convert',
  authenticateToken,
  requireTenantAdmin,
  async (req: Request, res: Response) => {
    const parsed = convertSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'invalid_body' });
    }
    try {
      // Ownership + demo-source check: only this tenant's TEMPLATE_DEMO rows convert.
      const item = await prisma.inventory_items.findFirst({
        where: {
          id: req.params.itemId,
          tenant_id: req.params.tenantId,
          source: 'TEMPLATE_DEMO',
        },
        select: { id: true },
      });
      if (!item) {
        return res.status(404).json({ error: 'sample_item_not_found' });
      }
      const updated = await TenantPackageTemplateService.convertSampleToReal(
        item.id,
        parsed.data.edits ?? {},
      );
      res.json({ success: true, item: updated });
    } catch (err) {
      res.status(500).json({ error: 'internal_error' });
    }
  },
);

export default router;
