/**
 * Agency Billing Isolation (AGENCY_ENGAGEMENT_SPEC §9.6, decisions D2/D4)
 *
 * Member tenants of an agency org can be billed two ways (chosen at client
 * onboarding, stamped on `tenant.metadata.billingMode`):
 *
 *   agency_billed   → the agency bills the merchant; the platform invoices the
 *                     agency wholesale (partner_wholesale_ledger). The tenant
 *                     must be EXCLUDED from platform subscription invoicing,
 *                     trial-end charging, grace-period retry/dunning, and
 *                     tier-enforcement downgrade — otherwise the merchant gets
 *                     billed twice, which is the program's worst failure mode.
 *   platform_billed → platform bills at public list; rev-share accrues to the
 *                     agency (partner_revshare_ledger). Billing is unchanged.
 *
 * `isPlatformBilled` is the single predicate both the invoice generator and
 * the trial/dunning sweep consult — a per-feature check will drift.
 *
 * Fail-open: an absent `billingMode` (or a missing org row) means
 * platform-billed. Isolation only engages on the explicit
 * `billingMode='agency_billed'` stamp inside an org whose
 * `metadata.type === 'agency'` — never silently stop billing someone.
 *
 * Note (D4): platform-billed clients inside a pilot agency are a linking-time
 * policy — unlocked per client only after one manual payout cycle closes.
 * That constraint lives in the client-linking path, not in this predicate.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';

interface TenantBillingRow {
  organization_id: string | null;
  metadata: unknown;
}

function readMetadata(obj: unknown): Record<string, unknown> {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : {};
}

function isAgencyIsolated(tenant: TenantBillingRow, agencyOrgIds: Set<string>): boolean {
  return (
    !!tenant.organization_id &&
    agencyOrgIds.has(tenant.organization_id) &&
    readMetadata(tenant.metadata).billingMode === 'agency_billed'
  );
}

/**
 * Does the platform bill this tenant directly?
 * `false` ⇒ agency-billed: skip platform invoicing, trial-end charge,
 * grace retry/dunning, and tier-enforcement downgrade.
 */
export async function isPlatformBilled(tenantId: string): Promise<boolean> {
  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: { organization_id: true, metadata: true },
  });
  if (!tenant?.organization_id) return true;

  const org = await prisma.organizations_list.findUnique({
    where: { id: tenant.organization_id },
    select: { partner_type: true, metadata: true },
  });

  return !(
    (org?.partner_type ?? readMetadata(org?.metadata).type) === 'agency' &&
    readMetadata(tenant.metadata).billingMode === 'agency_billed'
  );
}

/**
 * Batch variant for the daily sweep: returns only the tenantIds the platform
 * still bills (agency-billed rows removed). Two queries total regardless of
 * list size.
 */
export async function filterPlatformBilled(tenantIds: string[]): Promise<string[]> {
  if (tenantIds.length === 0) return tenantIds;

  const tenants = await prisma.tenants.findMany({
    where: { id: { in: tenantIds }, organization_id: { not: null } },
    select: { id: true, organization_id: true, metadata: true },
  });
  if (tenants.length === 0) return tenantIds;

  const orgIds = [...new Set(tenants.map((t) => t.organization_id!))];
  const orgs = await prisma.organizations_list.findMany({
    where: { id: { in: orgIds } },
    select: { id: true, partner_type: true, metadata: true },
  });
  const agencyOrgIds = new Set(
    orgs.filter((o) => (o.partner_type ?? readMetadata(o.metadata).type) === 'agency').map((o) => o.id)
  );
  if (agencyOrgIds.size === 0) return tenantIds;

  const isolated = new Set(
    tenants.filter((t) => isAgencyIsolated(t, agencyOrgIds)).map((t) => t.id)
  );
  if (isolated.size > 0) {
    logger.info(`[AgencyBilling] Excluding ${isolated.size} agency-billed tenants from platform billing sweep`);
  }
  return tenantIds.filter((id) => !isolated.has(id));
}
