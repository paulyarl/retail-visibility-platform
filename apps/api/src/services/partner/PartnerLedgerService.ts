/**
 * Partner Ledger Service (AGENCY_ENGAGEMENT_SPEC §9.4/§9.3, decisions D1/D3/D4)
 *
 * Owns the two program ledgers:
 *
 *   partner_wholesale_ledger — wholesale line items owed BY the agency for
 *     agency-billed clients. This is the billing truth; tenant
 *     `metadata.retailPrice` is only a display cache. Pilot clients accrue a
 *     ZERO-value line with metadata.pilot=true (D3) — auditable, never a
 *     missing row. Status walk: accrued → invoiced → paid (or void).
 *     Collection is out-of-band for pilot (D1): this service renders the
 *     invoice; an admin marks it sent/paid.
 *
 *   partner_revshare_ledger — rev-share owed TO the agency for platform-billed
 *     clients. Accrues one line per paid subscription_invoices row:
 *     retail_cents × share_pct. Status walk: accrued → payable → paid.
 *     First payout stays manual until one full cycle closes (D4).
 *
 * Idempotent: both accruals upsert on the natural line key and rewrite only
 * rows still in 'accrued' — invoiced/payable/paid history is immutable (the
 * constraint is enforced atomically inside the ON CONFLICT clause).
 *
 * Data access: the ledger tables are new (migration 407) — they are read and
 * written via $queryRaw/$executeRaw so nothing waits on a prisma generate;
 * the schema.prisma models exist for the next db pull.
 *
 * Prices: WHOLESALE_CENTS is the §4.1 working map — provisional pending the
 * D10 repricing pass. Ledger history never changes; only future accruals see
 * new numbers.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';

// §4.1 wholesale map — WORKING NUMBERS, provisional per D10 repricing gate.
// Accepts template keys (get_*) and public keys interchangeably.
const WHOLESALE_CENTS: Record<string, number> = {
  get_nearby: 1900, nearby: 1900,
  get_seen: 2900, seen: 2900,
  get_sales: 8900, sales: 8900,
  get_scale: 11900, scale: 11900,
  established_storefront: 14900,
  established_storefront_annual: 5900,
  launch_pack: 17900,
  managed_plus: 5900,
  managed_plus_location: 1900,
  whitelabel_flat: 4900, // §3.3 — Strategic: any package at $49/mo flat
};

// §2.1 rev-share by rung — Year-1 vs renewal (org older than 12 months)
const REVSHARE_PCT: Record<string, { y1: number; renewal: number }> = {
  certified: { y1: 20, renewal: 15 },
  growth: { y1: 25, renewal: 20 },
  strategic: { y1: 30, renewal: 25 },
};

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

function meta(obj: unknown): Record<string, any> {
  return obj && typeof obj === 'object' ? (obj as Record<string, any>) : {};
}

export function periodRange(period: string): { start: Date; end: Date; daysInPeriod: number } {
  const [y, m] = period.split('-').map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  return { start, end, daysInPeriod: Math.round((end.getTime() - start.getTime()) / 86400000) };
}

/** Prorate a monthly amount for a client linked mid-period (§9.3 proration rule). */
function prorated(monthlyCents: number, linkedAt: Date | null, period: string): { cents: number; days: number | null } {
  if (!linkedAt) return { cents: monthlyCents, days: null };
  const { start, end, daysInPeriod } = periodRange(period);
  if (linkedAt < start || linkedAt >= end) return { cents: monthlyCents, days: null };
  const days = Math.ceil((end.getTime() - linkedAt.getTime()) / 86400000);
  return { cents: Math.round((monthlyCents * days) / daysInPeriod), days };
}

export interface AccrualResult {
  period: string;
  orgsSeen: number;
  linesUpserted: number;
  warnings: string[];
}

interface WholesaleLedgerRow {
  id: string;
  tenant_id: string;
  tenant_name: string | null;
  tenant_slug: string | null;
  package_key: string;
  wholesale_cents: number;
  status: string;
  metadata: any;
}

interface RevshareLedgerRow {
  id: string;
  tenant_id: string;
  tenant_name: string | null;
  invoice_id: string;
  retail_cents: number;
  share_pct: string | number;
  payout_cents: number;
  status: string;
}

export class PartnerLedgerService {
  private agencyOrgs() {
    return prisma.organizations_list.findMany({
      where: { OR: [{ partner_type: 'agency' }, { metadata: { path: ['type'], equals: 'agency' } }] },
      select: { id: true, name: true, created_at: true, metadata: true },
    });
  }

  // ==================== WHOLESALE (agency-billed) ====================

