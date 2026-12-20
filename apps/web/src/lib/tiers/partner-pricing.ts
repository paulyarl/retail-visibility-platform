/**
 * PARTNER_PUBLIC_PRICING — agency wholesale display mirror
 * (AGENCY_ENGAGEMENT_SPEC §4.1).
 *
 * Derivation rule: wholesale ≈ 60% of public list (~40% agency discount),
 * snapped to the x9 marketing grid — that is exactly what reproduces the
 * spec's table (29→19, 49→29, 149→89, 199→119). NEVER hand-type dollar
 * literals: every number here computes from TIER_PRICING / ADDON_PRICING so
 * a public reprice cannot silently strand the partner price page.
 *
 * This file is a DISPLAY mirror for /partner/*. The billing truth lives in
 * the ledgers (§9.4), which read subscription_tiers_list.price_monthly +
 * bsaas_catalog.price_cents server-side — a contract test should assert
 * parity so the two cannot drift.
 *
 * NOTE: chain/organization/agency prices are provisional placeholders
 * pending the pre-ship repricing pass (spec decision D10).
 */

import { TIER_PRICING } from './tier-features';
import { ADDON_PRICING } from './public-pricing';

/** ~40% agency discount on public list. */
export const PARTNER_WHOLESALE_RATE = 0.6;

/** Snap a computed price to the x9 marketing grid (…, 9, 19, 29, …). */
function snap9(value: number): number {
  return Math.max(0, Math.round((value - 9) / 10) * 10 + 9);
}

/** Wholesale price for a public list price — §4.1 derivation. */
export function partnerWholesale(listPrice: number): number {
  if (listPrice <= 0) return 0;
  return snap9(listPrice * PARTNER_WHOLESALE_RATE);
}

export interface PartnerPriceRow {
  key: string;
  label: string;
  /** Public list price (derived), USD. */
  list: number;
  /** Agency wholesale price (derived), USD. */
  wholesale: number;
  /** Billing cadence for display. */
  unit: 'once' | 'mo' | 'yr' | 'loc-mo';
  /** Suggested retail band low end (list) — agencies sell service at list-or-above (§4.1 transparency rule). */
  retailFrom: number;
}

/** Client capability packages — §4.1 mapping table. */
export const PARTNER_PACKAGES: PartnerPriceRow[] = [
  { key: 'found', label: 'Get Found', list: 0, wholesale: 0, unit: 'mo', retailFrom: 0 },
  {
    key: 'established',
    label: 'Get Established',
    list: ADDON_PRICING.established_storefront,
    wholesale: partnerWholesale(ADDON_PRICING.established_storefront),
    unit: 'once',
    retailFrom: ADDON_PRICING.established_storefront,
  },
  {
    key: 'established_care',
    label: 'Site Care (established)',
    list: ADDON_PRICING.established_storefront_annual,
    wholesale: partnerWholesale(ADDON_PRICING.established_storefront_annual),
    unit: 'yr',
    retailFrom: ADDON_PRICING.established_storefront_annual,
  },
  {
    key: 'nearby',
    label: 'Get Nearby',
    list: TIER_PRICING.discovery,
    wholesale: partnerWholesale(TIER_PRICING.discovery),
    unit: 'mo',
    retailFrom: TIER_PRICING.discovery,
  },
  {
    key: 'seen',
    label: 'Get Seen',
    list: TIER_PRICING.storefront,
    wholesale: partnerWholesale(TIER_PRICING.storefront),
    unit: 'mo',
    retailFrom: TIER_PRICING.storefront,
  },
  {
    key: 'deposits',
    label: 'Get Deposits',
    list: TIER_PRICING.deposits,
    wholesale: partnerWholesale(TIER_PRICING.deposits),
    unit: 'mo',
    retailFrom: TIER_PRICING.deposits,
  },
  {
    key: 'sales',
    label: 'Get Sales',
    list: TIER_PRICING.omnichannel,
    wholesale: partnerWholesale(TIER_PRICING.omnichannel),
    unit: 'mo',
    retailFrom: TIER_PRICING.omnichannel,
  },
  {
    key: 'scale',
    label: 'Get Scale',
    list: TIER_PRICING.professional,
    wholesale: partnerWholesale(TIER_PRICING.professional),
    unit: 'mo',
    retailFrom: TIER_PRICING.professional,
  },
  {
    key: 'launch_pack',
    label: 'Launch Pack',
    list: ADDON_PRICING.launch_pack,
    wholesale: partnerWholesale(ADDON_PRICING.launch_pack),
    unit: 'once',
    retailFrom: ADDON_PRICING.launch_pack,
  },
  {
    key: 'managed_plus',
    label: 'Managed+',
    list: ADDON_PRICING.managed_plus,
    wholesale: partnerWholesale(ADDON_PRICING.managed_plus),
    unit: 'mo',
    retailFrom: ADDON_PRICING.managed_plus,
  },
  {
    key: 'managed_plus_location',
    label: 'Managed+ per extra location',
    list: ADDON_PRICING.managed_plus_location,
    wholesale: partnerWholesale(ADDON_PRICING.managed_plus_location),
    unit: 'loc-mo',
    retailFrom: ADDON_PRICING.managed_plus_location,
  },
];

/** Partnership levels (§2.1) — the program itself is free; levels gate surface, not price. */
export const PARTNER_TIERS = [
  {
    key: 'certified',
    name: 'Certified',
    entry: 'Free certification, about 9 hours',
    gets: 'Wholesale about 40% below list — keep the margin. 20% year-one revenue share when we bill your client.',
    bullets: [
      'Partner portal: roster, grants, billing, progress',
      'Co-branded assets and consent tooling',
      'Full client feature set — Get Found through Get Sales',
    ],
  },
  {
    key: 'growth',
    name: 'Growth',
    entry: '10+ clients live, $2k+ monthly client billings',
    gets: 'Dedicated partner manager, joint planning, and a co-marketing budget. 25% year-one revenue share.',
    bullets: [
      'Everything in Certified',
      'Dedicated partner manager + joint GTM planning',
      'Co-marketing budget',
    ],
  },
  {
    key: 'strategic',
    name: 'Strategic',
    entry: '25+ clients live, $6k+ monthly client billings',
    gets: 'White-label path, executive sponsor, and revenue share on upsells. 30% year-one revenue share.',
    bullets: [
      'Everything in Growth',
      'White-label path: your brand, your domain',
      'Executive sponsor + revenue share on upsells',
    ],
  },
] as const;

/** Revenue-share rungs for platform-billed clients (§2.1) — year-1 vs renewal. */
export const PARTNER_REVSHARE = {
  certified: { year1: 20, renewal: 15 },
  growth: { year1: 25, renewal: 20 },
  strategic: { year1: 30, renewal: 25 },
} as const;
