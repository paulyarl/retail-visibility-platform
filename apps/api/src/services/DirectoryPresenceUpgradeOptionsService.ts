/**
 * DirectoryPresenceUpgradeOptionsService — shared builder for tenant
 * upgrade-option payloads (gateway package rungs, post-pivot).
 *
 * Used by:
 *   - GET /api/tenant/:tenantId/upgrade/options  (directory-presence-upgrade.ts)
 *   - POST /api/public/directory/claim/:token/accept (DirectoryClaimService.acceptClaim)
 *
 * Extracted from the upgrade-options route so the claim accept response can
 * embed the gateway upgrade preview: the claimant authenticates with a
 * customer JWT and has no platform (Auth0) session, so the claim success
 * screen cannot call the authenticated upgrade-options endpoint itself
 * (docs/LocalBiz/directory_presence_claim_handoff_spec.md — Data source).
 */
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { surfacePolicyService } from './SurfacePolicyService';

/**
 * Merchant-pivot package metadata (formerly ENTRY_PRESENCE_MODES / the V3.1
 * Entry Presence triad — retired in pivot D1).
 * When a gateway tenant asks for upgrade options, these are the published
 * subscription rungs (merchant-communication pivot D1) returned with
 * surface labels so the frontend renders the same packages as marketing.
 * "Get Established" is intentionally absent — it is a BSaaS design grant on
 * the free tier, not a subscription_tiers_list row (D5).
 */
const GATEWAY_PACKAGE_RUNGS: Record<string, { surfaceKey: string; surface: string; tagline: string; primary: boolean }> = {
  discovery:    { surfaceKey: 'google',   surface: 'Google Search, Shopping, and Maps',          tagline: 'Put your products on Google',                        primary: false },
  storefront:   { surfaceKey: 'platform', surface: 'Visible Shelf storefront',           tagline: 'A designed storefront that shows your work',         primary: true  },
  deposits:     { surfaceKey: 'deposits', surface: 'Storefront + deposit checkout', tagline: 'Take deposits without the full checkout',            primary: false },
  omnichannel:  { surfaceKey: 'commerce', surface: 'Storefront + checkout',         tagline: 'Sell with deposit checkout and pickup',              primary: false },
  professional: { surfaceKey: 'scale',    surface: 'Everything included',           tagline: 'Every tool, all included',                           primary: false },
};

/**
 * The published merchant ladder (pivot D1) — the only tiers a merchant can
 * self-serve purchase. Anything above Get Scale is the Get Franchised
 * org-scope package: sales-assisted ("Talk to us"), never a Stripe checkout.
 * Org/chain tiers and seed_preview are never upgrade *targets* and never
 * receive merchant-rung options.
 */
const PUBLISHED_PACKAGE_TIERS = ['discovery', 'storefront', 'deposits', 'omnichannel', 'professional'] as const;
const NON_LADDER_TIER = /^(chain_|seed_preview|organization$|enterprise$)/;

/** trial_X → X (canonical `trial_<base>` → `<base>` convention). */
function baseTierOf(tierKey: string): string {
  return tierKey.startsWith('trial_') ? tierKey.slice('trial_'.length) : tierKey;
}

/**
 * Register-level solutions advertised alongside the package rungs.
 * Sold as merchant outcomes ("keep the POS you already run"), not tier
 * features — the actual capability is tier/flag-gated in the capability
 * layer (integration_clover / integration_square, payment-gateway flags),
 * so every rung can carry these as add-ons. Mirrored by GATEWAY_UPGRADE_SOLUTIONS
 * in apps/web/src/lib/package-ladder.ts — the API module isn't importable
 * from web, so edit both.
 */
const GATEWAY_UPGRADE_SOLUTIONS: UpgradeSolutionDto[] = [
  { key: 'clover_pos', label: 'Clover register', tagline: 'Sync your real catalog from the register you already run' },
  { key: 'square_pos', label: 'Square register', tagline: 'Same catalog sync if your register is Square' },
];

export interface UpgradeSolutionDto {
  key: string;
  label: string;
  tagline: string;
}

