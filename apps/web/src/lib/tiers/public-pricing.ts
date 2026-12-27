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
 *   deposits  → deposits            ($99 — deposit-only commerce, D-new)
 *   sales     → omnichannel         ($149)
 *   scale     → professional        ($199)
 *   established → NOT a tier: directory_presence + BSaaS storefront-design
 *                 grant (D5). One-time/annual pricing lives in BSaaS catalog.
 *   chain_bronze/silver/gold → NOT tenant tiers: organization-scope packages
 *                 bound to the chain_starter / chain_professional /
 *                 chain_enterprise org tiers (migration 442 catalog binding).
 *                 The metals are number-free — location caps are pure data
 *                 (subscription_tiers_list.max_locations), never copy.
 *                 Per-location pricing is sales-assisted (Talk to us).
 *   franchised → NOT a tier: organization-scope package bound to the
 *                 `organization` tier — the franchise/licensing umbrella
 *                 (franchisor + franchisee locations). 'franchised' is the
 *                 contract/wire key (PKG_TO_PUBLIC, template artifact,
 *                 ?package= vocab) and now the true segment vocabulary again.
 *   partner_certified → NOT a tier, NOT a merchant card: organization-scope
 *                 partner program package (AGENCY_ENGAGEMENT_SPEC §9.5.3) —
 *                 creates an agency org + hero tenant on the partner signup
 *                 endpoint. `audience:'partner'` keeps it off merchant
 *                 surfaces (PackageSelector, CapabilityMatrixModal, contact
 *                 picker, /features).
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
  // Shelf Boost (docs/SHELF_BOOST_SPEC.md) — mirrors `featured_placement_catalog`
  // plan prices (placement durations, not bsaas modules).
  shelf_boost_7day: 20, // one-time, 7-day placement
  shelf_boost_30day: 60, // one-time, 30-day placement
} as const;

export type PublicPackageKey = 'found' | 'established' | 'nearby' | 'seen' | 'deposits' | 'sales' | 'scale' | 'chain_bronze' | 'chain_silver' | 'chain_gold' | 'franchised' | 'partner_certified';

