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
 */

import { TIER_PRICING } from './tier-features';

/**
 * Add-on prices (dollars) — mirror of the `bsaas_catalog` price_cents rows
 * created by the pivot migration. Single source on the web side; the DB
 * witness leg asserts catalog↔this map once the migration lands.
 */
export const ADDON_PRICING = {
  launch_pack: 299, // one-time
  managed_plus: 99, // monthly (+$29/location rule lives in the SKU)
  established_storefront: 249, // one-time
  established_storefront_annual: 99, // yearly
  custom_domain_addon: 10, // monthly (D9 — Get Seen add-on; included in Get Sales)
} as const;

export type PublicPackageKey = 'found' | 'established' | 'nearby' | 'seen' | 'sales' | 'scale';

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
    cta: { label: 'Talk to us', href: '/contact-sales' },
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
    blurb: 'Your storefront on your own domain — verified and secured by the platform.',
  },
  {
    key: 'multi_location',
    displayName: 'Multi-Location',
    priceLabel: 'Per location',
    blurb: 'Org baseline + per-location upgrades, consolidated analytics, brand control.',
  },
] as const;

export function publicPackage(key: PublicPackageKey): PublicPackage {
  return PUBLIC_PACKAGES.find((p) => p.key === key)!;
}