export interface UpgradeTierOptionDto {
  tierKey: string;
  name: string;
  displayName: string;
  description: string | null;
  priceMonthly: number;
  priceAnnual: number;
  sortOrder: number;
  billingType: string;
  // Surface metadata (present for gateway upgrades only) — `surfaceKey`
  // is the machine key, `surface` the display label. Renamed from `mode`
  // in the pivot alignment: pivot §4.3 reserves "mode" for how a merchant
  // pays (free/subscription/one-time/assisted); this field carries surface
  // semantics (what the merchant wants).
  surfaceKey?: string;
  surface?: string;
  tagline?: string;
  isPrimary: boolean;
  newFeatures: { featureKey: string; featureName: string }[];
}

export interface UpgradeOptionsPayload {
  currentTier: {
    tierKey: string;
    name: string;
    displayName: string;
    description: string | null;
    priceMonthly: number;
  } | null;
  // When true, frontend renders a package-rung picker instead of a ladder
  isGatewayUpgrade: boolean;
  upgradeOptions: UpgradeTierOptionDto[];
  // Merchant-readable solutions available on every option as add-ons
  // (POS sync etc.) — populated on gateway upgrades, [] otherwise.
  solutions: UpgradeSolutionDto[];
  // Get Established — the one-time design set (D5, BSaaS `established_storefront`).
  // Gateway-only: on paid rungs the storefront keys are already in-tier.
  // Null when already purchased or the catalog row is inactive.
  establishedOffer?: {
    featureKey: string;
    name: string;
    priceCents: number;
    billingCycle: string;
  } | null;
  // §3.1/§3.2 — the surface-policy readout, so the upgrade screen can show
  // honest eligibility on regulated catalogs (Google surfaces vetoed,
  // reserve-pickup still available). Null on resolution failure.
  surfacePolicy?: import('./SurfacePolicyService').SurfacePolicyReadout | null;
}

/**
 * Build the upgrade-options payload for a tenant.
 *
 * Gateway tenants (directory_presence) get the published package rungs
 * (discovery / storefront / omnichannel / professional) with mode
 * metadata; everyone else gets the flat sort_order ladder. Never throws —
 * returns an empty payload when the tenant or its tier row is missing.
 */
