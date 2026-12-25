/**
 * Policy Audit Sweep — nightly (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §4)
 *
 * Re-derives `policy_flags` for every active, non-operator-overridden
 * inventory item. Catches what write-time derivation misses: lexicon terms
 * added after ingest, items written before the registry existed, category
 * retags. Emits a run summary + per-tenant flagged roll-up; Phase 3 turns
 * the roll-up into the merchant digest (§2.6).
 *
 * `policy_flags_overridden = true` rows are never touched — an operator's
 * call survives every sweep.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { surfacePolicyService } from '../services/SurfacePolicyService';
import { scheduleJob, stopJob } from './registry';
import { sleep } from './pacing';

const JOB_NAME = 'policy-audit-sweep';
const SWEEP_INTERVAL_MS = 24 * 60 * 60 * 1000; // nightly
const STARTUP_DELAY_MS = 15 * 60 * 1000; // 15 minutes
const BATCH = 500;
const BATCH_PACE_MS = 250; // gentle — sweep is not latency-bound
let firstRun = true;
let cycleStartAt = 0;

export interface PolicyAuditSweepResult {
  scanned: number;
  flagged: number;
  changed: number;
  skippedOverridden: number;
  tenantsWithFlags: number;
  errors: string[];
}

export async function runPolicyAuditSweep(): Promise<PolicyAuditSweepResult> {
  const result: PolicyAuditSweepResult = {
    scanned: 0,
    flagged: 0,
    changed: 0,
    skippedOverridden: 0,
    tenantsWithFlags: 0,
    errors: [],
  };

  const flaggedByTenant = new Map<string, number>();
  let cursor: string | null = null;

  for (;;) {
    const cursorClause: Prisma.Sql = cursor ? Prisma.sql`AND i.id > ${cursor}` : Prisma.empty;
    const items = await prisma.$queryRaw<
      { id: string; tenant_id: string; name: string | null; title: string | null; directory_category_id: string | null; category_path: string[] | null; policy_flags: any; policy_flags_overridden: boolean }[]
    >`
      SELECT i.id, i.tenant_id, i.name, i.title, i.directory_category_id,
             i.category_path, i.policy_flags, i.policy_flags_overridden
      FROM inventory_items i
      WHERE i.item_status = 'active' ${cursorClause}
      ORDER BY i.id
      LIMIT ${BATCH}
    `;
    if (!items.length) break;
    cursor = items[items.length - 1].id;

    for (const item of items) {
      if (item.policy_flags_overridden) {
        result.skippedOverridden++;
        continue;
      }
      try {
        const derived = await surfacePolicyService.deriveItemFlags(item);
        result.scanned++;
        const oldFlags = JSON.stringify(item.policy_flags ?? []);
        const newFlags = JSON.stringify(derived.policyFlags);
        if (oldFlags !== newFlags) {
          result.changed++;
          await prisma.$executeRaw`
            UPDATE inventory_items
            SET policy_flags = ${JSON.stringify(derived.policyFlags)}::jsonb,
                policy_flag_evidence = ${JSON.stringify(derived.evidence)}::jsonb,
                policy_flags_evaluated_at = now()
            WHERE id = ${item.id}
          `;
        }
        if (derived.policyFlags.length > 0) {
          result.flagged++;
          flaggedByTenant.set(item.tenant_id, (flaggedByTenant.get(item.tenant_id) ?? 0) + 1);
        }
      } catch (e: any) {
        result.errors.push(`${item.id}: ${e?.message || e}`);
      }
    }
    await sleep(BATCH_PACE_MS);
  }

  result.tenantsWithFlags = flaggedByTenant.size;

  // Tenant roll-up — the §2.6 escalation signal (digest lands in Phase 3;
  // for now the run summary is the audit trail).
  for (const [tenantId, count] of [...flaggedByTenant.entries()].sort((a, b) => b[1] - a[1])) {
    logger.info(`[PolicyAuditSweep] tenant ${tenantId}: ${count} flagged items`, undefined, { tenantId, flagged: count });
  }
  logger.info(
    `[PolicyAuditSweep] done — ${result.scanned} scanned, ${result.flagged} flagged` +
      ` (${result.changed} changed), ${result.tenantsWithFlags} tenants` +
      (result.skippedOverridden ? `, ${result.skippedOverridden} overridden skipped` : ''),
    undefined,
    { ...result },
  );
  return result;
}

export async function startPolicyAuditSweep(): Promise<void> {
  scheduleJob({
    name: JOB_NAME,
    description: 'Nightly re-derivation of inventory_items.policy_flags from the surface-policy registry',
    scheduleLabel: 'every 24 hours',
    envDisableVar: 'DISABLE_POLICY_AUDIT_SWEEP',
    computeNextDelay: () => {
      if (firstRun) { firstRun = false; return STARTUP_DELAY_MS; }
      if (!cycleStartAt) return SWEEP_INTERVAL_MS;
      return Math.max(60_000, SWEEP_INTERVAL_MS - (Date.now() - cycleStartAt));
    },
    maxRunMs: SWEEP_INTERVAL_MS,
    handler: async () => {
      cycleStartAt = Date.now();
      return runPolicyAuditSweep();
    },
  });
}

export function stopPolicyAuditSweep(): void {
  stopJob(JOB_NAME);
}
