/**
 * PUBLIC_PRICING / PUBLIC_PACKAGES / PUBLIC_FEATURES — the merchant-facing
 * package model (MERCHANT_COMMUNICATION_SPEC V2 →
 * docs/MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md, decisions D1–D10).
 *
 * Values derive from TIER_PRICING — never hand-type dollar literals here;
 * `no-hardcoded-tier-prices.test.ts` forbids them in components and this
 * file is registered in shared/tier-contract.json → surface_files.
 *
 * Package → tier-key mapping (D1):
 *   found     → directory_presence  ($0)
 *   nearby    → discovery           ($29)
 *   seen      → storefront          ($49, repriced from $59)
 *   sales     → omnichannel         ($149)
 *   scale     → professional        ($199)
 *   established → NOT a tier: directory_presence + BSaaS storefront-design
 *                 grant (D5). One-time/annual pricing lives in BSaaS catalog.
 *   franchised → NOT a tier: organization-scope package (chain segment,
 *                 spec §2.4) — org capability envelope on the hero tenant;
 *                 per-location pricing is sales-assisted (Talk to us).
 */

import { TIER_PRICING } from './tier-features';

/**
 * Add-on prices (dollars) — mirror of the `bsaas_catalog` price_cents rows
 * created by the pivot migration. Single source on the web side; the DB
 * witness leg asserts catalog↔this map once the migration lands.
 */
export const ADDON_PRICING = {
  launch_pack: 299, // one-time
  managed_plus: 99, // monthly (per-location rate below is the +$29/location rule from D4)
  managed_plus_location: 29, // monthly per additional location (D4)
  established_storefront: 249, // one-time
  established_storefront_annual: 99, // yearly
  custom_domain_addon: 10, // monthly (D9 — add-on below Scale; included on Get Scale via storefront_domains_flexible)
  design_layouts_pack: 10, // monthly (decision 2026-12-17 — Seen add-on; included on Sales/Scale via storefront_layouts_flexible)
} as const;

export type PublicPackageKey = 'found' | 'established' | 'nearby' | 'seen' | 'sales' | 'scale' | 'franchised';

export interface PublicPackage {
  key: PublicPackageKey;
  /** Internal tier key this package maps to (null for the non-tier Established card). */
  tierKey: string | null;
  displayName: string;
  /** Merchant-facing promise, one line. */
  promise: string;
  priceLabel: string;
  billing: 'none' | 'one-time' | 'annual' | 'monthly';
  cta: { label: string; href: string };
}

// TODO(0.5.3): directory_presence SKU ceiling is packaging truth (5 slots)
// — UI-only in Phase 1, enforcement backlogged per packaging-truth precedent.