export async function buildTenantUpgradeOptions(tenantId: string): Promise<UpgradeOptionsPayload> {
  const empty: UpgradeOptionsPayload = { currentTier: null, isGatewayUpgrade: false, upgradeOptions: [], solutions: [] };

  const tenant = await prisma.tenants.findUnique({
    where: { id: tenantId },
    select: { subscription_tier: true },
  });
  const currentTierKey = tenant?.subscription_tier;
  if (!currentTierKey) return empty;

  const currentTier = await prisma.subscription_tiers_list.findUnique({
    where: { tier_key: currentTierKey },
    select: {
      id: true,
      tier_key: true,
      name: true,
      display_name: true,
      description: true,
      price_monthly: true,
      sort_order: true,
    },
  });
  if (!currentTier) return empty;

  const currentFeatures = await prisma.tier_features_list.findMany({
    where: { tier_id: currentTier.id, is_enabled: true },
    select: { feature_key: true },
  });
  const currentFeatureKeys = new Set(currentFeatures.map((f) => f.feature_key));

  // Gateway special-case — when the current tier is directory_presence (the
  // free gateway) or expired_trial (pivot: expired trials revert to the free
  // read-only baseline), return the published package rungs with surface
  // labels, not a flat sort_order ladder (merchant-communication pivot: the
  // Entry Presence triad was retired — presence/commitment/ecommerce demoted).
  const isGateway = currentTierKey === 'directory_presence' || currentTierKey === 'expired_trial';
  const isTrial = currentTierKey.startsWith('trial_');

  let upgradeTiers: {
    id: string;
    tier_key: string;
    name: string;
    display_name: string;
    description: string | null;
    price_monthly: Prisma.Decimal;
    sort_order: number;
    billing_type: string;
  }[];
  if (isGateway) {
    // Gateway: return exactly the four published package rungs
    upgradeTiers = await prisma.subscription_tiers_list.findMany({
      where: {
        is_active: true,
        tier_key: { in: [...PUBLISHED_PACKAGE_TIERS] },
      },
      orderBy: { sort_order: 'asc' },
      select: {
        id: true,
        tier_key: true,
        name: true,
        display_name: true,
        description: true,
        price_monthly: true,
        sort_order: true,
        billing_type: true,
      },
    });
  } else if (NON_LADDER_TIER.test(currentTierKey)) {
    // Org/chain tiers (and the demo seed_preview) have no merchant-ladder
    // options — the next step is Get Franchised, which is sales-assisted.
    upgradeTiers = [];
  } else {
    // Non-gateway: the published rungs only (never organization/enterprise —
    // those are the Get Franchised assisted path). Trials resolve to their
    // base tier and see the rung they're trialing plus everything above it
    // (trial_* sort_order sits above the whole ladder, so the base's
    // sort_order drives the comparison). Paid tiers see strictly-above.
    let baseSort = currentTier.sort_order;
    if (isTrial) {
      const base = await prisma.subscription_tiers_list.findUnique({
        where: { tier_key: baseTierOf(currentTierKey) },
        select: { sort_order: true },
      });
      baseSort = base?.sort_order ?? currentTier.sort_order;
    }
    upgradeTiers = await prisma.subscription_tiers_list.findMany({
      where: {
        is_active: true,
        tier_key: { in: [...PUBLISHED_PACKAGE_TIERS] },
        sort_order: isTrial ? { gte: baseSort } : { gt: baseSort },
      },
      orderBy: { sort_order: 'asc' },
      select: {
        id: true,
        tier_key: true,
        name: true,
        display_name: true,
        description: true,
        price_monthly: true,
        sort_order: true,
        billing_type: true,
      },
    });
  }

  // Load features for each upgrade tier and compute deltas
  const upgradeOptions = await Promise.all(
    upgradeTiers.map(async (t) => {
      const tierFeatures = await prisma.tier_features_list.findMany({
        where: { tier_id: t.id, is_enabled: true },
        select: { feature_key: true, feature_name: true },
      });
      const newFeatures = tierFeatures
        .filter((f) => !currentFeatureKeys.has(f.feature_key))
        .map((f) => ({ featureKey: f.feature_key, featureName: f.feature_name }));

      const rungMeta = isGateway ? GATEWAY_PACKAGE_RUNGS[t.tier_key] : undefined;

      return {
        tierKey: t.tier_key,
        name: t.name,
        displayName: t.display_name,
        description: t.description,
        priceMonthly: Number(t.price_monthly),
        priceAnnual: Number(t.price_monthly) * 12,
        sortOrder: t.sort_order,
        billingType: t.billing_type,
        // Surface metadata (only present for gateway upgrades)
        surfaceKey: rungMeta?.surfaceKey,
        surface: rungMeta?.surface,
        tagline: rungMeta?.tagline,
        isPrimary: rungMeta?.primary ?? false,
        newFeatures,
      };
    }),
  );

  // Get Established offer — the one-time design set on the free baseline.
  // Omitted when the tenant already holds a live purchase (the BSaaS row is
  // the grant; a second purchase is meaningless) or the catalog row is gone.
  let establishedOffer: UpgradeOptionsPayload['establishedOffer'] = null;
  if (isGateway) {
    const [catalogRow, existingPurchase] = await Promise.all([
      prisma.bsaas_catalog.findUnique({
        where: { feature_key: 'established_storefront' },
        select: { feature_key: true, marketing_name: true, price_cents: true, billing_cycle: true, is_active: true, is_private: true },
      }),
      prisma.tenant_feature_purchases.findFirst({
        where: {
          tenant_id: tenantId,
          feature_key: 'established_storefront',
          status: { in: ['active', 'past_due', 'trial'] },
        },
        select: { id: true },
      }),
    ]);
    if (catalogRow?.is_active && !catalogRow.is_private && !existingPurchase) {
      establishedOffer = {
        featureKey: catalogRow.feature_key,
        name: 'Get Established',
        priceCents: catalogRow.price_cents,
        billingCycle: catalogRow.billing_cycle,
      };
    }
  }

  // §3.2 — the readout rides the payload so the upgrade screen can gate
  // Google-surface copy without a second round-trip. Non-fatal: the ladder
  // must still render if the policy tables aren't migrated in this env.
  let surfacePolicy: UpgradeOptionsPayload['surfacePolicy'] = null;
  try {
    surfacePolicy = await surfacePolicyService.resolveReadout(tenantId);
  } catch {
    surfacePolicy = null;
  }

  return {
    currentTier: {
      tierKey: currentTier.tier_key,
      name: currentTier.name,
      displayName: currentTier.display_name,
      description: currentTier.description,
      priceMonthly: Number(currentTier.price_monthly),
    },
    isGatewayUpgrade: isGateway,
    upgradeOptions,
    solutions: isGateway ? GATEWAY_UPGRADE_SOLUTIONS : [],
    establishedOffer,
    surfacePolicy,
  };
}
