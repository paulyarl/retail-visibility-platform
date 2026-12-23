/**
 * Badge Rule Auto-Assign Job
 *
 * Scheduled job that runs every 4 hours to:
 * 1. Read auto_assign_rule and auto_remove_rule from featured_type_registry
 * 2. Evaluate rules against product data (inventory_items)
 * 3. Auto-assign badges with assignment_source = 'auto'
 * 4. Auto-remove badges where conditions no longer match
 * 5. Log conflicts (badges that can't be assigned due to conflict_with rules)
 *
 * Only processes tenant-controlled badges with rules (sale, new_arrival, clearance).
 * Platform-controlled badges (trending, bestseller, etc.) are handled by the
 * platform-badge-sync job.
 */

import { prisma } from '../prisma';
import { andVisibleLocationTenants } from '../utils/seed-tenant-visibility';
import { evaluateBadgeRulesForTenant } from '../services/BadgeRuleEngine';
import { FeaturedProductsService } from '../services/FeaturedProductsService';
import { logger } from '../logger';
import { scheduleJob, stopJob } from './registry';
import { dripPaceMs, sleep } from './pacing';

const JOB_NAME = 'badge-rule-sync';
const SYNC_INTERVAL_MS = 4 * 60 * 60 * 1000; // 4 hours
const STARTUP_DELAY_MS = 3 * 60 * 1000; // 3 minutes (before platform badge sync at 5 min)
let firstRun = true;
let cycleStartAt = 0;

export interface BadgeRuleSyncResult {
  tenantsProcessed: number;
  assigned: number;
  removed: number;
  conflicts: number;
  errors: string[];
}

/**
 * Get all active tenant IDs.
 */
