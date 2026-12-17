/**
 * GTM Daily Snapshot Job
 *
 * Runs daily at 02:00 UTC and stores the GTM prospect funnel snapshot
 * (mkt_gtm_daily_snapshots, migration 425) for the trend charts on the GTM
 * Prospect Dashboard (docs/LocalBiz/GTM_PROSPECT_DASHBOARD_SPEC.md §6).
 *
 * Wired into server startup in index.ts (following the marketing-ops
 * auto-advance pattern). Disable via DISABLE_GTM_SNAPSHOT.
 */

import { logger } from '../logger';
import GtmDashboardService from '../services/marketing/GtmDashboardService';
import { scheduleJob, stopJob } from './registry';

const JOB_NAME = 'gtm-daily-snapshot';
const STARTUP_DELAY_MS = 60 * 1000; // 1 minute after boot

let firstRun = true;

/** ms until the next 02:00 UTC. */
export function msUntilNextUtc2am(now: Date = new Date()): number {
  const next = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    2, 0, 0, 0,
  ));
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return Math.max(1000, next.getTime() - now.getTime());
}

async function runGtmDailySnapshot(): Promise<void> {
  logger.info('[GtmDailySnapshot] Starting daily GTM snapshot...');
  try {
    const result = await GtmDashboardService.snapshotDaily();
    logger.info(
      `[GtmDailySnapshot] Completed: ${result.snapshot_date} (${result.total_prospects} prospects)`,
    );
  } catch (error) {
    logger.error('[GtmDailySnapshot] Failed:', undefined, {
      error: {
        name: (error as Error)?.name || 'Error',
        message: (error as Error)?.message || String(error),
        stack: (error as Error)?.stack,
      },
    });
  }
}

export async function startGtmDailySnapshot(): Promise<void> {
  scheduleJob({
    name: JOB_NAME,
    description: 'Stores daily GTM prospect funnel snapshot',
    scheduleLabel: 'daily at 02:00 UTC',
    envDisableVar: 'DISABLE_GTM_SNAPSHOT',
    computeNextDelay: () => {
      if (firstRun) {
        firstRun = false;
        return STARTUP_DELAY_MS;
      }
      return msUntilNextUtc2am();
    },
    handler: async () => runGtmDailySnapshot(),
  });
}

export function stopGtmDailySnapshot(): void {
  stopJob(JOB_NAME);
}
