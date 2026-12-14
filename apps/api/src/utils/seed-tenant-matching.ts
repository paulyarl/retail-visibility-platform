/**
 * Seed-tenant matching — the create-side counterpart to seed-tenant-visibility.
 *
 * Before creating a tenant for a business, check whether a directory seed
 * already covers it: seeding that business as a *new* tenant forks its
 * identity (the seed already owns a listing, provenance, and claim tokens).
 *
 * Match rule (warning-grade, deliberately a bit loose):
 *  - case-insensitive name equality, contains in either direction, or exact
 *    match against the seed's `name_variants`
 *  - when the request carries a city/state, the seed's city/state must match —
 *    same-name chains in different cities are legitimately different locations
 *  - `suppressed` seeds are excluded: an operator deliberately retired them,
 *    so re-creating the business as a real tenant is fine
 *  - `claimed` seeds stay in: the business is already a real tenant, which is
 *    the strongest possible duplicate signal
 */
import { prisma } from '../prisma';

export interface SeedMatch {
  seedId: string;
  tenantId: string;
  name: string;
  city: string;
  state: string;
  status: string;
}

export async function findSeedMatches(input: {
  name: string;
  city?: string | null;
  state?: string | null;
}): Promise<SeedMatch[]> {
  const nameNorm = input.name.trim().toLowerCase();
  if (nameNorm.length < 3) return [];

  const cityNorm = input.city?.trim().toLowerCase() || null;
  const stateNorm = input.state?.trim().toLowerCase() || null;

  const rows = await prisma.$queryRaw<any[]>`
    SELECT
      dps.id AS seed_id,
      dps.tenant_id,
      dps.status,
      dps.city,
      dps.state,
      t.name AS tenant_name
    FROM directory_presence_seeds dps
    JOIN tenants t ON t.id = dps.tenant_id
    WHERE dps.status <> 'suppressed'
      AND (
           lower(t.name) = ${nameNorm}
        OR position(${nameNorm} in lower(t.name)) > 0
        OR position(lower(t.name) in ${nameNorm}) > 0
        OR EXISTS (
          SELECT 1 FROM unnest(dps.name_variants) AS v(n)
          WHERE lower(v.n) = ${nameNorm}
        )
      )
      AND (${cityNorm}::text IS NULL OR lower(dps.city) = ${cityNorm})
      AND (${stateNorm}::text IS NULL OR lower(dps.state) = ${stateNorm})
    ORDER BY t.name ASC
    LIMIT 10
  `;

  return rows.map((r) => ({
    seedId: r.seed_id,
    tenantId: r.tenant_id,
    name: r.tenant_name,
    city: r.city,
    state: r.state,
    status: r.status,
  }));
}