  async accrueWholesalePeriod(period: string): Promise<AccrualResult> {
    const result: AccrualResult = { period, orgsSeen: 0, linesUpserted: 0, warnings: [] };
    const orgs = await this.agencyOrgs();
    result.orgsSeen = orgs.length;

    for (const org of orgs) {
      const rung = meta(org.metadata).agencyTier || 'certified';
      const isWhitelabel = rung === 'strategic' && meta(org.metadata).whitelabel === true;

      const members = await prisma.tenants.findMany({
        where: { organization_id: org.id, is_demo: { not: true } },
        select: { id: true, metadata: true },
      });

      for (const tenant of members) {
        const tm = meta(tenant.metadata);
        if (tm.billingMode !== 'agency_billed') continue; // platform-billed → revshare ledger

        const pilot = tm.pilot === true;
        const packageKey = isWhitelabel ? 'whitelabel_flat' : (tm.packageKey || 'get_nearby');
        const monthly = WHOLESALE_CENTS[packageKey];
        if (monthly === undefined) {
          result.warnings.push(`${org.id}/${tenant.id}: unknown package_key '${packageKey}' — line skipped`);
          continue;
        }

        const linkedAt = tm.linkedAt ? new Date(tm.linkedAt) : null;
        const { cents, days } = pilot
          ? { cents: 0, days: null as number | null }
          : prorated(monthly, linkedAt, period);

        const lineMeta = JSON.stringify({
          pilot,
          rung,
          retail_cents: tm.retailPriceCents ?? tm.retailPrice ?? null,
          prorate_days: days,
          monthly_wholesale_cents: monthly,
        });

        // Upsert — the WHERE guard on DO UPDATE makes 'accrued'-only rewriting
        // atomic; invoiced/paid/void rows are never touched.
        const n = await prisma.$executeRaw`
          INSERT INTO partner_wholesale_ledger
            (organization_id, tenant_id, period, package_key, wholesale_cents, status, metadata)
          VALUES
            (${org.id}, ${tenant.id}, ${period}, ${packageKey}, ${cents}, 'accrued', ${lineMeta}::jsonb)
          ON CONFLICT (organization_id, tenant_id, period, package_key)
          DO UPDATE SET wholesale_cents = EXCLUDED.wholesale_cents,
                        metadata        = EXCLUDED.metadata,
                        updated_at      = now()
          WHERE partner_wholesale_ledger.status = 'accrued'
        `;
        if (n > 0) result.linesUpserted++;
      }
    }
    return result;
  }

  // ==================== REV-SHARE (platform-billed) ====================

  async accrueRevsharePeriod(period: string): Promise<AccrualResult> {
    const result: AccrualResult = { period, orgsSeen: 0, linesUpserted: 0, warnings: [] };
    const orgs = await this.agencyOrgs();
    result.orgsSeen = orgs.length;
    const { start, end } = periodRange(period);

    for (const org of orgs) {
      const rung = meta(org.metadata).agencyTier || 'certified';
      const rates = REVSHARE_PCT[rung] || REVSHARE_PCT.certified;
      const sharePct = org.created_at.getTime() > Date.now() - YEAR_MS ? rates.y1 : rates.renewal;
      const rateWindow = sharePct === rates.y1 ? 'year1' : 'renewal';

      const members = await prisma.tenants.findMany({
        where: { organization_id: org.id, is_demo: { not: true } },
        select: { id: true, metadata: true },
      });
      const platformBilledIds = members
        .filter((t) => meta(t.metadata).billingMode === 'platform_billed')
        .map((t) => t.id);
      if (platformBilledIds.length === 0) continue;

      const paidInvoices = await prisma.subscription_invoices.findMany({
        where: {
          tenant_id: { in: platformBilledIds },
          status: 'paid',
          paid_at: { gte: start, lt: end },
        },
        select: { id: true, tenant_id: true, amount_cents: true },
      });

      for (const inv of paidInvoices) {
        const payout = Math.round((inv.amount_cents * sharePct) / 100);
        const lineMeta = JSON.stringify({ rung, rate_window: rateWindow });
        const n = await prisma.$executeRaw`
          INSERT INTO partner_revshare_ledger
            (organization_id, tenant_id, period, invoice_id, retail_cents, share_pct, payout_cents, status, metadata)
          VALUES
            (${org.id}, ${inv.tenant_id}, ${period}, ${inv.id}, ${inv.amount_cents}, ${sharePct}, ${payout}, 'accrued', ${lineMeta}::jsonb)
          ON CONFLICT (organization_id, tenant_id, period, invoice_id)
          DO UPDATE SET retail_cents = EXCLUDED.retail_cents,
                        share_pct    = EXCLUDED.share_pct,
                        payout_cents = EXCLUDED.payout_cents,
                        metadata     = EXCLUDED.metadata,
                        updated_at   = now()
          WHERE partner_revshare_ledger.status = 'accrued'
        `;
        if (n > 0) result.linesUpserted++;
      }
    }
    return result;
  }

