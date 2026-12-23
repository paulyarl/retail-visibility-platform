/**
 * Seed-tenant visibility — one rule for every tenant list.
 *
 * Seeds are experiments on public data: the backing tenant row only becomes a
 * real location once the seed is live (`published`, `invited`, `claimed`).
 * `draft` and `suppressed` seeds must not surface — or count — as tenants on
 * any list surface (Locations page, dashboards, pickers, rosters, public
 * store directories).
 *
 * Claimed seeds flip `org_standing_mode` to 'independent', so a real customer
 * tenant is never hidden even if its seed row is later flipped back.
 *
 * Two usage modes:
 *  - `andVisibleLocationTenants(where)` merges the rule into a `tenants.findMany`
 *    / `tenants.count` where clause.
 *  - `isNonLiveSeedTenant(row)` is the post-query predicate for call sites that
 *    can't express the rule in the query (to-one nested includes). The row must
 *    carry `org_standing_mode` and `directory_presence_seeds.status`.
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

export function andVisibleLocationTenants(
  where?: Prisma.tenantsWhereInput,
): Prisma.tenantsWhereInput {
  return where ? { AND: [where, VISIBLE_LOCATION_TENANT_WHERE] } : VISIBLE_LOCATION_TENANT_WHERE;
}

/**
 * Unclaimed-seed exclusion — a stricter rule for member surfaces (the
 * Locations page) where even live (published/invited) seeds are noise:
 * seeds are temporary, and claim is the conversion into a platform
 * member. `org_standing_mode = 'directory_seed'` IS the unclaimed marker
 * — claim flips it to 'independent', so this covers every seed status
 * including draft/suppressed. NULL standing is an ordinary tenant.
 * Compose with andVisibleLocationTenants — opt back in via a request
 * flag rather than weakening this rule.
 */
export const NOT_UNCLAIMED_SEED_TENANT_WHERE: Prisma.tenantsWhereInput = {
  OR: [
    { org_standing_mode: null },
    { org_standing_mode: { not: 'directory_seed' } },
  ],
};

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
