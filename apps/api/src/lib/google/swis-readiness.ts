/**
 * swis_readiness evaluator (spec §6.2)
 *
 * Ordered prerequisite chain for the local surface:
 *   connected → GBP↔MC link confirmed → free-local-listings enrolled →
 *   store_code set → products selected → ready
 *
 * Google-side verification notes:
 * - The GBP↔MC link cannot be detected via our APIs — proxy: GBP token
 *   exists + merchant recorded their GBP account (gbp_account_url) as
 *   checklist confirmation.
 * - Program enrollment has no API either in v1 — free_listings_enabled is
 *   console-confirmed by the merchant via the checklist.
 */

import { prisma } from '../../prisma';
import { findGoogleToken } from './token-store';

/** tenants.surface_policy is a raw-migration column (437) — not in schema.prisma. */
async function readTenantSurfacePolicy(tenantId: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ regulated: boolean }[]>`
    SELECT COALESCE((surface_policy->>'regulated')::boolean, false) AS regulated
    FROM tenants WHERE id = ${tenantId}
  `;
  return !!rows[0]?.regulated;
}

export type SwisReadinessState =
  | 'disconnected'
  | 'pending_gbp_link'
  | 'not_enrolled'
  | 'no_store_code'
  | 'pending_selection'
  | 'ready';

export interface SwisReadiness {
  state: SwisReadinessState;
  merchantId?: string;
  storeCode?: string;
  selectedCount: number;
  /**
   * §3 surface-policy readout — regulated_catalog = the tenant-level veto
   * (nothing can list); flaggedItems = selected items carrying any
   * policy_flags (they're filtered from SWIS pushes under enforce).
   */
  policy: { regulatedCatalog: boolean; flaggedItems: number };
  /** checklist rows for the UI — each step with done flag + cta */
  steps: Array<{ key: string; label: string; done: boolean }>;
}

export async function evaluateSwisReadiness(tenantId: string): Promise<SwisReadiness> {
  const account = await prisma.google_oauth_accounts_list.findFirst({
    where: { tenant_id: tenantId },
    include: {
      google_merchant_links_list: { where: { is_active: true }, take: 1 },
    },
  });
  const link = account?.google_merchant_links_list[0];

  if (!account || !link) {
    const pol = await readTenantSurfacePolicy(tenantId);
    return {
      state: 'disconnected',
      selectedCount: 0,
      policy: { regulatedCatalog: pol, flaggedItems: 0 },
      steps: [
        { key: 'connect', label: 'Connect Google Merchant Center', done: false },
      ],
    };
  }

  // GBP-side evidence: the tenant's linked location row + the 'gbp' token on
  // its owning oauth account — the same resolution resolveGbpToken uses.
  const gbpLocation = await prisma.gbp_locations_list.findFirst({
    where: { tenant_id: tenantId },
    select: { account_id: true },
  });
  const gbpToken = gbpLocation
    ? await findGoogleToken('gbp', { accountId: gbpLocation.account_id })
    : null;

  const gbpLinked = !!link.gbp_account_url && !!gbpToken;
  const enrolled = !!link.free_listings_enabled;
  const storeCode = link.store_code || undefined;
  const optedIn = !!link.swis_enabled;

  const selectedCount = optedIn
    ? await prisma.inventory_items.count({
        where: {
          tenant_id: tenantId,
          swis_listed: true,
          item_status: 'active',
          visibility: 'public',
          product_type: { in: ['physical', 'hybrid'] },
        },
      })
    : 0;

  const [regulatedCatalog, flaggedRows] = await Promise.all([
    readTenantSurfacePolicy(tenantId),
    optedIn
      ? prisma.$queryRaw<{ c: number }[]>`
          SELECT count(*)::int AS c FROM inventory_items
          WHERE tenant_id = ${tenantId} AND swis_listed = true AND item_status = 'active'
            AND jsonb_array_length(COALESCE(policy_flags, '[]'::jsonb)) > 0
        `
      : Promise.resolve([{ c: 0 }]),
  ]);

  const steps = [
    { key: 'connect', label: 'Connect Google Merchant Center', done: true },
    { key: 'link_gbp', label: 'Link Business Profile to Merchant Center', done: gbpLinked },
    { key: 'enroll', label: 'Enable free local listings in Merchant Center', done: enrolled },
    { key: 'store_code', label: 'Confirm store code', done: !!storeCode },
    { key: 'select', label: 'Select products for your Google profile', done: optedIn && selectedCount > 0 },
  ];

  let state: SwisReadinessState = 'ready';
  if (!gbpLinked) state = 'pending_gbp_link';
  else if (!enrolled) state = 'not_enrolled';
  else if (!storeCode) state = 'no_store_code';
  else if (!optedIn || selectedCount === 0) state = 'pending_selection';

  return {
    state,
    merchantId: link.merchant_id,
    storeCode,
    selectedCount,
    policy: { regulatedCatalog, flaggedItems: flaggedRows[0]?.c ?? 0 },
    steps,
  };
}