  // ==================== INVOICE RENDER (manual collection — D1) ====================

  async renderWholesaleInvoice(orgId: string, period: string) {
    const org = await prisma.organizations_list.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, metadata: true },
    });
    if (!org) return null;

    const lines = await prisma.$queryRaw<WholesaleLedgerRow[]>`
      SELECT l.id, l.tenant_id, t.name AS tenant_name, t.slug AS tenant_slug,
             l.package_key, l.wholesale_cents, l.status, l.metadata
      FROM partner_wholesale_ledger l
      LEFT JOIN tenants t ON t.id = l.tenant_id
      WHERE l.organization_id = ${orgId} AND l.period = ${period}
      ORDER BY l.tenant_id, l.package_key
    `;

    const totalCents = lines.reduce((s, l) => s + l.wholesale_cents, 0);
    return {
      orgId: org.id,
      orgName: org.name,
      agencyTier: meta(org.metadata).agencyTier || 'certified',
      period,
      currency: 'USD',
      netTerms: 'net-30',
      status: lines.length === 0 ? 'empty'
        : lines.every((l) => l.status === 'paid') ? 'paid'
        : lines.some((l) => l.status === 'invoiced' || l.status === 'paid') ? 'invoiced'
        : 'accrued',
      lineCount: lines.length,
      totalCents,
      lines: lines.map((l) => ({
        tenantId: l.tenant_id,
        tenantName: l.tenant_name,
        packageKey: l.package_key,
        wholesaleCents: l.wholesale_cents,
        pilot: meta(l.metadata).pilot === true,
        prorateDays: meta(l.metadata).prorate_days ?? null,
        status: l.status,
      })),
    };
  }

  async markWholesaleStatus(orgId: string, period: string, to: 'invoiced' | 'paid' | 'void') {
    // accrued → invoiced → paid; void allowed from accrued|invoiced only
    const fromStatuses = to === 'paid' ? ['invoiced'] : to === 'void' ? ['accrued', 'invoiced'] : ['accrued'];
    return prisma.$executeRaw`
      UPDATE partner_wholesale_ledger
      SET status = ${to},
          invoiced_at = CASE WHEN ${to} = 'invoiced' THEN now() ELSE invoiced_at END,
          paid_at     = CASE WHEN ${to} = 'paid' THEN now() ELSE paid_at END,
          updated_at  = now()
      WHERE organization_id = ${orgId}
        AND period = ${period}
        AND status = ANY(${fromStatuses}::text[])
    `;
  }

  async renderRevsharePayout(orgId: string, period: string) {
    const org = await prisma.organizations_list.findUnique({
      where: { id: orgId },
      select: { id: true, name: true, metadata: true },
    });
    if (!org) return null;

    const lines = await prisma.$queryRaw<RevshareLedgerRow[]>`
      SELECT l.id, l.tenant_id, t.name AS tenant_name, l.invoice_id,
             l.retail_cents, l.share_pct, l.payout_cents, l.status
      FROM partner_revshare_ledger l
      LEFT JOIN tenants t ON t.id = l.tenant_id
      WHERE l.organization_id = ${orgId} AND l.period = ${period}
      ORDER BY l.tenant_id
    `;

    return {
      orgId: org.id,
      orgName: org.name,
      period,
      currency: 'USD',
      status: lines.length === 0 ? 'empty'
        : lines.every((l) => l.status === 'paid') ? 'paid'
        : 'accrued',
      lineCount: lines.length,
      totalRetailCents: lines.reduce((s, l) => s + l.retail_cents, 0),
      totalPayoutCents: lines.reduce((s, l) => s + l.payout_cents, 0),
      lines: lines.map((l) => ({
        tenantId: l.tenant_id,
        tenantName: l.tenant_name,
        invoiceId: l.invoice_id,
        retailCents: l.retail_cents,
        sharePct: Number(l.share_pct),
        payoutCents: l.payout_cents,
        status: l.status,
      })),
    };
  }

  async markRevshareStatus(orgId: string, period: string, to: 'payable' | 'paid' | 'void') {
    // accrued → payable → paid; void allowed from accrued|payable only
    const fromStatuses = to === 'paid' ? ['payable'] : to === 'void' ? ['accrued', 'payable'] : ['accrued'];
    return prisma.$executeRaw`
      UPDATE partner_revshare_ledger
      SET status = ${to},
          paid_at = CASE WHEN ${to} = 'paid' THEN now() ELSE paid_at END,
          updated_at = now()
      WHERE organization_id = ${orgId}
        AND period = ${period}
        AND status = ANY(${fromStatuses}::text[])
    `;
  }
}

let instance: PartnerLedgerService | null = null;
export function getPartnerLedgerService(): PartnerLedgerService {
  if (!instance) instance = new PartnerLedgerService();
  return instance;
}
