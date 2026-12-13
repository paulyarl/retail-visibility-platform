/**
 * PartnerContextService — `resolve(orgId)` produces the context bag the
 * partner agents inject (AGENCY_ENGAGEMENT_SPEC §AI-3.1 "Context Injection",
 * §9.5.3 item 4).
 *
 * Only facts that exist today are populated — certification progress, the
 * assigned partner manager, and asset links are Phase-2 objects and resolve
 * to null rather than invented values. The bag is a flat Record so a prompt
 * template can `{{variable}}`-substitute it directly.
 */

import { prisma } from '../../prisma';

export interface PartnerContext {
  // Identity
  agency_org_id: string | null;
  agency_name: string | null;
  agency_tier: string | null;          // certified | growth | strategic
  billing_mode: string | null;         // agency_billed | platform_billed
  whitelabel: boolean;

  // Roster
  hero_tenant_id: string | null;
  client_count: number;
  sample_client: string | null;        // first linked client name (excluding hero)
  consenting_client_count: number;     // tenants with a live authorization
  pending_invite_count: number;

  // Program state (Phase-2 objects — null until they exist)
  pm_name: string | null;
  certification_progress: null;
  vertical: string | null;

  [key: string]: string | number | boolean | null;
}

function orgMetadata(meta: unknown): Record<string, any> {
  return meta && typeof meta === 'object' ? (meta as Record<string, any>) : {};
}

let instance: PartnerContextService | null = null;
export function getPartnerContextService(): PartnerContextService {
  if (!instance) instance = new PartnerContextService();
  return instance;
}
/** Test hook. */
export function resetPartnerContextService(): void {
  instance = null;
}

export class PartnerContextService {
  /** Resolve the agent context bag for an agency org. Empty bag on miss —
   *  the caller decides whether an unresolved org is an error. */
  async resolve(organizationId: string): Promise<PartnerContext> {
    const org = await prisma.organizations_list.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, metadata: true },
    });
    if (!org) {
      return {
        agency_org_id: null, agency_name: null, agency_tier: null, billing_mode: null,
        whitelabel: false, hero_tenant_id: null, client_count: 0, sample_client: null,
        consenting_client_count: 0, pending_invite_count: 0, pm_name: null,
        certification_progress: null, vertical: null,
      };
    }

    const meta = orgMetadata(org.metadata);
    const tenants = await prisma.tenants.findMany({
      where: { organization_id: organizationId },
      select: { id: true, name: true, metadata: true },
      orderBy: { created_at: 'asc' },
    });

    const heroTenantId = tenants.find((t) => orgMetadata(t.metadata).isHeroLocation === true)?.id ?? null;
    const clients = tenants.filter((t) => t.id !== heroTenantId);

    const consented = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(DISTINCT tenant_id)::int AS n FROM agency_client_authorizations
      WHERE organization_id = ${organizationId} AND revoked_at IS NULL
    `;
    const pending = await prisma.$queryRaw<{ n: number }[]>`
      SELECT COUNT(*)::int AS n FROM agency_client_invitations
      WHERE organization_id = ${organizationId} AND status = 'pending' AND expires_at > now()
    `;

    return {
      agency_org_id: org.id,
      agency_name: org.name ?? null,
      agency_tier: meta.agencyTier ?? null,
      billing_mode: meta.billingMode ?? null,
      whitelabel: meta.whitelabel === true,
      hero_tenant_id: heroTenantId,
      client_count: clients.length,
      sample_client: clients[0]?.name ?? null,
      consenting_client_count: consented[0]?.n ?? 0,
      pending_invite_count: pending[0]?.n ?? 0,
      pm_name: meta.partnerManagerName ?? null,
      certification_progress: null,
      vertical: Array.isArray(meta.verticals) && meta.verticals.length ? String(meta.verticals[0]) : null,
    };
  }
}
