/**
 * Seed the surface-policy registry (REGULATED_SURFACE_POLICY_GATING_SPEC §1.1).
 *
 * Insert-only upsert: DB rows are authoritative once written — operator
 * edits to enforcement/channels/terms are never overwritten by re-runs.
 *
 * Usage (from apps/api):
 *   doppler run --config <env> -- npx tsx src/scripts/seed-surface-policies.ts
 */

import { customAlphabet } from 'nanoid';
import { prisma } from '../prisma';
import {
  SURFACE_POLICY_SEED,
  SURFACE_POLICY_TERM_SEED,
} from '../lib/surface-policy/seed';

const sptId = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 12);

async function main() {
  let policiesInserted = 0;
  let policiesSkipped = 0;
  for (const p of SURFACE_POLICY_SEED) {
    const r = await prisma.$executeRaw`
      INSERT INTO surface_policies
        (id, channels, display_name, google_status, description, enforcement)
      VALUES (
        ${p.id}, ${p.channels}::text[], ${p.displayName},
        ${p.googleStatus}, ${p.description ?? null}, ${p.enforcement}
      )
      ON CONFLICT (id) DO NOTHING
    `;
    if (r > 0) policiesInserted++;
    else policiesSkipped++;
  }

  let termsInserted = 0;
  let termsSkipped = 0;
  for (const t of SURFACE_POLICY_TERM_SEED) {
    const r = await prisma.$executeRaw`
      INSERT INTO surface_policy_terms (id, policy_id, term, kind)
      VALUES (${`spt-${sptId()}`}, ${t.policyId}, ${t.term}, ${t.kind})
      ON CONFLICT (policy_id, term, kind) DO NOTHING
    `;
    if (r > 0) termsInserted++;
    else termsSkipped++;
  }

  console.log(
    `[seed-surface-policies] policies: ${policiesInserted} inserted, ` +
      `${policiesSkipped} existing; terms: ${termsInserted} inserted, ` +
      `${termsSkipped} existing`,
  );
}

main()
  .catch((e) => {
    console.error('[seed-surface-policies] failed:', e?.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