async function getAllTenantIds(): Promise<string[]> {
  try {
    const tenants = await prisma.tenants.findMany({
      where: andVisibleLocationTenants({ subscription_status: { not: 'cancelled' }, is_demo: { not: true } }),
      select: { id: true },
    });
    return tenants.map(t => t.id);
  } catch (error) {
    logger.error('[BadgeRuleSync] Error fetching tenants:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    return [];
  }
}

/**
 * Run badge rule evaluation and auto-assign/remove for all tenants.
 */
async function runScheduledSync(): Promise<BadgeRuleSyncResult> {
  const result: BadgeRuleSyncResult = {
    tenantsProcessed: 0,
    assigned: 0,
    removed: 0,
    conflicts: 0,
    errors: [],
  };

  console.log('[BadgeRuleSync] Starting scheduled badge rule sync...');
  const startTime = Date.now();
  cycleStartAt = startTime;

  try {
    const tenantIds = await getAllTenantIds();
    console.log(`[BadgeRuleSync] Found ${tenantIds.length} active tenants`);

    if (tenantIds.length === 0) {
      console.log('[BadgeRuleSync] No tenants, skipping');
      return result;
    }

    // Drip: spread the sweep across most of the interval instead of bursting —
    // smooths DB reads (Supabase pooler egress) into a low-rate stream.
    const paceMs = dripPaceMs(tenantIds.length, SYNC_INTERVAL_MS);

    for (const tenantId of tenantIds) {
      try {
        const evaluation = await evaluateBadgeRulesForTenant(tenantId);

        // Process auto-assigns
        for (const assign of evaluation.toAssign) {
          try {
            await FeaturedProductsService.addFeaturedType(
              assign.inventoryItemId,
              tenantId,
              assign.badgeKey as any,
              {
                featured_priority: 50,
                auto_unfeature: false,
                assignment_source: 'auto',
              }
            );
            result.assigned++;
          } catch (error: any) {
            logger.error(`[BadgeRuleSync] Error assigning ${assign.badgeKey} to ${assign.inventoryItemId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
            result.errors.push(`Assign ${tenantId}/${assign.badgeKey}: ${error.message}`);
          }
        }

        // Process auto-removes
        for (const remove of evaluation.toRemove) {
          try {
            await prisma.featured_products.updateMany({
              where: {
                inventory_item_id: remove.inventoryItemId,
                featured_type: remove.badgeKey,
                assignment_source: 'auto',
                is_active: true,
              },
              data: {
                is_active: false,
                rule_evaluated_at: new Date(),
              },
            });
            result.removed++;
          } catch (error: any) {
            logger.error(`[BadgeRuleSync] Error removing ${remove.badgeKey} from ${remove.inventoryItemId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
            result.errors.push(`Remove ${tenantId}/${remove.badgeKey}: ${error.message}`);
          }
        }

        // Log conflicts
        if (evaluation.conflicts.length > 0) {
          result.conflicts += evaluation.conflicts.length;
          console.log(`[BadgeRuleSync] Tenant ${tenantId}: ${evaluation.conflicts.length} conflicts (skipped)`);
        }

        result.tenantsProcessed++;
      } catch (error: any) {
        logger.error(`[BadgeRuleSync] Error processing tenant ${tenantId}:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
        result.errors.push(`Tenant ${tenantId}: ${error.message}`);
      }

      // Drip-paced delay between tenants (see dripPaceMs)
      await sleep(paceMs);
    }

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    console.log(
      `[BadgeRuleSync] Completed in ${duration}s: ${result.tenantsProcessed} tenants, ` +
      `${result.assigned} assigned, ${result.removed} removed, ${result.conflicts} conflicts, ${result.errors.length} errors`
    );
  } catch (error) {
    logger.error('[BadgeRuleSync] Fatal error:', undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    result.errors.push(`Fatal: ${error instanceof Error ? error.message : String(error)}`);
  }

  return result;
}

/**
 * Start the scheduled badge rule sync job.
 */
export async function startBadgeRuleSync(): Promise<void> {
  scheduleJob({
    name: JOB_NAME,
    description: 'Evaluates sale/new_arrival/clearance badge rules',
    scheduleLabel: 'every 4 hours',
    envDisableVar: 'DISABLE_BADGE_RULE_SYNC',
    // Cadence measured from cycle start so a drip-paced sweep doesn't dilate
    // the schedule (run ~70% of interval, then idle until the next tick).
    computeNextDelay: () => {
      if (firstRun) { firstRun = false; return STARTUP_DELAY_MS; }
      if (!cycleStartAt) return SYNC_INTERVAL_MS;
      return Math.max(60_000, SYNC_INTERVAL_MS - (Date.now() - cycleStartAt));
    },
    maxRunMs: SYNC_INTERVAL_MS,
    handler: async () => runScheduledSync(),
  });
}

/**
 * Stop the scheduled badge rule sync job.
 */
export function stopBadgeRuleSync(): void {
  stopJob(JOB_NAME);
}

/**
 * Manually trigger badge rule sync for a single tenant.
 */
export async function triggerManualBadgeRuleSync(tenantId: string): Promise<{
  assigned: number;
  removed: number;
  conflicts: number;
}> {
  const evaluation = await evaluateBadgeRulesForTenant(tenantId);

  let assigned = 0;
  let removed = 0;

  for (const assign of evaluation.toAssign) {
    try {
      await FeaturedProductsService.addFeaturedType(
        assign.inventoryItemId,
        tenantId,
        assign.badgeKey as any,
        {
          featured_priority: 50,
          auto_unfeature: false,
          assignment_source: 'auto',
        }
      );
      assigned++;
    } catch (error) {
      logger.error(`[BadgeRuleSync] Manual assign error:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    }
  }

  for (const remove of evaluation.toRemove) {
    try {
      await prisma.featured_products.updateMany({
        where: {
          inventory_item_id: remove.inventoryItemId,
          featured_type: remove.badgeKey,
          assignment_source: 'auto',
          is_active: true,
        },
        data: {
          is_active: false,
          rule_evaluated_at: new Date(),
        },
      });
      removed++;
    } catch (error) {
      logger.error(`[BadgeRuleSync] Manual remove error:`, undefined, { error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error), stack: (error as any)?.stack } });
    }
  }

  return { assigned, removed, conflicts: evaluation.conflicts.length };
}
