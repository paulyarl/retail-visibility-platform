/**
 * Subscription tier definitions and limits
 * Centralized tier configuration for the platform
 *
 * Trial wrappers (trial_*) provide full tier benefits during 14-day trial period.
 * expired_trial is a virtual tier for tenants who didn't convert after trial+grace period.
 *
 * Reconciled with shared/tier-contract.json (2026-12-11): names follow
 * `display_names`, prices follow `pricing`, and `maxSkus` follows the DB
 * witness (`max_skus`) — including the operator-decided triad ceilings
 * (presence 200 / discovery 75 / storefront 200, matrix §11 verdict 1).
 * Trial entries are DERIVED from their base tier so they cannot drift.
 */

import { DEFAULT_TIER } from './tiers/tier-defaults';

export type SubscriptionTier =
  | 'directory_presence' | 'google_only' | 'presence' | 'starter' | 'discovery' | 'storefront' | 'commitment' | 'ecommerce' | 'deposits' | 'omnichannel' | 'professional' | 'enterprise' | 'organization' | 'seed_preview' | 'chain_directory_presence' | 'chain_starter'
  | 'trial_google_only' | 'trial_directory_presence' | 'trial_presence' | 'trial_starter' | 'trial_discovery' | 'trial_storefront' | 'trial_commitment' | 'trial_ecommerce' | 'trial_deposits' | 'trial_omnichannel' | 'trial_professional' | 'trial_organization' | 'trial_enterprise' | 'trial_chain_starter' | 'trial_chain_directory_presence'
  | 'expired_trial';

export interface TierLimits {
  name: string;
  price: string;
  pricePerMonth: number;
  maxSkus: number;
  maxLocations: number;
  description: string;
  features: string[];
  color: string;
  isTrial?: boolean;
  isExpired?: boolean;
  trialTarget?: string;
}

// Trial duration constants
export const TRIAL_DURATION_DAYS = 14;
export const GRACE_DURATION_DAYS = 14;
export const TOTAL_TRIAL_DAYS = TRIAL_DURATION_DAYS + GRACE_DURATION_DAYS; // 30 days

// Trial-eligible tiers (can be wrapped in trial_*)
export const TRIAL_ELIGIBLE_TIERS = ['google_only', 'starter', 'discovery', 'commitment', 'storefront', 'deposits', 'chain_starter'] as const;
export type TrialEligibleTier = typeof TRIAL_ELIGIBLE_TIERS[number];

