/**
 * Apply policy_tags from the platform-categories seed to the live
 * platform_categories table (REGULATED_SURFACE_POLICY_GATING_SPEC §1.2).
 *
 * Reads the seed JSON — the tags live there, this script is just the
 * applicator. Idempotent: re-running rewrites the same tag sets.
 *
 * Usage (from apps/api):
 *   doppler run --config <env> -- npx tsx src/scripts/seed-platform-category-policy-tags.ts
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { prisma } from '../prisma';

async function main() {
  const seedPath = join(__dirname, '../data/platform-categories-seed.json');
  const seed = JSON.parse(readFileSync(seedPath, 'utf-8'));
  const tagged = (seed.categories ?? []).filter(
    (c: any) => Array.isArray(c.policy_tags) && c.policy_tags.length > 0,
  );

  console.log(`[policy-tags] ${tagged.length} tagged categories in seed`);

  let updated = 0;
  let missing: string[] = [];
  for (const c of tagged) {
    const r = await prisma.$executeRaw`
      UPDATE platform_categories
      SET policy_tags = ${c.policy_tags}::text[], updated_at = now()
      WHERE google_category_id = ${c.google_category_id}
         OR gcid = ${c.id}
    `;
    if (r > 0) updated += r;
    else missing.push(c.id);
  }

  console.log(
    `[policy-tags] ${updated} rows updated` +
      (missing.length ? `; missing in db: ${missing.join(', ')}` : ''),
  );
}

main()
  .catch((e) => {
    console.error('[policy-tags] failed:', e?.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
