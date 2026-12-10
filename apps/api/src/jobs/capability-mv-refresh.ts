/**
 * Capability MV Refresh Job — event-driven refresh for mv_tenant_effective_capabilities
 *
 * Migration 391 installed triggers on every source table the MV reads
 * (tier_features_list, tenant_feature_purchases, tenant_feature_overrides_list,
 * catalog tables, guarded tenant/org tier columns). Any write sets
 * mv_refresh_flags.dirty; this job sweeps the flag every 60s and runs
 * REFRESH MATERIALIZED VIEW CONCURRENTLY only when data actually changed.
 *
 * Replaces the old 10-minute pg_cron cadence (kept hourly as backstop): each
 * CONCURRENTLY refresh spills ~107MB of temp files on the Nano work_mem,
 * which was the direct cause of the 2026-12-10 Supabase Disk IO Budget
 * depletion warning (~15GB/day, ~96% of lifetime temp_bytes).
 *
 * Wired into server startup in index.ts (following existing job pattern).
 * Can be disabled via DISABLE_CAPABILITY_MV_REFRESH env var.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { scheduleJob, stopJob } from './registry';

const JOB_NAME = 'capability-mv-refresh';
const VIEW_NAME = 'mv_tenant_effective_capabilities';
const FLAG_TABLE = 'public.mv_refresh_flags';
const STARTUP_DELAY_MS = 90 * 1000; // let the pool settle before first sweep
const INTERVAL_MS = 60 * 1000;

let firstRun = true;
let refreshInFlight = false;
let missingTableWarned = false;

async function runCapabilityMvRefresh(): Promise<void> {
  if (refreshInFlight) return;

  try {
    // Migration 391 may lag a deploy; re-check each sweep so the job
    // self-enables once the flag table exists.
    const reg = await prisma.$queryRawUnsafe<Array<{ ok: boolean }>>(
      `SELECT to_regclass('${FLAG_TABLE}') IS NOT NULL AS ok`
    );
    if (!reg[0]?.ok) {
      if (!missingTableWarned) {
        missingTableWarned = true;
        console.warn('[CapabilityMvRefresh] mv_refresh_flags missing (migration 391 not applied) — sweeper idle');
      }
      return;
    }

    const dirty = await prisma.$queryRawUnsafe<Array<{ requested_at: Date }>>(
      `SELECT requested_at FROM ${FLAG_TABLE} WHERE view_name = $1 AND dirty`,
      VIEW_NAME
    );
    if (dirty.length === 0) return;

    refreshInFlight = true;
    const refreshStartedAt = new Date();
    console.log('[CapabilityMvRefresh] mv_refresh_flags dirty — refreshing mv_tenant_effective_capabilities');
    try {
      await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW CONCURRENTLY ${VIEW_NAME}`);
    } catch (concurrentError) {
      console.warn(
        `[CapabilityMvRefresh] CONCURRENTLY failed (${(concurrentError as any)?.message || concurrentError}); falling back to blocking refresh`
      );
      await prisma.$executeRawUnsafe(`REFRESH MATERIALIZED VIEW ${VIEW_NAME}`);
    }

    // Clear only requests that predated the refresh — a write that lands
    // mid-refresh re-flags the row and the next sweep refreshes again.
    await prisma.$executeRawUnsafe(
      `UPDATE ${FLAG_TABLE}
         SET dirty = false, last_refreshed_at = now()
       WHERE view_name = $1 AND requested_at <= $2`,
      VIEW_NAME,
      refreshStartedAt
    );
    console.log('[CapabilityMvRefresh] Refresh complete');
  } catch (error) {
    logger.error('[CapabilityMvRefresh] Failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
  } finally {
    refreshInFlight = false;
  }
}

export async function startCapabilityMvRefresh(): Promise<void> {
  scheduleJob({
    name: JOB_NAME,
    description: 'Refreshes mv_tenant_effective_capabilities when source tables change (trigger dirty-flag sweep)',
    scheduleLabel: 'every 1 minute',
    envDisableVar: 'DISABLE_CAPABILITY_MV_REFRESH',
    computeNextDelay: () => (firstRun ? ((firstRun = false), STARTUP_DELAY_MS) : INTERVAL_MS),
    handler: async () => runCapabilityMvRefresh(),
  });
}

export function stopCapabilityMvRefresh(): void {
  stopJob(JOB_NAME);
}