const BASE_TIERS: Record<Exclude<SubscriptionTier, `trial_${string}` | 'expired_trial'>, TierLimits> = {
  directory_presence: {
    name: 'Get Found',
    price: 'Free',
    pricePerMonth: 0,
    maxSkus: 5,
    maxLocations: 1,
    description: 'Lightweight directory listing for emerging local businesses',
    features: [
      '1 location',
      'Directory listing (classic layout)',
      'Hours, map, contact, QR sections',
      'SNAP/EBT badge when sourced',
      'No catalog, checkout, or advanced storefront',
      'Upgrade path to full tiers',
    ],
    color: 'bg-gray-100 text-gray-900',
  },
  google_only: {
    name: 'Google-Only',
    price: '$29/month',
    pricePerMonth: 29,
    maxSkus: 100,
    maxLocations: 1,
    description: 'Get discovered on Google',
    features: [
      '100 SKUs',
      'Google Shopping feeds',
      'Google Merchant Center sync',
      '512px QR codes',
      'Basic product pages',
      'Performance analytics',
      'No storefront',
    ],
    color: 'bg-green-100 text-green-900',
  },
  presence: {
    name: 'Storefront',
    price: '$29/month',
    pricePerMonth: 29,
    maxSkus: 200,
    maxLocations: 1,
    description: 'Deposit-based selling on your hosted storefront',
    features: [
      'Up to 200 SKUs',
      'Deposit checkout via Stripe',
      'Hosted on your platform subdomain',
      'Storefront surface for products and store info',
      'Directory listing chrome',
      'Upgrade to Storefront+ for the full catalog surface',
    ],
    color: 'bg-teal-100 text-teal-900',
  },
  starter: {
    name: 'Starter',
    price: '$29/month',
    pricePerMonth: 29,
    maxSkus: 250,
    maxLocations: 3,
    description: 'Core visibility and storefront for small retailers',
    features: [
      'Up to 3 locations',
      'Up to 250 SKUs per location',
      'Storefront with product catalog & search',
      'Directory listing',
      'Google Shopping feeds & Merchant Center sync',
      'Basic barcode scanner + manual entry',
      'Basic product enrichment',
      'QR codes & basic analytics',
    ],
    color: 'bg-blue-100 text-blue-900',
  },
  discovery: {
    name: 'Get Nearby',
    price: '$29/month',
    pricePerMonth: 29,
    maxSkus: 75,
    maxLocations: 1,
    description: 'Your products on Google — no checkout required',
    features: [
      'Up to 75 SKUs',
      'Products on Google Maps, Search, and Shopping',
      'Merchant Center feed sync',
      'Hosted on your platform subdomain',
      'Directory listing chrome',
      'Upgrade to add checkout and the full storefront',
    ],
    color: 'bg-purple-100 text-purple-900',
  },
  commitment: {
    name: 'Commitment',
    price: '$79/month',
    pricePerMonth: 79,
    maxSkus: 500,
    maxLocations: 2,
    description: 'Deposit-based commerce to drive foot traffic',
    features: [
      'Up to 2 locations',
      'Up to 500 SKUs per location',
      'Deposit-based checkout',
      'Store pickup & BOPIS',
      'Enhanced analytics',
      'Priority support',
    ],
    color: 'bg-green-100 text-green-900',
  },
  deposits: {
    name: 'Get Deposits',
    price: '$99/month',
    pricePerMonth: 99,
    maxSkus: 200,
    maxLocations: 1,
    description: 'Deposit checkout on your storefront — reserve now, pay the rest at pickup',
    features: [
      'Up to 200 SKUs',
      'Deposit checkout via Stripe',
      'Reserve-with-deposit orders',
      'Browsable hosted storefront on your subdomain',
      'Directory listing chrome',
      'Upgrade to add full payments and QR ordering',
    ],
    color: 'bg-cyan-100 text-cyan-900',
  },
  ecommerce: {
    name: 'E-commerce',
    price: '$99/month',
    pricePerMonth: 99,
    maxSkus: 1000,
    maxLocations: 3,
    description: 'Full online payment processing and delivery',
    features: [
      'Up to 3 locations',
      'Up to 1000 SKUs per location',
      'Full payment checkout',
      'Delivery & shipping',
      'Order management',
      'Enhanced analytics',
      'Priority support',
    ],
    color: 'bg-cyan-100 text-cyan-900',
  },
  omnichannel: {
    name: 'Get Sales',
    price: '$149/month',
    pricePerMonth: 149,
    maxSkus: 2000,
    maxLocations: 10,
    description: 'Multi-channel retail with flexible payment options',
    features: [
      'Up to 10 locations',
      'Up to 2000 SKUs per location',
      'Flexible payment (deposit or full)',
      'Delivery & shipping',
      'Advanced analytics',
      'API access',
      'Priority support',
    ],
    color: 'bg-indigo-100 text-indigo-900',
  },
  storefront: {
    name: 'Get Seen',
    price: '$49/month',
    pricePerMonth: 49,
    maxSkus: 200,
    maxLocations: 1,
    description: 'Browsable hosted storefront with POS integrations',
    features: [
      'Up to 1 location',
      'Up to 200 SKUs',
      'Browsable hosted storefront on your subdomain',
      'Clover + Square POS integration',
      'CSV import & Quick Start Wizard',
      'Add checkout anytime as an add-on',
      'Priority support',
    ],
    color: 'bg-purple-100 text-purple-900',
  },
  professional: {
    name: 'Get Scale',
    price: '$199/month',
    pricePerMonth: 199,
    maxSkus: 2000,
    maxLocations: 15,
    description: 'Professional retailers with advanced needs',
    features: [
      'Up to 15 locations',
      'Up to 2000 SKUs per location',
      'Advanced product discovery',
      'Enhanced analytics',
      'Priority support',
    ],
    color: 'bg-orange-100 text-orange-900',
  },
  // Free org rung for claimed directory chains — org-scope mirror of
  // directory_presence. Feature bag is the Get Found claim surface;
  // location/SKU numbers mirror the member-tenant envelope.
  chain_directory_presence: {
    name: 'Get Found Chain',
    price: 'Free',
    pricePerMonth: 0,
    maxSkus: 5,
    maxLocations: 5,
    description: 'Free organization rung for claimed directory chains',
    features: [
      'Up to 5 claimed locations',
      'Directory listings (classic layout)',
      'Hours, map, contact, QR sections',
      'Organization dashboard',
      'Upgrade path to Get Chain tiers',
    ],
    color: 'bg-gray-100 text-gray-900',
  },
  chain_starter: {
    name: 'Chain Starter',
    price: '$329/month',
    pricePerMonth: 329,
    maxSkus: 2000,
    maxLocations: 5,
    description: 'Multi-location chain management entry tier',
    features: [
      'Up to 2000 SKUs',
      'Chain branding & management',
      'Master catalog distribution',
      'Propagation to all locations',
      'Chain analytics dashboard',
    ],
    color: 'bg-green-100 text-green-900',
  },
  enterprise: {
    name: 'Enterprise',
    price: '$499/month',
    pricePerMonth: 499,
    maxSkus: 10000,
    maxLocations: 25,
    description: 'Full connector + AI automation (up to ~25 locations)',
    features: [
      'Up to 25 locations',
      'Up to 10000 SKUs per location',
      'Everything in Professional',
      'API access & custom integrations',
      'Advanced chain management with hero-location testing',
    ],
    color: 'bg-amber-100 text-amber-900',
  },
  organization: {
    name: 'Organization',
    price: 'Custom',
    pricePerMonth: 0,
    maxSkus: 5000,
    maxLocations: 2,
    description: 'For chains & multi-location organizations with 25+ locations',
    features: [
      'Everything in Enterprise',
      'Unlimited locations & SKUs (within technical limits)',
      'Full chain management & multi-type propagation',
      'Hero location & brand asset distribution',
      'Organization-level dashboard & analytics',
      'Organization-level billing',
      'Custom contracts & pricing',
    ],
    color: 'bg-emerald-100 text-emerald-900',
  },
  // Demo-only tier for seed-preview storefronts — never sold, kept out of
  // tier pickers and price maps. maxSkus = demo catalog size (DB witness: 20).
  seed_preview: {
    name: 'Seed Preview',
    price: '$0',
    pricePerMonth: 0,
    maxSkus: 20,
    maxLocations: 1,
    description: 'Demo preview tier — not for sale',
    features: ['Demo catalog (20 SKUs)', 'Preview storefront'],
    color: 'bg-gray-100 text-gray-500',
  },
};

