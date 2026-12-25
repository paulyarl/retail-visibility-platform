/**
 * Scheduled Google Merchant Center Sync Job
 * Automatically syncs products for all connected tenants every 6 hours
 */

import { prisma } from '../prisma';
import { batchSyncToMerchant as batchSyncProducts } from '../services/MerchantProductSync';
import { evaluateGMCSyncGate } from '../lib/google/capability-gate';
import { logger } from '../logger';
import { scheduleJob, stopJob } from './registry';

const JOB_NAME = 'gmc-scheduled-sync';
const SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000; // 6 hours
let firstRun = true;

/**
 * Get all tenants with active GMC connections
 */
async function getConnectedTenants(): Promise<string[]> {
  try {
    // Find all active merchant links and get their tenant IDs
    const merchantLinks = await prisma.google_merchant_links_list.findMany({
      where: { is_active: true },
      include: {
        google_oauth_accounts_list: {
          select: { tenant_id: true }
        }
      }
    });

    // Extract unique tenant IDs
    const tenantIds = new Set<string>();
    for (const link of merchantLinks) {
      if (link.google_oauth_accounts_list?.tenant_id) {
        tenantIds.add(link.google_oauth_accounts_list.tenant_id);
      }
    }

    return Array.from(tenantIds);
  } catch (error) {
    logger.error('[GMC Scheduled Sync] Error getting connected tenants:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return [];
  }
}

/**
 * Run sync for all connected tenants
 */
async function runScheduledSync(): Promise<void> {
  console.log('[GMC Scheduled Sync] Starting scheduled sync...');
  const startTime = Date.now();

  try {
    const tenantIds = await getConnectedTenants();
    console.log(`[GMC Scheduled Sync] Found ${tenantIds.length} connected tenants`);

    if (tenantIds.length === 0) {
      console.log('[GMC Scheduled Sync] No connected tenants, skipping sync');
      return;
    }

    let totalSynced = 0;
    let totalFailed = 0;
    let tenantsProcessed = 0;
    let tenantErrors = 0;

    for (const tenantId of tenantIds) {
      try {
        tenantsProcessed++;
        // Skip tenants whose tier or surface policy doesn't allow GMC sync —
        // regulated_catalog is a clean skip, not an error.
        const gate = await evaluateGMCSyncGate(tenantId);
        if (!gate.allowed) {
          console.log(`[GMC Scheduled Sync] Skipping tenant ${tenantId}: ${gate.reason}`);
          tenantsProcessed--;
          continue;
        }

        console.log(`[GMC Scheduled Sync] Syncing tenant ${tenantId}...`);
        const result = await batchSyncProducts(tenantId);
        
        totalSynced += result.synced;
        totalFailed += result.failed;
        if (!result.success) {
          tenantErrors++;
          const firstError = result.results.find(r => !r.success)?.error;
          logger.error(`[GMC Scheduled Sync] Tenant ${tenantId} batch failed: ${firstError || 'unknown'}`, undefined);
        }

        console.log(`[GMC Scheduled Sync] Tenant ${tenantId}: ${result.synced} synced, ${result.failed} failed`);
      } catch (error) {
        logger.error(`[GMC Scheduled Sync] Error syncing tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
        totalFailed++;
        tenantErrors++;
      }

      // Small delay between tenants to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 1000));
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(`[GMC Scheduled Sync] Completed in ${duration}s: ${tenantsProcessed} tenants, ${totalSynced} products synced, ${totalFailed} failed`);

    // Every attempted tenant failed — this is an outage/auth break, not a
    // per-item problem. Throw so the run row is marked failed instead of
    // reporting a clean "success" while syncing nothing.
    if (tenantsProcessed > 0 && tenantErrors === tenantsProcessed) {
      throw new Error(`[GMC Scheduled Sync] all ${tenantsProcessed} tenant sync(s) failed (${totalFailed} item failures, 0 synced)`);
    }
  } catch (error) {
    logger.error('[GMC Scheduled Sync] Scheduled sync failed:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    // Rethrow — the JobRegistry only marks the run 'failed' when the handler
    // throws; swallowing here is what made broken syncs look green.
    throw error;
  }
}

/**
 * Start the scheduled sync job
 */
export function startGMCScheduledSync(): void {
  scheduleJob({
    name: JOB_NAME,
    description: 'Google Merchant Center product sync',
    scheduleLabel: `every ${SYNC_INTERVAL_MS / 1000 / 60 / 60} hours`,
    // Short delay on first run to let the server initialize
    computeNextDelay: () => (firstRun ? ((firstRun = false), 30_000) : SYNC_INTERVAL_MS),
    handler: async () => runScheduledSync(),
  });
}

/**
 * Stop the scheduled sync job
 */
export function stopGMCScheduledSync(): void {
  stopJob(JOB_NAME);
}

/**
 * Manually trigger a sync for all connected tenants
 */
export async function triggerManualSync(): Promise<{ tenants: number; synced: number; failed: number }> {
  const startTime = Date.now();
  const tenantIds = await getConnectedTenants();
  
  let totalSynced = 0;
  let totalFailed = 0;

  for (const tenantId of tenantIds) {
    try {
      const gate = await evaluateGMCSyncGate(tenantId);
      if (!gate.allowed) {
        console.log(`[GMC Manual Sync] Skipping tenant ${tenantId}: ${gate.reason}`);
        continue;
      }
      const result = await batchSyncProducts(tenantId);
      totalSynced += result.synced;
      totalFailed += result.failed;
    } catch (error) {
      logger.error(`[GMC Manual Sync] Error syncing tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
      totalFailed++;
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  return {
    tenants: tenantIds.length,
    synced: totalSynced,
    failed: totalFailed
  };
}
