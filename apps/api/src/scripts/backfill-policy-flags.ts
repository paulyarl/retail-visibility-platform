/**
 * Backfill policy_flags on inventory_items (REGULATED_SURFACE_POLICY_GATING_SPEC §5).
 *
 * Derives category-based flags for every active item and writes
 * policy_flags + policy_flag_evidence + policy_flags_evaluated_at.
 * Read-only signal — nothing gates until policies flip to 'enforce'.
 * Operator-overridden items are never touched.
 *
 * Usage (from apps/api):
 *   doppler run --config <env> -- npx tsx src/scripts/backfill-policy-flags.ts
 *   ... --tenant <tenantId>   limit to one tenant (e.g. the Kloudz test)
 *   ... --dry-run             report counts without writing
 */

import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { surfacePolicyService } from '../services/SurfacePolicyService';

const args = process.argv.slice(2);
const tenantFilter = args.includes('--tenant') ? args[args.indexOf('--tenant') + 1] : null;
const dryRun = args.includes('--dry-run');
const BATCH = 500;

async function main() {
  let scanned = 0;
  let flagged = 0;
  let skippedOverridden = 0;
  const flaggedTenants = new Set<string>();
  let cursor: string | null = null;

  for (;;) {
    const tenantClause: Prisma.Sql = tenantFilter ? Prisma.sql`AND tenant_id = ${tenantFilter}` : Prisma.empty;
    const cursorClause: Prisma.Sql = cursor ? Prisma.sql`AND id > ${cursor}` : Prisma.empty;
    const items = await prisma.$queryRaw<
      { id: string; tenant_id: string; name: string | null; title: string | null; directory_category_id: string | null; category_path: string[] | null; policy_flags_overridden: boolean }[]
    >`
      SELECT id, tenant_id, name, title, directory_category_id, category_path, policy_flags_overridden
      FROM inventory_items
      WHERE item_status = 'active'
        ${tenantClause}
        ${cursorClause}
      ORDER BY id
      LIMIT ${BATCH}
    `;
    if (!items.length) break;
    cursor = items[items.length - 1].id;

    for (const item of items) {
      if (item.policy_flags_overridden) {
        skippedOverridden++;
        continue;
      }
      const derived = await surfacePolicyService.deriveItemFlags(item);
      scanned++;
      if (!dryRun) {
        await prisma.$executeRaw`
          UPDATE inventory_items
          SET policy_flags = ${JSON.stringify(derived.policyFlags)}::jsonb,
              policy_flag_evidence = ${JSON.stringify(derived.evidence)}::jsonb,
              policy_flags_evaluated_at = now()
          WHERE id = ${item.id} AND policy_flags_overridden = false
        `;
      }
      if (derived.policyFlags.length) {
        flagged++;
        flaggedTenants.add(item.tenant_id);
      }
    }
    console.log(`[backfill-policy-flags] …${scanned} scanned (${flagged} flagged)`);
  }

  console.log(
    `[backfill-policy-flags] done — ${scanned} scanned, ${flagged} flagged` +
      ` across ${flaggedTenants.size} tenants` +
      (skippedOverridden ? `, ${skippedOverridden} overridden skipped` : '') +
      (dryRun ? ' (DRY RUN — nothing written)' : ''),
  );

  // Tenant-level backfill (§2.2): derive surface_policy for tenants with a
  // published listing or GBP category
  const tenants = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM tenants
    WHERE id IN (
      SELECT DISTINCT tenant_id FROM directory_listings_list WHERE is_published = true
      UNION
      SELECT id FROM tenants WHERE gbp_primary_category_name IS NOT NULL
    )
  `;
  let regulatedCount = 0;
  for (const t of tenants) {
    const r = await surfacePolicyService.deriveTenantSurfacePolicy(t.id);
    if (r.regulated) regulatedCount++;
  }
  console.log(`[backfill-policy-flags] tenants: ${tenants.length} derived, ${regulatedCount} regulated`);
}

main()
  .catch((e) => {
    console.error('[backfill-policy-flags] failed:', e?.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