/**
 * Trial wrappers — derived from their base tier so limits, features, and
 * names cannot drift from the canonical entry. `trialTarget` must agree with
 * shared/tier-contract.json → trial_map.canonical (tier-trial-map.test.ts).
 */
const TRIAL_DEFS: Array<{ key: `trial_${string}`; target: Exclude<SubscriptionTier, `trial_${string}` | 'expired_trial'>; border: string }> = [
  { key: 'trial_google_only', target: 'google_only', border: 'border-green-500' },
  { key: 'trial_directory_presence', target: 'directory_presence', border: 'border-gray-500' },
  { key: 'trial_presence', target: 'presence', border: 'border-teal-500' },
  { key: 'trial_starter', target: 'starter', border: 'border-blue-500' },
  { key: 'trial_discovery', target: 'discovery', border: 'border-purple-500' },
  { key: 'trial_storefront', target: 'storefront', border: 'border-purple-500' },
  { key: 'trial_commitment', target: 'commitment', border: 'border-green-500' },
  { key: 'trial_ecommerce', target: 'ecommerce', border: 'border-cyan-500' },
  { key: 'trial_deposits', target: 'deposits', border: 'border-cyan-500' },
  { key: 'trial_omnichannel', target: 'omnichannel', border: 'border-indigo-500' },
  { key: 'trial_professional', target: 'professional', border: 'border-orange-500' },
  { key: 'trial_organization', target: 'organization', border: 'border-emerald-500' },
  { key: 'trial_enterprise', target: 'enterprise', border: 'border-amber-500' },
  { key: 'trial_chain_starter', target: 'chain_starter', border: 'border-amber-500' },
  { key: 'trial_chain_directory_presence', target: 'chain_directory_presence', border: 'border-gray-500' },
];