export const PUBLIC_PACKAGES: PublicPackage[] = [
  {
    key: 'found',
    tierKey: 'directory_presence',
    displayName: 'Get Found',
    promise: 'Your business on every map — claimed, verified, discoverable.',
    priceLabel: 'Free. No cost, always.',
    billing: 'none',
    cta: { label: 'Claim your free listing', href: '/directory' },
  },
  {
    key: 'established',
    tierKey: null, // BSaaS grant on directory_presence, not a tier (D5)
    displayName: 'Get Established',
    promise: 'A designed storefront, set up once — no catalog, no monthly bill.',
    priceLabel: `$${ADDON_PRICING.established_storefront} once`, // bsaas_catalog: established_storefront; $99/yr care = established_storefront_annual
    billing: 'one-time',
    cta: { label: 'Get a storefront', href: '/auth/signup?package=established' },
  },
  {
    key: 'nearby',
    tierKey: 'discovery',
    displayName: 'Get Nearby',
    promise: 'Your products on Google Search, Shopping, and Maps.',
    priceLabel: `$${TIER_PRICING.discovery}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=nearby' },
  },
  {
    key: 'seen',
    tierKey: 'storefront',
    displayName: 'Get Seen',
    promise: 'Google + your own storefront + reviews managed.',
    priceLabel: `$${TIER_PRICING.storefront}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=seen' },
  },
  {
    key: 'sales',
    tierKey: 'omnichannel',
    displayName: 'Get Sales',
    promise: 'Deposit checkout, full payment, and pickup at your counter.',
    priceLabel: `$${TIER_PRICING.omnichannel}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=sales' },
  },
  {
    key: 'scale',
    tierKey: 'professional',
    displayName: 'Get Scale',
    promise: 'Many locations without copying work — one org, per-location upgrades.',
    priceLabel: `$${TIER_PRICING.professional}/mo`,
    billing: 'monthly',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
  {
    key: 'franchised',
    tierKey: null, // org-scope (spec §2.4) — org tier lives on organizations_list
    displayName: 'Get Franchised',
    promise: 'Your whole chain under one roof — every location, one dashboard, one setup.',
    priceLabel: 'Per-location pricing',
    billing: 'none',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
];

/** Service add-ons (D3/D9) — purchasable on any package. */
export const PUBLIC_ADDONS = [
  {
    key: 'launch_pack',
    displayName: 'Launch Pack',
    priceLabel: `$${ADDON_PRICING.launch_pack} one-time`,
    blurb: 'We claim your profiles, sync your catalog, configure your storefront — you approve, we execute.',
  },
  {
    key: 'managed_plus',
    displayName: 'Managed+',
    priceLabel: `$${ADDON_PRICING.managed_plus}/mo`,
    blurb: 'We monitor reviews daily, update hours, refresh your catalog — ongoing maintenance, done for you.',
  },
  {
    key: 'custom_domain_addon',
    displayName: 'Custom Domain',
    priceLabel: `$${ADDON_PRICING.custom_domain_addon}/mo`,
    blurb: 'Your storefront on your own domain — verified and secured by VisibleShelf.',
  },
  {
    key: 'design_layouts_pack',
    displayName: 'Design Pack',
    priceLabel: `$${ADDON_PRICING.design_layouts_pack}/mo`,
    blurb: 'Editorial and immersive storefront layouts — the same designs the Get Established service ships.',
  },
  {
    key: 'multi_location',
    displayName: 'Multi-Location',
    priceLabel: 'Per location',
    blurb: 'Org baseline + per-location upgrades, cross-location shopper search, brand control.',
  },
] as const;

export function publicPackage(key: PublicPackageKey): PublicPackage {
  return PUBLIC_PACKAGES.find((p) => p.key === key)!;
}

/**
 * PUBLIC_FEATURES — per-package feature bullets (card + matrix copy).
 * Every claim verified against the prd tier_features_list witness
 * (2026-12-17): "add-on" annotations only where the capability is
 * purchasable à-la-carte (any non-directory_presence tier is open-market —
 * bsaas-purchases checkCapabilityEngagement).
 */
export const PUBLIC_FEATURES: Record<PublicPackageKey, string[]> = {
  found: [
    'Claimed directory listing',
    '5 product slots',
    'Hours & contact info',
  ],
  established: [
    'Editorial & immersive layouts (design service)',
    'Gallery, hours & Visible Shelf address',
    'No catalog, no checkout, no subscription',
    `$${ADDON_PRICING.established_storefront_annual}/yr Site Care keeps it current`,
  ],
  nearby: [
    'Everything in Get Found',
    '75 product slots',
    'Products synced to Google',
  ],
  seen: [
    'Everything in Get Nearby',
    'Designed storefront, gallery & hours',
    '200 products',
    'Checkout, domain & reviews as add-ons',
  ],
  sales: [
    'Everything in Get Seen',
    'Deposits, full payments & QR ordering',
    'Works with your register (Clover, Square, NRS)',
    '2,000 products',
  ],
  scale: [
    'Everything in Get Sales',
    'Your own domain included',
    'Google review management + AI-drafted responses',
    'Social posting & full design flexibility',
  ],
  franchised: [
    'One dashboard for every location',
    'Chain-wide branding & propagation',
    'Cross-location team, analytics & commerce',
    'Per-location upgrades on the same ladder',
  ],
};

/**
 * CAPABILITY_MATRIX — the comparison table behind CapabilityMatrixModal.
 * `yes` = included, `addon` = purchasable à-la-carte on that package,
 * `no` = not available. Rows verified against the prd witness.
 */
export type MatrixCell = 'yes' | 'addon' | 'no';
export interface MatrixRow {
  label: string;
  cells: Record<PublicPackageKey, MatrixCell>;
}

const Y: MatrixCell = 'yes';
const A: MatrixCell = 'addon';
const N: MatrixCell = 'no';

export const CAPABILITY_MATRIX: MatrixRow[] = [
  { label: 'Directory listing & claim',        cells: { found: Y, established: Y, nearby: Y, seen: Y, sales: Y, scale: Y, franchised: Y } },
  { label: 'Product slots',                    cells: { found: Y, established: Y, nearby: Y, seen: Y, sales: Y, scale: Y, franchised: Y } }, // counts rendered per-tier by the modal
  { label: 'Products synced to Google',        cells: { found: N, established: N, nearby: Y, seen: Y, sales: Y, scale: Y, franchised: A } },
  { label: 'Designed storefront',              cells: { found: N, established: Y, nearby: N, seen: Y, sales: Y, scale: Y, franchised: A } },
  { label: 'Editorial & immersive layouts',    cells: { found: N, established: Y, nearby: N, seen: A, sales: Y, scale: Y, franchised: A } },
  { label: 'Checkout (deposits & payments)',   cells: { found: N, established: N, nearby: N, seen: A, sales: Y, scale: Y, franchised: A } },
  { label: 'QR ordering',                      cells: { found: N, established: N, nearby: N, seen: A, sales: Y, scale: Y, franchised: A } },
  { label: 'Your own domain',                  cells: { found: N, established: N, nearby: A, seen: A, sales: A, scale: Y, franchised: A } },
  { label: 'Google review management + AI',    cells: { found: N, established: N, nearby: A, seen: A, sales: A, scale: Y, franchised: A } },
  { label: 'Social posting',                   cells: { found: N, established: N, nearby: N, seen: N, sales: Y, scale: Y, franchised: A } },
  { label: 'Organization dashboard & locations', cells: { found: N, established: N, nearby: N, seen: N, sales: N, scale: N, franchised: Y } },
  { label: 'Chain branding & propagation',       cells: { found: N, established: N, nearby: N, seen: N, sales: N, scale: N, franchised: Y } },
  { label: 'Cross-location team & commerce',     cells: { found: N, established: N, nearby: N, seen: N, sales: N, scale: N, franchised: Y } },
];

/** Slot counts per package — separate row render, not a bool cell. */
export const PACKAGE_SLOT_COUNTS: Record<PublicPackageKey, number> = {
  found: 5,
  established: 5,
  nearby: 75,
  seen: 200,
  sales: 2000,
  scale: 2000,
  franchised: 2500, // org-wide budget (organizations_list.max_total_skus default) — per-location ceilings stay per-tier; S9 skips org-scope
};
