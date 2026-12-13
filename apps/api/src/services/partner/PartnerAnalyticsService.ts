/**
 * PartnerAnalyticsService — `GET /api/partner/analytics` (§9.1).
 *
 * Aggregated org-level metrics for the partner portal: client roster mix,
 * consent coverage, the onboarding funnel (invites + claim links), and
 * ledger revenue (wholesale billed + rev-share accrued). All figures are
 * read-only aggregates — the ledgers (§9.4) are the billing truth, never
 * recomputed here.
 */

import { prisma } from '../../prisma';

export interface PartnerAnalytics {
  period: string;
  clients: {
    total: number;
    linked: number;          // metadata.agencyClient
    pilot: number;
    byStatus: Record<string, number>;
    byTier: Record<string, number>;
  };
  consent: {
    authorized: number;      // tenants with a live authorization
    coveragePct: number;     // authorized / linked
    byScope: Record<string, number>;
  };
  funnel: {
    invitesPending: number;
    invitesAccepted: number;
    invitesDeclined: number;
    invitesExpired: number;
    claimsPending: number;   // unconsumed agency claim tokens
    claimsConverted: number; // consumed agency claim tokens
  };
  revenue: {
    wholesale: { periodCents: number; lifetimeCents: number; periods: number };
    revshare: { accruedCents: number; paidCents: number; periods: number };
  };
  referrals: { total: number; bySource: Record<string, number> };
}

let instance: PartnerAnalyticsService | null = null;
export function getPartnerAnalyticsService(): PartnerAnalyticsService {
  if (!instance) instance = new PartnerAnalyticsService();
  return instance;
}
/** Test hook. */
export function resetPartnerAnalyticsService(): void {
  instance = null;
}

function countBy<T>(rows: T[], key: (r: T) => string | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    const k = key(r);
    if (k) out[k] = (out[k] || 0) + 1;
  }
  return out;
}

function tenantMetadata(meta: unknown): Record<string, any> {
  return meta && typeof meta === 'object' ? (meta as Record<string, any>) : {};
}

export class PartnerAnalyticsService {
  async resolve(organizationId: string, period?: string): Promise<PartnerAnalytics> {
    const now = new Date();
    const currentPeriod = period || `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

    const [tenants, authorizations, invites, claims, wholesale, revshare, referrals] = await Promise.all([
      prisma.tenants.findMany({
        where: { organization_id: organizationId },
        select: { id: true, subscription_status: true, subscription_tier: true, metadata: true },
      }),
      prisma.$queryRaw<{ tenant_id: string; scope: string[] }[]>`
        SELECT tenant_id, scope FROM agency_client_authorizations
        WHERE organization_id = ${organizationId} AND revoked_at IS NULL
      `,
      prisma.$queryRaw<{ status: string }[]>`
        SELECT status FROM agency_client_invitations WHERE organization_id = ${organizationId}
      `,
      prisma.$queryRaw<{ consumed: boolean }[]>`
        SELECT (consumed_at IS NOT NULL) AS consumed FROM directory_claim_tokens
        WHERE agency_org_id = ${organizationId}
      `,
      prisma.$queryRaw<{ period_cents: bigint; lifetime_cents: bigint; periods: bigint }[]>`
        SELECT
          COALESCE(SUM(wholesale_cents) FILTER (WHERE period = ${currentPeriod} AND status <> 'void'), 0)::bigint AS period_cents,
          COALESCE(SUM(wholesale_cents) FILTER (WHERE status <> 'void'), 0)::bigint AS lifetime_cents,
          COUNT(DISTINCT period) FILTER (WHERE status <> 'void')::bigint AS periods
        FROM partner_wholesale_ledger
        WHERE organization_id = ${organizationId}
      `,
      prisma.$queryRaw<{ accrued_cents: bigint; paid_cents: bigint; periods: bigint }[]>`
        SELECT
          COALESCE(SUM(payout_cents) FILTER (WHERE status IN ('accrued', 'payable')), 0)::bigint AS accrued_cents,
          COALESCE(SUM(payout_cents) FILTER (WHERE status = 'paid'), 0)::bigint AS paid_cents,
          COUNT(DISTINCT period) FILTER (WHERE status <> 'void')::bigint AS periods
        FROM partner_revshare_ledger
        WHERE organization_id = ${organizationId}
      `,
      prisma.$queryRaw<{ source: string }[]>`
        SELECT source FROM partner_referrals WHERE organization_id = ${organizationId}
      `,
    ]);

    const linked = tenants.filter((t) => tenantMetadata(t.metadata).agencyClient === true);
    const scopeCount: Record<string, number> = {};
    for (const a of authorizations) {
      for (const s of a.scope || []) scopeCount[s] = (scopeCount[s] || 0) + 1;
    }
    const inviteCount = countBy(invites, (i) => i.status);
    const ws = wholesale[0] || { period_cents: 0n, lifetime_cents: 0n, periods: 0n };
    const rs = revshare[0] || { accrued_cents: 0n, paid_cents: 0n, periods: 0n };

    return {
      period: currentPeriod,
      clients: {
        total: tenants.length,
        linked: linked.length,
        pilot: linked.filter((t) => tenantMetadata(t.metadata).pilot === true).length,
        byStatus: countBy(tenants, (t) => t.subscription_status),
        byTier: countBy(tenants, (t) => t.subscription_tier),
      },
      consent: {
        authorized: authorizations.length,
        coveragePct: linked.length ? Math.round((authorizations.length / linked.length) * 100) : 0,
        byScope: scopeCount,
      },
      funnel: {
        invitesPending: inviteCount.pending || 0,
        invitesAccepted: inviteCount.accepted || 0,
        invitesDeclined: inviteCount.declined || 0,
        invitesExpired: inviteCount.expired || 0,
        claimsPending: claims.filter((c) => !c.consumed).length,
        claimsConverted: claims.filter((c) => c.consumed).length,
      },
      revenue: {
        wholesale: {
          periodCents: Number(ws.period_cents),
          lifetimeCents: Number(ws.lifetime_cents),
          periods: Number(ws.periods),
        },
        revshare: {
          accruedCents: Number(rs.accrued_cents),
          paidCents: Number(rs.paid_cents),
          periods: Number(rs.periods),
        },
      },
      referrals: {
        total: referrals.length,
        bySource: countBy(referrals, (r) => r.source),
      },
    };
  }
}
