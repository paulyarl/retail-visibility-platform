/**
 * Admin Partner Billing Routes (AGENCY_ENGAGEMENT_SPEC §9.3/§9.4, D1/D3/D4)
 *
 * Manual collection rail for the pilot:
 *   - Render the wholesale invoice for an agency org + period (what the agency
 *     owes the platform for agency-billed clients)
 *   - Render the rev-share payout (what the platform owes the agency for
 *     platform-billed clients)
 *   - Mark status transitions (accrued → invoiced → paid; accrued → void)
 *   - Manually (re)run the monthly accrual for a period
 *
 * Mounted at /api/admin/partner-billing with authenticateToken + requireAdmin
 * applied at the mount in admin.routes.ts.
 */

import { Router } from 'express';
import { z } from 'zod';
import { getPartnerLedgerService } from '../../services/partner/PartnerLedgerService';
import { accruePartnerLedgers } from '../../jobs/partner-ledger-accrual';
import { audit } from '../../audit';
import { logger } from '../../logger';

const router = Router();

const periodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'period must be YYYY-MM');

/** GET /orgs/:orgId/invoice/:period — render the wholesale invoice */
router.get('/orgs/:orgId/invoice/:period', async (req, res) => {
  try {
    const period = periodSchema.parse(req.params.period);
    const invoice = await getPartnerLedgerService().renderWholesaleInvoice(req.params.orgId, period);
    if (!invoice) return res.status(404).json({ success: false, error: 'Organization not found' });
    res.json({ success: true, invoice });
  } catch (error: any) {
    logger.error('[PartnerBilling] invoice render failed:', undefined, { error: { name: error?.name || 'Error', message: error?.message || String(error) } });
    res.status(500).json({ success: false, error: error?.message || 'Failed to render invoice' });
  }
});

/** GET /orgs/:orgId/payout/:period — render the rev-share payout */
router.get('/orgs/:orgId/payout/:period', async (req, res) => {
  try {
    const period = periodSchema.parse(req.params.period);
    const payout = await getPartnerLedgerService().renderRevsharePayout(req.params.orgId, period);
    if (!payout) return res.status(404).json({ success: false, error: 'Organization not found' });
    res.json({ success: true, payout });
  } catch (error: any) {
    logger.error('[PartnerBilling] payout render failed:', undefined, { error: { name: error?.name || 'Error', message: error?.message || String(error) } });
    res.status(500).json({ success: false, error: error?.message || 'Failed to render payout' });
  }
});

const statusSchema = z.object({ status: z.enum(['invoiced', 'paid', 'void']) });

/** POST /orgs/:orgId/invoice/:period/status — mark invoiced | paid | void */
router.post('/orgs/:orgId/invoice/:period/status', async (req, res) => {
  try {
    const period = periodSchema.parse(req.params.period);
    const { status } = statusSchema.parse(req.body);
    const count = await getPartnerLedgerService().markWholesaleStatus(req.params.orgId, period, status);
    await audit({
      actor: (req as any).user?.id || 'admin',
      action: 'partner_wholesale_status_update',
      payload: { organizationId: req.params.orgId, period, status, linesUpdated: count },
    }).catch(() => {});
    res.json({ success: true, linesUpdated: count });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Status update failed' });
  }
});

const payoutStatusSchema = z.object({ status: z.enum(['payable', 'paid', 'void']) });

/** POST /orgs/:orgId/payout/:period/status — mark payable | paid | void */
router.post('/orgs/:orgId/payout/:period/status', async (req, res) => {
  try {
    const period = periodSchema.parse(req.params.period);
    const { status } = payoutStatusSchema.parse(req.body);
    const count = await getPartnerLedgerService().markRevshareStatus(req.params.orgId, period, status);
    await audit({
      actor: (req as any).user?.id || 'admin',
      action: 'partner_revshare_status_update',
      payload: { organizationId: req.params.orgId, period, status, linesUpdated: count },
    }).catch(() => {});
    res.json({ success: true, linesUpdated: count });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Status update failed' });
  }
});

/** POST /accrue/:period — manual accrual run (backfill / testing) */
router.post('/accrue/:period', async (req, res) => {
  try {
    const period = periodSchema.parse(req.params.period);
    const result = await accruePartnerLedgers(period);
    await audit({
      actor: (req as any).user?.id || 'admin',
      action: 'partner_ledger_accrual_sync',
      payload: result,
    }).catch(() => {});
    res.json({ success: result.errors.length === 0, ...result });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error?.message || 'Accrual failed' });
  }
});

export default router;
