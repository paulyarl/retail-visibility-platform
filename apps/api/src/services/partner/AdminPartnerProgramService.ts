/**
 * AdminPartnerProgramService — AGENCY_ENGAGEMENT_SPEC §9 operator cockpit.
 *
 * Cross-org reads/triage behind `/api/admin/partner-program/*`. The org-scoped
 * ops stay on their own services (consent, billing, review, certification);
 * this service only answers "show me every agency" and owns the two queues
 * that had no other admin surface (co-marketing intake, LMS enrollments) plus
 * the machine-surface oversight aggregate.
 */

import { prisma } from '../../prisma';

export const COMARKETING_ADMIN_STATUSES = new Set(['in_review', 'approved', 'declined', 'completed']);

export class AdminPartnerProgramService {
  /** Every agency org with membership, client-linkage, and consent counts. */
  async listAgencies() {
    return prisma.$queryRaw<any[]>`
      SELECT
        o.id,
        o.name,
        o.metadata->>'agencyTier'  AS agency_tier,
        o.subscription_tier,
        o.subscription_status,
        o.created_at,
        (SELECT count(*)::int FROM tenants t WHERE t.organization_id = o.id) AS member_tenants,
        (SELECT count(*)::int FROM tenants t
           WHERE t.metadata->>'agencyOrgId' = o.id
             AND (t.metadata->>'managedByAgency')::boolean IS TRUE)          AS linked_clients,
        (SELECT count(*)::int FROM agency_client_authorizations a
           WHERE a.organization_id = o.id AND a.revoked_at IS NULL)          AS consented_tenants,
        (SELECT count(*)::int FROM agency_client_invitations i
           WHERE i.organization_id = o.id AND i.status = 'pending')          AS pending_invites
      FROM organizations_list o
      WHERE COALESCE(o.partner_type, o.metadata->>'type') = 'agency'
      ORDER BY o.created_at DESC
    `;
  }

  /**
   * Every partner org — the external-platform-relation roster. An org becomes
   * a partner by carrying a partner kind in metadata.type ('agency' today;
   * future kinds slot in untouched). Agency is one form of partner — the
   * agencies roster is this list filtered to that kind.
   */
  async listPartners(partnerType?: string) {
    return partnerType
      ? prisma.$queryRaw<any[]>`
          SELECT
            o.id,
            o.name,
            COALESCE(o.partner_type, o.metadata->>'type') AS partner_type,
            o.metadata->>'agencyTier'  AS agency_tier,
            o.subscription_tier,
            o.subscription_status,
            o.created_at,
            o.owner_id,
            u.email AS owner_email,
            COALESCE((o.metadata->>'ownerPending')::boolean, false) AS owner_pending,
            (SELECT count(*)::int FROM tenants t WHERE t.organization_id = o.id) AS member_tenants,
            (SELECT count(*)::int FROM tenants t
               WHERE t.metadata->>'agencyOrgId' = o.id
                 AND (t.metadata->>'managedByAgency')::boolean IS TRUE)          AS linked_clients,
            (SELECT count(*)::int FROM agency_client_authorizations a
               WHERE a.organization_id = o.id AND a.revoked_at IS NULL)          AS consented_tenants,
            (SELECT count(*)::int FROM agency_client_invitations i
               WHERE i.organization_id = o.id AND i.status = 'pending')          AS pending_invites
          FROM organizations_list o
          LEFT JOIN users u ON u.id = o.owner_id
          WHERE COALESCE(o.partner_type, o.metadata->>'type') = ${partnerType}
          ORDER BY o.created_at DESC
        `
      : prisma.$queryRaw<any[]>`
          SELECT
            o.id,
            o.name,
            COALESCE(o.partner_type, o.metadata->>'type') AS partner_type,
            o.metadata->>'agencyTier'  AS agency_tier,
            o.subscription_tier,
            o.subscription_status,
            o.created_at,
            o.owner_id,
            u.email AS owner_email,
            COALESCE((o.metadata->>'ownerPending')::boolean, false) AS owner_pending,
            (SELECT count(*)::int FROM tenants t WHERE t.organization_id = o.id) AS member_tenants,
            (SELECT count(*)::int FROM tenants t
               WHERE t.metadata->>'agencyOrgId' = o.id
                 AND (t.metadata->>'managedByAgency')::boolean IS TRUE)          AS linked_clients,
            (SELECT count(*)::int FROM agency_client_authorizations a
               WHERE a.organization_id = o.id AND a.revoked_at IS NULL)          AS consented_tenants,
            (SELECT count(*)::int FROM agency_client_invitations i
               WHERE i.organization_id = o.id AND i.status = 'pending')          AS pending_invites
          FROM organizations_list o
          LEFT JOIN users u ON u.id = o.owner_id
          WHERE COALESCE(o.partner_type, o.metadata->>'type') IS NOT NULL
          ORDER BY o.created_at DESC
        `;
  }

