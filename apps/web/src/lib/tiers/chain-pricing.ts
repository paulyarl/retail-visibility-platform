/**
 * Chain Pricing Structure
 * Org package realignment (docs/ORG_PACKAGE_REALIGNMENT_SPEC.md): three metal
 * rungs — one bound package per chain_* tier. Pricing is scoped per location
 * (Talk to us, same as the public cards); location caps are data —
 * subscription_tiers_list.max_locations (migration 444) — copy stays
 * number-free except where a cap renders from the rung itself.
 */

export interface ChainTier {
  name: string;
  tierKey: 'chain_starter' | 'chain_professional' | 'chain_enterprise';
  priceLabel: string;
  tagline: string;
  description: string;
  features: string[];
  cta: { label: string; href: string };
  popular: boolean;
  badge: string;
  color: string;
  maxLocations: number;
}

export const CHAIN_TIERS: ChainTier[] = [
  {
    name: 'Get Chain Bronze',
    tierKey: 'chain_starter',
    priceLabel: 'Per-location pricing',
    tagline: 'Sync the facts',
    description: 'Every location, same facts — hours, info, catalog.',
    features: [
      'Set hours once — every store gets them (holidays & special hours too)',
      'Products & categories sync across stores',
      'One dashboard for all your locations',
      'Each location runs its own storefront',
    ],
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
    popular: false,
    badge: 'BRONZE',
    color: 'from-amber-500 to-orange-600',
    maxLocations: 5,
  },
  {
    name: 'Get Chain Silver',
    tierKey: 'chain_professional',
    priceLabel: 'Per-location pricing',
    tagline: 'Sync the catalog',
    description: 'Your catalog, brand & team — set once, everywhere.',
    features: [
      'Everything in Bronze',
      'Brand, profile & team sync across stores',
      'Shoppers search all your stores; checkout routes to the nearest stocked one',
      'Google Business Profile sync per location',
    ],
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
    popular: true,
    badge: 'SILVER',
    color: 'from-slate-500 to-gray-600',
    maxLocations: 10,
  },
  {
    name: 'Get Chain Gold',
    tierKey: 'chain_enterprise',
    priceLabel: 'Per-location pricing',
    tagline: 'Sync & govern',
    description: 'Governance-grade control for bigger chains.',
    features: [
      'Everything in Silver',
      'Governance controls & advanced propagation',
      'API access & dedicated account management',
      'Priority support for your whole chain',
    ],
    cta: { label: 'Talk to us', href: '/contact?topic=sales' },
    popular: false,
    badge: 'GOLD',
    color: 'from-yellow-500 to-amber-600',
    maxLocations: 25,
  },
];

// Helper functions
export function getChainTierByName(name: string): ChainTier | undefined {
  return CHAIN_TIERS.find(tier => tier.name.toLowerCase().includes(name.toLowerCase()));
}

/** The rung whose cap fits the location count — null when past Gold
 *  (bigger systems are a franchise/organization conversation). */
export function getChainTierForLocationCount(locationCount: number): ChainTier | undefined {
  return CHAIN_TIERS.find(tier => locationCount <= tier.maxLocations);
}

export function getChainTiersByLocationCount(locationCount: number): ChainTier[] {
  return CHAIN_TIERS.filter(tier => locationCount <= tier.maxLocations);
}

// Chain benefits over individual subscriptions
export const CHAIN_BENEFITS = [
  {
    title: 'Set Once, Everywhere',
    description: 'Change hours, catalog or branding once — every location inherits it',
    icon: '⚡'
  },
  {
    title: 'Centralized Management',
    description: 'Manage all locations from one dashboard',
    icon: '🎛️'
  },
  {
    title: 'Consistent Branding',
    description: 'Ensure brand consistency across all locations',
    icon: '🎨'
  },
  {
    title: 'New Locations Start Configured',
    description: 'Propagation, not copy-paste — a new store inherits the whole setup',
    icon: '📍'
  },
  {
    title: 'Cross-Location Shopping',
    description: 'Shoppers search all your stores; orders route to the nearest stocked one',
    icon: '🔍'
  },
  {
    title: 'Franchise-Ready Levers',
    description: 'Franchise systems scope on the same metal rungs — plus white-label & policy modes',
    icon: '🏢'
  }
];
