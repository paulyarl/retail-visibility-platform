import { prisma } from '../prisma';

/**
 * Partner signals for a tenant — the single source of truth for "does an
 * agency have a relationship with this store":
 *  - `managed` — the tenant's organization_id resolves to an org with
 *    partner_type === 'agency' (the §9.5.4 "Managed by [Agency]" signal;
 *    column-first per migration 419, metadata.type as fallback mirror)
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
   *  organizations_list { name, partner_type, metadata } — avoids a
   *  second lookup. */
  organizations_list?: { name: string; partner_type?: string | null; metadata?: unknown } | null;
}

export async function resolveTenantAgencySignals(tenant: AgencySignalInput): Promise<TenantAgencySignals> {
  const tMeta = (tenant.metadata ?? null) as Record<string, any> | null;

  let org = tenant.organizations_list ?? null;
  const orgId = tenant.organization_id;
  // Re-fetch when the joined row didn't select partner_type/metadata —
  // a bare { id, name } join can't answer the managed question.
  if (orgId && (org === null || (org.partner_type === undefined && org.metadata === undefined))) {
    org = await prisma.organizations_list.findUnique({
      where: { id: orgId },
      select: { name: true, partner_type: true, metadata: true },
    });
  }

  const orgMeta = (org?.metadata ?? null) as Record<string, any> | null;
  const partnerType: string | null = org?.partner_type ?? orgMeta?.type ?? null;
  const managed = !!org && partnerType === 'agency';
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
