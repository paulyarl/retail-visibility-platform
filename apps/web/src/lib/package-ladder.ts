/**
 * Published package ladder (renamed from presence-modes.ts in the pivot
 * alignment sweep — the V3.1 Entry Presence triad it was named for was
 * retired in pivot D1) — shared copy for the claim success screen
 * (`DirectoryClaimClient` → ClaimUpgradeTeaser) and the dashboard handoff
 * (`TierUpgradeCard`). One copy source keeps both surfaces aligned with the
 * claim handoff spec (docs/LocalBiz/directory_presence_claim_handoff_spec.md)
 * and the merchant-communication pivot (D1 — the Entry Presence triad was
 * retired; presence/commitment/ecommerce demoted to inactive-legacy).
 */
import type { UpgradeSolution, UpgradeTierOption } from '@/services/DirectoryPresenceUpgradeService';

// Static fallback — renders only when no live upgrade options are available
// (accept-response embed absent and no authenticated refresh). Prices are
// launch-locked but DB-adjustable — render as "from $X/mo" (spec §2 caveat).
// Mirrors GATEWAY_PACKAGE_RUNGS in DirectoryPresenceUpgradeOptionsService.
export const FALLBACK_PACKAGE_RUNGS: UpgradeTierOption[] = [
  {
    tierKey: 'discovery',
    name: 'Get Nearby',
    displayName: 'Get Nearby',
    description: null,
    priceMonthly: 29,
    priceAnnual: 348,
    sortOrder: 20,
    billingType: 'subscription',
    surfaceKey: 'google',
    tagline: 'Put your products on Google',
    isPrimary: false,
    newFeatures: [],
  },
  {
    tierKey: 'storefront',
    name: 'Get Seen',
    displayName: 'Get Seen',
    description: null,
    priceMonthly: 49,
    priceAnnual: 588,
    sortOrder: 30,
    billingType: 'subscription',
    surfaceKey: 'platform',
    tagline: 'A designed storefront that shows your work',
    isPrimary: true,
    newFeatures: [],
  },
  {
    tierKey: 'deposits',
    name: 'Get Deposits',
    displayName: 'Get Deposits',
    description: null,
    priceMonthly: 99,
    priceAnnual: 1188,
    sortOrder: 40,
    billingType: 'subscription',
    surfaceKey: 'deposits',
    tagline: 'Take deposits without the full checkout',
    isPrimary: false,
    newFeatures: [],
  },
  {
    tierKey: 'omnichannel',
    name: 'Get Sales',
    displayName: 'Get Sales',
    description: null,
    priceMonthly: 149,
    priceAnnual: 1788,
    sortOrder: 60,
    billingType: 'subscription',
    surfaceKey: 'commerce',
    tagline: 'Sell with deposit checkout and pickup',
    isPrimary: false,
    newFeatures: [],
  },
  {
    tierKey: 'professional',
    name: 'Get Scale',
    displayName: 'Get Scale',
    description: null,
    priceMonthly: 199,
    priceAnnual: 2388,
    sortOrder: 70,
    billingType: 'subscription',
    surfaceKey: 'scale',
    tagline: 'Every tool, all included',
    isPrimary: false,
    newFeatures: [],
  },
];

// Curated per-package upgrade copy — must stay within each tier's actual
// feature set (copy accuracy rules; reputation claims are GBP-scoped —
// gbp_directory_reviews / gbp_ai_response — not the five-platform suite).
export const PACKAGE_UNLOCK_COPY: Record<string, string> = {
  discovery:
    'Your products on Google — Merchant Center feed, Shopping and local inventory visibility, hosted at your VisibleShelf address.',
  storefront:
    'A designed storefront on your Visible Shelf address — gallery, hours and your browsable catalog. Checkout, custom domain and review management are à-la-carte add-ons.',
  deposits:
    'Deposit checkout on your storefront — shoppers reserve with a deposit and settle the rest at pickup. Full payments, QR ordering and delivery stay on Get Sales.',
  omnichannel:
    'Deposit checkout, full online payment, QR ordering and pickup — works with your register (Clover, Square, NRS).',
  professional:
    'Every tool included — your own domain, Google review management, social posting and full design flexibility.',
};