const TRIAL_TIERS = Object.fromEntries(
  TRIAL_DEFS.map(({ key, target, border }) => {
    const base = BASE_TIERS[target];
    return [key, {
      ...base,
      name: `Trial: ${base.name}`,
      price: 'Free / 14-day',
      pricePerMonth: 0,
      color: `${base.color} border-2 ${border}`,
      isTrial: true,
      trialTarget: target,
    } satisfies TierLimits];
  }),
) as {
  [K in Extract<SubscriptionTier, `trial_${string}`>]: TierLimits
};

export const TIER_LIMITS: Record<SubscriptionTier, TierLimits> = {
  ...BASE_TIERS,
  ...TRIAL_TIERS,
  // Expired trial - invisible on public pages
  expired_trial: {
    name: 'Trial Expired',
    price: '$0',
    pricePerMonth: 0,
    maxSkus: 0,
    maxLocations: 0,
    description: 'Trial period ended - subscription required',
    features: [],
    color: 'bg-gray-100 text-gray-500',
    isExpired: true,
  },
};

/**
 * Get tier information
 */
export function getTierInfo(tier: SubscriptionTier | string | null | undefined): TierLimits {
  const normalizedTier = (tier?.toLowerCase() || DEFAULT_TIER) as SubscriptionTier;
  return TIER_LIMITS[normalizedTier] || TIER_LIMITS[DEFAULT_TIER];
}

/**
 * Check if a tier allows a certain number of SKUs
 */
export function canAddSKUs(tier: SubscriptionTier | string | null | undefined, currentCount: number, toAdd: number = 1): boolean {
  const tierInfo = getTierInfo(tier);
  if (tierInfo.maxSkus === Infinity) return true;
  return (currentCount + toAdd) <= tierInfo.maxSkus;
}

/**
 * Get SKU limit for a tier
 */
export function getSKULimit(tier: SubscriptionTier | string | null | undefined): number {
  return getTierInfo(tier).maxSkus;
}

/**
 * Check if upgrade is needed based on SKU count
 */
export function needsUpgrade(tier: SubscriptionTier | string | null | undefined, currentCount: number): boolean {
  const tierInfo = getTierInfo(tier);
  if (tierInfo.maxSkus === Infinity) return false;
  return currentCount >= tierInfo.maxSkus;
}

/**
 * Get recommended tier based on SKU count
 */
export function getRecommendedTier(skuCount: number): SubscriptionTier {
  if (skuCount <= 75) return 'discovery';
  if (skuCount <= 200) return 'storefront';
  if (skuCount <= 500) return 'commitment';
  if (skuCount <= 2000) return 'professional';
  if (skuCount <= 10000) return 'enterprise';
  return 'organization';
}
