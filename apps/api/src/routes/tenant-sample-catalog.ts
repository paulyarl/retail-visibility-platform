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
