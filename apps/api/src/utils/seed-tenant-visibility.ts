/**
 * Seed-tenant visibility — one rule for every tenant list.
 *
 * Seeds are experiments on public data. The backing tenant row only becomes a
 * real platform member once the seed is CLAIMED — claim flips
 * `org_standing_mode` from 'directory_seed' to 'independent'. Unclaimed seeds
 * are temporary by nature, so member-facing surfaces (Locations page,
 * dashboards, rosters, pickers, CRM, admin lists) hide them by default —
 * the fewer surfaces an unclaimed seed touches, the better. Their home is
 * the seeds cockpit and the marketing-ops pipeline.
 *
 * Two tiers:
 *  - DEFAULT (member surfaces): `org_standing_mode <> 'directory_seed'` —
 *    hides every unclaimed seed (draft/published/invited/suppressed);
 *    claimed seeds and ordinary tenants pass.
 *  - `includeUnclaimedSeeds: true` (public store/directory surfaces, where
 *    a published seed IS the listing): the legacy live-seed rule — only
 *    `draft`/`suppressed` seeds are hidden.
 *
 * Claimed seeds flip `org_standing_mode` to 'independent', so a real customer
 * tenant is never hidden even if its seed row is later flipped back.
 *
 * Usage modes:
 *  - `andVisibleLocationTenants(where, opts)` merges the rule into a
 *    `tenants.findMany` / `tenants.count` where clause.
 *  - `isUnclaimedSeedTenant(row)` / `isNonLiveSeedTenant(row)` are post-query
 *    predicates for call sites that can't express the rule in the query
 *    (to-one nested includes).
 */
import type { Prisma } from '@prisma/client';

export const LIVE_SEED_STATUSES = ['published', 'invited', 'claimed'] as const;

const VISIBLE_LOCATION_TENANT_WHERE: Prisma.tenantsWhereInput = {
  OR: [
    { directory_presence_seeds: { is: null } },
    { org_standing_mode: { not: 'directory_seed' } },
    { directory_presence_seeds: { is: { status: { in: [...LIVE_SEED_STATUSES] } } } },
  ],
};

/**
 * Unclaimed-seed exclusion — `org_standing_mode = 'directory_seed'` IS the
 * unclaimed marker: claim flips it to 'independent', so this covers every
 * seed status including draft/suppressed. NULL standing is an ordinary
 * tenant, not a seed.
 */
export const NOT_UNCLAIMED_SEED_TENANT_WHERE: Prisma.tenantsWhereInput = {
  OR: [
    { org_standing_mode: null },
    { org_standing_mode: { not: 'directory_seed' } },
  ],
};

export function andVisibleLocationTenants(
  where?: Prisma.tenantsWhereInput,
  opts?: { includeUnclaimedSeeds?: boolean },
): Prisma.tenantsWhereInput {
  const seedRule = opts?.includeUnclaimedSeeds
    ? VISIBLE_LOCATION_TENANT_WHERE
    : NOT_UNCLAIMED_SEED_TENANT_WHERE;
  return where ? { AND: [where, seedRule] } : seedRule;
}

export function isUnclaimedSeedTenant(tenant: {
  org_standing_mode?: string | null;
}): boolean {
  return tenant?.org_standing_mode === 'directory_seed';
}

export function isNonLiveSeedTenant(tenant: {
  org_standing_mode?: string | null;
  directory_presence_seeds?: { status: string } | null;
}): boolean {
  return (
    tenant?.org_standing_mode === 'directory_seed' &&
    !!tenant?.directory_presence_seeds &&
    !(LIVE_SEED_STATUSES as readonly string[]).includes(tenant.directory_presence_seeds.status)
  );
}
