/**
 * Chain/Organization pricing tiers
 * For multi-location businesses, chains, and organizations
 */

export type ChainTier = 'chain_directory_presence' | 'chain_starter' | 'chain_professional' | 'chain_enterprise';

export interface ChainTierLimits {
  name: string;
  description?: string;
  price: string;
  pricePerMonth: number;
  maxLocations: number;
  maxTotalSKUs: number;
  maxSkus?: number; // Alias for maxTotalSKUs for compatibility
  features: string[];
  color: string;
}

export const CHAIN_TIERS: Record<ChainTier, ChainTierLimits> = {
  // Free org rung for claimed directory chains — org-scope mirror of
  // directory_presence (the Get Found gateway). Not a public purchase rung;
  // it exists so a claimed chain's org doesn't land on the paid Bronze floor.
  chain_directory_presence: {
    name: 'Get Found Chain',
    description: 'Claimed directory chain — free org shell',
    price: 'Free',
    pricePerMonth: 0,
    maxLocations: 5,
    maxTotalSKUs: 5,
    maxSkus: 5,
    features: [
      'Up to 5 claimed locations',
      'Directory listings (classic layout)',
      'Hours, map, contact, QR sections',
      'Organization dashboard',
      'Upgrade path to Get Chain tiers',
    ],
    color: 'bg-gray-100 text-gray-800',
  },
  // Org package realignment (docs/ORG_PACKAGE_REALIGNMENT_SPEC.md): display
  // names are the metal rungs; numbers mirror subscription_tiers_list
  // (migration 444 — caps are data, copy stays number-free elsewhere).
  chain_starter: {
    name: 'Get Chain Bronze',
    description: 'Every location, same facts — hours, info, catalog',
    price: '$499/month',
    pricePerMonth: 499,
    maxLocations: 5,
    maxTotalSKUs: 2000,
    maxSkus: 2000,
    features: [
      'Up to 5 locations',
      '2,000 SKUs shared across all locations',
      'Professional features for all locations',
      'Hours & business info sync across stores',
      'Centralized billing',
      'Shared SKU pool',
      'Multi-location management',
    ],
    color: 'bg-amber-100 text-amber-800',
  },
  chain_professional: {
    name: 'Get Chain Silver',
    description: 'Your catalog, brand & team — set once, everywhere',
    price: '$599.99/month',
    pricePerMonth: 599.99,
    maxLocations: 10,
    maxTotalSKUs: 5000,
    maxSkus: 5000,
    features: [
      'Up to 10 locations',
      '5,000 SKUs shared across all locations',
      'Professional features for all locations',
      'Catalog, brand & team sync across stores',
      'Google Business Profile sync per location',
      'Centralized billing',
      'Shared SKU pool',
      'Multi-location management',
      'Priority support',
    ],
    color: 'bg-slate-100 text-slate-800',
  },
  chain_enterprise: {
    name: 'Get Chain Gold',
    description: 'Governance-grade control for bigger chains',
    price: '$999.99/month',
    pricePerMonth: 999.99,
    maxLocations: 25,
    maxTotalSKUs: 7000,
    maxSkus: 7000,
    features: [
      'Up to 25 locations',
      '7,000 SKUs shared across all locations',
      'Enterprise features for all locations',
      'Governance controls & advanced propagation',
      'White-label options',
      'Centralized billing',
      'Shared SKU pool',
      'Multi-location management',
      'Dedicated account manager',
      'Custom integrations',
      'SLA guarantee',
    ],
    color: 'bg-yellow-100 text-yellow-800',
  },
};

/**
 * Get effective tier for a tenant
 * If tenant is part of an organization, use org tier
 * Otherwise use tenant's own tier
 */
export function getEffectiveTier(tenant: {
  subscriptionTier?: string;
  organization?: {
    subscriptionTier?: string;
  } | null;
}): string {
  if (tenant.organization?.subscriptionTier) {
    // Part of chain - use org tier
    return tenant.organization.subscriptionTier;
  }
  // Standalone - use own tier
  return tenant.subscriptionTier || 'trial';
}

/**
 * Check if a tier is a chain tier
 */
export function isChainTier(tier: string): tier is ChainTier {
  return tier.startsWith('chain_');
}

/**
 * Get chain tier limits
 */
export function getChainTierLimits(tier: ChainTier): ChainTierLimits {
  return CHAIN_TIERS[tier];
}

/**
 * Calculate total SKUs used across all locations in a chain
 */
export function calculateChainSKUUsage(locations: Array<{ _count: { items: number } }>): number {
  return locations.reduce((total, location) => total + location._count.items, 0);
}

/**
 * Pricing comparison: Individual vs Chain
 */
export function calculateSavings(numLocations: number, individualTier: 'starter' | 'professional' | 'enterprise'): {
  individualCost: number;
  chainCost: number;
  savings: number;
  savingsPercent: number;
  recommendedChainTier: ChainTier;
} {
  const individualPrices = {
    starter: 49,
    professional: 149,
    enterprise: 299, // updated price
  };

  const individualCost = numLocations * individualPrices[individualTier];

  // Recommend chain tier based on number of locations (migration 444 caps)
  let recommendedChainTier: ChainTier;
  if (numLocations <= 5) {
    recommendedChainTier = 'chain_starter';
  } else if (numLocations <= 10) {
    recommendedChainTier = 'chain_professional';
  } else {
    recommendedChainTier = 'chain_enterprise';
  }

  const chainCost = CHAIN_TIERS[recommendedChainTier].pricePerMonth;
  const savings = individualCost - chainCost;
  const savingsPercent = Math.round((savings / individualCost) * 100);

  return {
    individualCost,
    chainCost,
    savings,
    savingsPercent,
    recommendedChainTier,
  };
}