export interface PublicPackage {
  key: PublicPackageKey;
  /** Internal tier key this package maps to (null for the non-tier Established card). */
  tierKey: string | null;
  /** 'organization' packages create an org + hero tenant, not a bare
   *  merchant tenant — they take the org-creation path (§9.5.3). */
  scope?: 'organization';
  /** 'partner' packages are program cards, not merchant cards — every
   *  merchant surface that renders PUBLIC_PACKAGES must filter them out. */
  audience?: 'partner';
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
    promise: 'Your business, listed.',
    priceLabel: 'Free. No cost, always.',
    billing: 'none',
    cta: { label: 'Claim your free listing', href: '/directory' },
  },
  {
    key: 'established',
    tierKey: null, // BSaaS grant on directory_presence, not a tier (D5)
    displayName: 'Get Established',
    promise: 'A designed website, done.',
    priceLabel: `$${ADDON_PRICING.established_storefront} once`, // bsaas_catalog: established_storefront; $99/yr care = established_storefront_annual
    billing: 'one-time',
    cta: { label: 'Get a website', href: '/auth/signup?package=established' },
  },
  {
    key: 'nearby',
    tierKey: 'discovery',
    displayName: 'Get Nearby',
    promise: 'Get found by nearby shoppers on Google.',
    priceLabel: `$${TIER_PRICING.discovery}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=nearby' },
  },
  {
    key: 'seen',
    tierKey: 'storefront',
    displayName: 'Get Seen',
    promise: 'A designed storefront that shows your work.',
    priceLabel: `$${TIER_PRICING.storefront}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=seen' },
  },
  {
    key: 'deposits',
    tierKey: 'deposits',
    displayName: 'Get Deposits',
    promise: 'Take deposits online — reserve now, pay the rest at pickup.',
    priceLabel: `$${TIER_PRICING.deposits}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=deposits' },
  },
  {
    key: 'sales',
    tierKey: 'omnichannel',
    displayName: 'Get Sales',
    promise: 'Take deposits & payments — online & in-store.',
    priceLabel: `$${TIER_PRICING.omnichannel}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=sales' },
  },
  {
    key: 'scale',
    tierKey: 'professional',
    displayName: 'Get Scale',
    promise: 'Every tool, all included.',
    priceLabel: `$${TIER_PRICING.professional}/mo`,
    billing: 'monthly',
    cta: { label: 'Start free trial', href: '/auth/signup?package=scale' },
  },
  {
    key: 'chain_bronze',
    tierKey: null, // org-scope — bound to chain_starter via the package catalog
    scope: 'organization',
    displayName: 'Get Chain Bronze',
    promise: 'Every location, same facts — hours, info, catalog.',
    priceLabel: 'Per-location pricing',
    billing: 'none',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
  {
    key: 'chain_silver',
    tierKey: null, // org-scope — bound to chain_professional via the package catalog
    scope: 'organization',
    displayName: 'Get Chain Silver',
    promise: 'Your catalog, brand & team — set once, everywhere.',
    priceLabel: 'Per-location pricing',
    billing: 'none',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
  {
    key: 'chain_gold',
    tierKey: null, // org-scope — bound to chain_enterprise via the package catalog
    scope: 'organization',
    displayName: 'Get Chain Gold',
    promise: 'Governance-grade control for bigger chains.',
    priceLabel: 'Per-location pricing',
    billing: 'none',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
  {
    key: 'franchised',
    tierKey: null, // org-scope (spec §2.4) — bound to the organization tier
    scope: 'organization',
    displayName: 'Get Franchised',
    promise: 'Your brand, licensed locations — the franchise umbrella.',
    priceLabel: 'Per-location pricing',
    billing: 'none',
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
  },
  {
    key: 'partner_certified',
    tierKey: null, // org-scope (AGENCY_ENGAGEMENT_SPEC §9.5.3) — agency org + hero tenant
    scope: 'organization',
    audience: 'partner',
    displayName: 'Partner Certification',
    promise: 'Run VisibleShelf for your merchant clients — wholesale pricing, your own portal.',
    priceLabel: 'Free — pilot program',
    billing: 'none',
    cta: { label: 'Start free certification', href: '/auth/signup?package=partner_certified' },
  },
];

/** Merchant-facing cards only — partner-audience packages never render on
 *  /features, the pricing matrix, PackageSelector, or the contact picker. */
export const MERCHANT_PACKAGES = PUBLIC_PACKAGES.filter((p) => p.audience !== 'partner');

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
  {
    key: 'shelf_boost',
    displayName: 'Shelf Boost',
    priceLabel: `From $${ADDON_PRICING.shelf_boost_7day}`,
    blurb: 'Put one product at the front of the shelves shoppers browse — your category shelf, your city shelf. Paid placement, clearly marked.',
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
    '5 product slots on the map',
    'Your own web address',
    'Hours & contact info',
    'Free business intel report on request',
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
  deposits: [
    'Everything in Get Seen',
    'Deposit checkout (Stripe)',
    'Reserve now, pay the rest at pickup',
    'Full payments & QR ordering on Get Sales',
  ],
  sales: [
    'Everything in Get Deposits',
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
  chain_bronze: [
    'Set hours once — every store gets them (holidays & special hours too)',
    'Products & categories sync across stores',
    'One dashboard for all your locations',
    'Each location runs its own storefront',
  ],
  chain_silver: [
    'Everything in Bronze',
    'Brand, profile & team sync across stores',
    'Shoppers search all your stores; checkout routes to the nearest stocked one',
    'Google Business Profile sync per location',
  ],
  chain_gold: [
    'Everything in Silver',
    'Governance controls & advanced propagation',
    'API access & dedicated account management',
    'Priority support for your whole chain',
  ],
  franchised: [
    'Brand book pushed to every location — lock, default or suggest per channel',
    'White-label portal under your brand',
    'Co-marketing with your operators',
    'Each location runs its own storefront & checkout',
    'Scopes on the same Bronze/Silver/Gold levers as Get Chain',
  ],
  // partner_certified is a program card (audience:'partner') — these bullets
  // never render on merchant surfaces; kept for type completeness.
  partner_certified: [
    'Partner portal for every client',
    'Wholesale pricing on every package',
    'Certification track + co-branded assets',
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
  { label: 'Directory listing & claim',        cells: { found: Y, established: Y, nearby: Y, seen: Y, deposits: Y, sales: Y, scale: Y, chain_bronze: Y, chain_silver: Y, chain_gold: Y, franchised: Y, partner_certified: N } },
  { label: 'Product slots',                    cells: { found: Y, established: Y, nearby: Y, seen: Y, deposits: Y, sales: Y, scale: Y, chain_bronze: Y, chain_silver: Y, chain_gold: Y, franchised: Y, partner_certified: N } }, // counts rendered per-tier by the modal
  { label: 'Products synced to Google',        cells: { found: N, established: N, nearby: Y, seen: Y, deposits: Y, sales: Y, scale: Y, chain_bronze: A, chain_silver: Y, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Designed storefront',              cells: { found: N, established: Y, nearby: N, seen: Y, deposits: Y, sales: Y, scale: Y, chain_bronze: A, chain_silver: A, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Editorial & immersive layouts',    cells: { found: N, established: Y, nearby: N, seen: A, deposits: A, sales: Y, scale: Y, chain_bronze: A, chain_silver: A, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Checkout (deposits & payments)',   cells: { found: N, established: N, nearby: N, seen: A, deposits: Y, sales: Y, scale: Y, chain_bronze: A, chain_silver: Y, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'QR ordering',                      cells: { found: N, established: N, nearby: N, seen: A, deposits: A, sales: Y, scale: Y, chain_bronze: A, chain_silver: Y, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Your own domain',                  cells: { found: N, established: N, nearby: A, seen: A, deposits: A, sales: A, scale: Y, chain_bronze: A, chain_silver: A, chain_gold: Y, franchised: A, partner_certified: Y } }, // get_agency grants storefront_domains_flexible
  { label: 'Google review management + AI',    cells: { found: N, established: N, nearby: A, seen: A, deposits: A, sales: A, scale: Y, chain_bronze: A, chain_silver: Y, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Social posting',                   cells: { found: N, established: N, nearby: N, seen: N, deposits: N, sales: Y, scale: Y, chain_bronze: A, chain_silver: Y, chain_gold: Y, franchised: A, partner_certified: N } },
  { label: 'Organization dashboard & locations', cells: { found: N, established: N, nearby: N, seen: N, deposits: N, sales: N, scale: N, chain_bronze: Y, chain_silver: Y, chain_gold: Y, franchised: Y, partner_certified: Y } },
  { label: 'Chain branding & propagation',       cells: { found: N, established: N, nearby: N, seen: N, deposits: N, sales: N, scale: N, chain_bronze: Y, chain_silver: Y, chain_gold: Y, franchised: Y, partner_certified: Y } },
  { label: 'Cross-location team & commerce',     cells: { found: N, established: N, nearby: N, seen: N, deposits: N, sales: N, scale: N, chain_bronze: Y, chain_silver: Y, chain_gold: Y, franchised: Y, partner_certified: Y } },
];

/** Slot counts per package — separate row render, not a bool cell. */
export const PACKAGE_SLOT_COUNTS: Record<PublicPackageKey, number> = {
  found: 5,
  established: 5,
  nearby: 75,
  seen: 200,
  deposits: 200, // storefront parity — deposit commerce rides the same catalog
  sales: 2000,
  scale: 2000,
  chain_bronze: 2000, // chain_starter org-wide budget (tier max_skus, witness)
  chain_silver: 5000, // chain_professional
  chain_gold: 7000, // chain_enterprise
  franchised: 2500, // org-wide budget (organizations_list.max_total_skus default) — per-location ceilings stay per-tier; S9 skips org-scope
  partner_certified: 5000, // Certified ceiling (§2.1a: max_total_skus=5000) — org-wide budget, S9 skips org-scope
};
