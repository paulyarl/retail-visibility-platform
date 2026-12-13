/**
 * Partner Ledger Accrual Job (AGENCY_ENGAGEMENT_SPEC §9.4/§9.3)
 *
 * Runs on the 1st of each month and accrues the just-ended period:
 *   1. partner_wholesale_ledger — wholesale lines per agency-billed member
 *      tenant (zero-value + metadata.pilot for pilot clients — D3)
 *   2. partner_revshare_ledger — rev-share lines per paid invoice on
 *      platform-billed member tenants
 *
 * Both accruals are idempotent upserts keyed on the natural line key; re-runs
 * rewrite only rows still in 'accrued'. Collection is manual (D1): an admin
 * renders the invoice and marks invoiced/paid.
 *
 * Run schedule: 1st of each month at 00:10 UTC
 */

import { getPartnerLedgerService } from '../services/partner/PartnerLedgerService';
import { scheduleJob } from './registry';
import { logger } from '../logger';

export interface PartnerAccrualResult {
  period: string;
  wholesale: { orgsSeen: number; linesUpserted: number; warnings: string[] };
  revshare: { orgsSeen: number; linesUpserted: number; warnings: string[] };
  errors: string[];
}

const JOB_NAME = 'partner-ledger-accrual';

function previousPeriodKey(): string {
  const now = new Date();
  const y = now.getUTCMonth() === 0 ? now.getUTCFullYear() - 1 : now.getUTCFullYear();
  const m = now.getUTCMonth() === 0 ? 12 : now.getUTCMonth();
  return `${y}-${String(m).padStart(2, '0')}`;
}

export async function accruePartnerLedgers(period = previousPeriodKey()): Promise<PartnerAccrualResult> {
  const service = getPartnerLedgerService();
  const result: PartnerAccrualResult = {
    period,
    wholesale: { orgsSeen: 0, linesUpserted: 0, warnings: [] },
    revshare: { orgsSeen: 0, linesUpserted: 0, warnings: [] },
    errors: [],
  };

  try {
    const w = await service.accrueWholesalePeriod(period);
    result.wholesale = { orgsSeen: w.orgsSeen, linesUpserted: w.linesUpserted, warnings: w.warnings };
  } catch (e: any) {
    logger.error('[PartnerLedgerAccrual] wholesale accrual failed', undefined, { error: { name: e?.name || 'Error', message: e?.message || String(e) } });
    result.errors.push(`wholesale: ${e?.message || e}`);
  }

  try {
    const r = await service.accrueRevsharePeriod(period);
    result.revshare = { orgsSeen: r.orgsSeen, linesUpserted: r.linesUpserted, warnings: r.warnings };
  } catch (e: any) {
    logger.error('[PartnerLedgerAccrual] revshare accrual failed', undefined, { error: { name: e?.name || 'Error', message: e?.message || String(e) } });
    result.errors.push(`revshare: ${e?.message || e}`);
  }

  logger.info(`[PartnerLedgerAccrual] ${period}: wholesale ${result.wholesale.linesUpserted} lines / revshare ${result.revshare.linesUpserted} lines across ${result.wholesale.orgsSeen} orgs`);
  return result;
}

/** ms until the next 1st-of-month 00:10 UTC — always a future delay. */
function nextFirstOfMonthDelay(): number {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 10, 0, 0));
  return next.getTime() - now.getTime();
}

export function startPartnerLedgerAccrualJob(): void {
  scheduleJob({
    name: JOB_NAME,
    description: 'Accrues partner wholesale + rev-share ledger lines for the just-ended month',
    scheduleLabel: '1st of each month at 00:10 UTC',
    envDisableVar: 'DISABLE_PARTNER_LEDGER_ACCRUAL_JOB',
    computeNextDelay: nextFirstOfMonthDelay,
    handler: async () => { await accruePartnerLedgers(); },
  });
}