// Connect-state copy — the state gate (CONNECT_LADDER_COPY_SPEC §5).
// State A is the claim moment: a freshly claimed seed has no inventory
// (unclaimed seed products are forced inactive, migration 319), so the claim
// screen is always State A and needs no connection signal. State B renders
// only where a connection state is actually known.
export const CONNECT_GATE_COPY = {
  stateA: {
    heading: 'Your page is live.',
    body: 'Connect your inventory and it fills in — your products, prices and stock, on the page you now control.',
    cta: 'Connect your inventory',
    secondary: 'See what else is possible',
  },
  stateB: {
    heading: 'Your inventory is connected.',
    body: 'Your products are on your page. Next: put them in front of people searching nearby.',
    cta: 'Put your products on Google',
    secondary: 'See all options',
  },
} as const;

// The one sentence that makes the package row read as destinations reached
// through one step, rather than unrelated purchases. ("Get Established" is
// the deliberate exception — the design grant needs no catalog; it is a
// one-time card, not a package rung.)
export const CONNECT_CONNECTIVE_LINE = 'Every paid package starts with connecting your inventory.';

// The assembled-start expectation (TENANT_PACKAGE_TEMPLATE_SPEC §6.4) —
// package templates make day-one state a tested invariant (S1–S9), so copy
// may promise it outright. The sample catalog is scaffolding and must stay
// labeled as such; connecting real inventory replaces it — the connect
// ladder remains the causal spine.
export const ASSEMBLED_START_LINE =
  'Whichever package you pick, it arrives configured — a labeled sample shelf shows how your store looks live, and your real catalog replaces the samples the moment you connect.';

// Register-level solutions advertised alongside the packages — mirrors
// GATEWAY_UPGRADE_SOLUTIONS in DirectoryPresenceUpgradeOptionsService (the
// API module isn't importable from web, so edit both). Sold as merchant
// outcomes; the capability itself is tier/flag-gated in the capability
// layer, so every package can carry these as add-ons.
export const GATEWAY_UPGRADE_SOLUTIONS: UpgradeSolution[] = [
  { key: 'clover_pos', label: 'Clover register', tagline: 'Sync your real catalog from the register you already run' },
  { key: 'square_pos', label: 'Square register', tagline: 'Same catalog sync if your register is Square' },
];

// The à-la-carte add-on catalog (NRS "Premium Feature Add-Ons" parity) —
// every entry is a real capability surface, sold as an outcome, not a tier
// feature. Add new entries here; the strip renders on the claim teaser,
// the upgrade page, and the public features triad.
export const PACKAGE_ADDONS: UpgradeSolution[] = [
  { key: 'clover_pos', label: 'Clover register', tagline: 'Sync your real catalog from the register you already run' },
  { key: 'square_pos', label: 'Square register', tagline: 'Same catalog sync if your register is Square' },
  { key: 'nrs_pos', label: 'NRS Pricebook', tagline: 'Upload your NRS pricebook export — catalog and stock stay in sync' },
  { key: 'gbp_sync', label: 'Google listing', tagline: 'Hours, photos & reviews synced to Google' },
  { key: 'gmc_feed', label: 'Google Shopping feed', tagline: 'Products on Search, Shopping & Maps' },
  { key: 'reviews', label: 'Review management', tagline: 'Monitor and respond to customer reviews' },
  { key: 'coupons', label: 'Coupons & QR deals', tagline: 'Print-ready offers that track redemptions' },
  { key: 'flyers', label: 'Weekly flyer', tagline: 'Publish specials as a shareable flyer' },
  { key: 'social', label: 'Social posting', tagline: 'Post products and specials to social channels' },
  { key: 'shelf_boost', label: 'Shelf Boost', tagline: 'Put a product at the front of the public shelves shoppers browse' },
];

// Workspace path where each solution is connected — appended to
// /t/{tenantId} to deep-link the benefit (claim teaser, upgrade page).
export const SOLUTION_SETTINGS_PATH: Record<string, string> = {
  clover_pos: '/settings/integrations/clover',
  square_pos: '/settings/integrations',
  nrs_pos: '/settings/integrations/google',
  gbp_sync: '/settings/integrations/google',
  gmc_feed: '/settings/integrations/google',
  flyers: '/settings/flyers',
  shelf_boost: '/settings/featured-store',
};

/** Primary (recommended) package first — mirrors the upgrade page's gateway sort. */
export function sortPackageRungs(rungs: UpgradeTierOption[]): UpgradeTierOption[] {
  return [...rungs].sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0));
}
