import { prisma } from '../prisma';

/**
 * Partner signals for a tenant — the single source of truth for "does an
 * agency have a relationship with this store":
 *  - `managed` — the tenant's organization_id resolves to an org with
 *    metadata.type === 'agency' (the §9.5.4 "Managed by [Agency]" signal)
 *  - `linked`  — managed OR metadata.agencyOrgId link OR any
 *    agency_client_authorizations row (active or revoked — a merchant who
 *    revoked still needs agency surfaces to see/re-revoke)
 *
 * Consumed by GET /api/tenants/:id, the /complete variants, and
 * /api/partner/managed-badge. Gates merchant-facing agency surfaces.
 */
export interface TenantAgencySignals {
  managed: boolean;
  linked: boolean;
  agencyName: string | null;
}

interface AgencySignalInput {
  id: string;
  organization_id?: string | null;
  metadata?: unknown;
  /** Pass the already-joined org row when the caller selected
   *  organizations_list { name, metadata } — avoids a second lookup. */
  organizations_list?: { name: string; metadata?: unknown } | null;
}

export async function resolveTenantAgencySignals(tenant: AgencySignalInput): Promise<TenantAgencySignals> {
  const tMeta = (tenant.metadata ?? null) as Record<string, any> | null;

  let org = tenant.organizations_list ?? null;
  if (tenant.organizations_list === undefined && tenant.organization_id) {
    org = await prisma.organizations_list.findUnique({
      where: { id: tenant.organization_id },
      select: { name: true, metadata: true },
    });
  }

  const orgMeta = (org?.metadata ?? null) as Record<string, any> | null;
  const managed = !!org && orgMeta?.type === 'agency';
  const orgLink = typeof tMeta?.agencyOrgId === 'string' && tMeta.agencyOrgId.length > 0;
  const consent = await prisma.$queryRaw<{ n: number }[]>`
    SELECT COUNT(*)::int AS n FROM agency_client_authorizations
    WHERE tenant_id = ${tenant.id}
  `;

  return {
    managed,
    linked: managed || orgLink || (consent[0]?.n ?? 0) > 0,
    agencyName: managed ? org!.name : null,
  };
}