  /**
   * A partner's client view — member tenants (organization_id) + agency-linked
   * tenants (metadata.agencyOrgId), each annotated with consent and pending-
   * invite state. Powers the roster drawer's client-management section.
   */
  async getPartnerClients(orgId: string) {
    const [tenants, authorizations, invitations] = await Promise.all([
      prisma.$queryRaw<any[]>`
        SELECT t.id, t.name, t.location_status,
               (t.organization_id = ${orgId}) AS is_member,
               ((t.metadata->>'agencyOrgId' = ${orgId})
                 AND (t.metadata->>'managedByAgency')::boolean IS TRUE) AS is_linked
        FROM tenants t
        WHERE t.organization_id = ${orgId}
           OR t.metadata->>'agencyOrgId' = ${orgId}
        ORDER BY t.name
      `,
      prisma.$queryRaw<any[]>`
        SELECT tenant_id, scope, consented_at, revoked_at
        FROM agency_client_authorizations
        WHERE organization_id = ${orgId}
        ORDER BY revoked_at IS NULL DESC, consented_at DESC
      `,
      prisma.$queryRaw<any[]>`
        SELECT id, tenant_id, merchant_email, scope, package_key, status, invited_at, expires_at
        FROM agency_client_invitations
        WHERE organization_id = ${orgId} AND status = 'pending'
        ORDER BY invited_at DESC
      `,
    ]);

    const authByTenant = new Map<string, { scope: string[]; consented_at: string; revoked_at: string | null }>();
    for (const a of authorizations) {
      if (!authByTenant.has(a.tenant_id)) authByTenant.set(a.tenant_id, a);
    }
    const inviteByTenant = new Map<string, any>();
    for (const i of invitations) {
      if (!inviteByTenant.has(i.tenant_id)) inviteByTenant.set(i.tenant_id, i);
    }

    return {
      clients: tenants.map((t) => {
        const auth = authByTenant.get(t.id);
        const invite = inviteByTenant.get(t.id);
        return {
          tenant_id: t.id,
          tenant_name: t.name,
          location_status: t.location_status,
          link: t.is_member ? 'member' : t.is_linked ? 'agency_link' : 'none',
          consent: auth ? (auth.revoked_at ? 'revoked' : 'active') : 'none',
          scopes: auth?.scope ?? [],
          consented_at: auth?.consented_at ?? null,
          invite: invite
            ? { id: invite.id, merchant_email: invite.merchant_email, scope: invite.scope, invited_at: invite.invited_at, expires_at: invite.expires_at }
            : null,
        };
      }),
      invitations: invitations.map((i) => ({
        id: i.id,
        tenant_id: i.tenant_id,
        merchant_email: i.merchant_email,
        scope: i.scope,
        package_key: i.package_key,
        invited_at: i.invited_at,
        expires_at: i.expires_at,
      })),
    };
  }

  async listCoMarketing(status?: string | null) {
    return status
      ? prisma.$queryRaw<any[]>`
          SELECT r.id, r.organization_id, o.name AS org_name, r.type, r.title,
                 r.description, r.quarter, r.status, r.created_by, r.created_at, r.updated_at
          FROM partner_comarketing_requests r
          JOIN organizations_list o ON o.id = r.organization_id
          WHERE r.status = ${status}
          ORDER BY r.created_at DESC
          LIMIT 200
        `
      : prisma.$queryRaw<any[]>`
          SELECT r.id, r.organization_id, o.name AS org_name, r.type, r.title,
                 r.description, r.quarter, r.status, r.created_by, r.created_at, r.updated_at
          FROM partner_comarketing_requests r
          JOIN organizations_list o ON o.id = r.organization_id
          ORDER BY r.created_at DESC
          LIMIT 200
        `;
  }

  /** Operator status transition. Returns the number of rows touched (0 = not found). */
  async updateCoMarketingStatus(requestId: string, status: string): Promise<number> {
    if (!COMARKETING_ADMIN_STATUSES.has(status)) return -1;
    return prisma.$executeRaw`
      UPDATE partner_comarketing_requests
      SET status = ${status}, updated_at = now()
      WHERE id = ${requestId}::uuid
    `;
  }

  async listCertifications() {
    return prisma.$queryRaw<any[]>`
      SELECT c.organization_id, o.name AS org_name, c.user_id,
             u.email AS user_email, c.status, c.progress,
             c.enrolled_at, c.completed_at, c.certified_at, c.certificate_id
      FROM partner_certifications c
      JOIN organizations_list o ON o.id = c.organization_id
      LEFT JOIN users u ON u.id = c.user_id
      ORDER BY c.enrolled_at DESC
      LIMIT 500
    `;
  }

  /** Machine-surface oversight: v1 key metadata (prefixes only — never the
   *  hash, never a secret), webhook endpoints with a failed-delivery count,
   *  and the recent delivery tail. */
  async machineSurface() {
    const [endpoints, deliveries, apiKeys] = await Promise.all([
      prisma.$queryRaw<any[]>`
        SELECT e.id, e.organization_id, o.name AS org_name, e.url, e.events,
               e.status, e.created_at,
               (SELECT count(*)::int FROM partner_webhook_deliveries d
                  WHERE d.endpoint_id = e.id AND d.status = 'failed') AS failed_deliveries
        FROM partner_webhook_endpoints e
        JOIN organizations_list o ON o.id = e.organization_id
        ORDER BY e.created_at DESC
        LIMIT 200
      `,
      prisma.$queryRaw<any[]>`
        SELECT d.id, d.endpoint_id, d.organization_id, o.name AS org_name,
               d.event_type, d.status, d.attempts, d.response_status,
               d.last_error, d.next_attempt_at, d.created_at, d.delivered_at
        FROM partner_webhook_deliveries d
        LEFT JOIN organizations_list o ON o.id = d.organization_id
        ORDER BY d.created_at DESC
        LIMIT 100
      `,
      prisma.$queryRaw<any[]>`
        SELECT k.id, k.organization_id, o.name AS org_name, k.prefix, k.label,
               k.status, k.last_used_at, k.created_by, k.created_at, k.revoked_at
        FROM partner_api_keys k
        JOIN organizations_list o ON o.id = k.organization_id
        ORDER BY k.created_at DESC
        LIMIT 200
      `,
    ]);
    return { endpoints, deliveries, apiKeys };
  }
}

let instance: AdminPartnerProgramService | null = null;
export function getAdminPartnerProgramService(): AdminPartnerProgramService {
  if (!instance) instance = new AdminPartnerProgramService();
  return instance;
}
export function resetAdminPartnerProgramService(): void {
  instance = null;
}
