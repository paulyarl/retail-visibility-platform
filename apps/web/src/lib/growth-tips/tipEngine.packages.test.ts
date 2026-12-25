/**
 * GrowthTip package projection — merchant-facing tips speak the published
 * package ladder (Get Found → Get Nearby → Get Seen → Get Sales → Get Scale,
 * plus Get Established / Get Chain), never internal tier names.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveGrowthTips,
  packageNameForTier,
  type TipContext,
  type GrowthTip,
} from './tipEngine';

function ctx(level: TipContext['tierLevel'], overrides: Partial<TipContext> = {}): TipContext {
  return {
    tierLevel: level,
    tierName: level,
    canUpgrade: true,
    upgradeOptions: [],
    capabilities: null,
    usage: { totalItems: 12, activeItems: 12, orders: 3 },
    businessState: {
      hasProducts: true,
      hasStorefront: false,
      hasPublishedDirectory: true,
      hasFAQs: false,
      hasHours: true,
      hasLogo: true,
      hasMap: true,
      hasStoreCategory: true,
      hasSlug: true,
    },
    subscriptionStatus: 'active',
    isTrial: false,
    trialDaysLeft: null,
    isReadOnly: false,
    isPastDue: false,
    locationStatus: 'active',
    reopeningDate: null,
    tenantId: 'tnt-test',
    ...overrides,
  };
}

function allTips(context: TipContext): GrowthTip[] {
  return resolveGrowthTips(context, 100);
}

const LEGACY_TIER_COPY = /\b(tier|Directory Presence|Discovery|Omnichannel|Commitment|Chain Professional|Chain Enterprise)\b/i;

describe('GrowthTip package projection', () => {
  it('maps tier keys to published package names', () => {
    expect(packageNameForTier('directory_presence')).toBe('Get Found');
    expect(packageNameForTier('discovery')).toBe('Get Nearby');
    expect(packageNameForTier('storefront')).toBe('Get Seen');
    expect(packageNameForTier('omnichannel')).toBe('Get Sales');
    expect(packageNameForTier('professional')).toBe('Get Scale');
    expect(packageNameForTier('organization')).toBe('Get Franchised');
    expect(packageNameForTier('chain_starter')).toBe('Get Chain Bronze');
    expect(packageNameForTier('chain_professional')).toBe('Get Chain Silver');
    expect(packageNameForTier('chain_enterprise')).toBe('Get Chain Gold');
    expect(packageNameForTier('trial_discovery')).toBe('Get Nearby');
    expect(packageNameForTier('presence')).toBe('your current package');
  });

  it('steers each published package to the next package rung', () => {
    const getFound = allTips(ctx('directory_presence'));
    expect(getFound.some((t) => t.id === 'get-found-to-nearby')).toBe(true);
    expect(getFound.some((t) => t.id === 'get-found-choose-your-package')).toBe(true);
    expect(getFound.some((t) => t.body.includes('Get Established'))).toBe(true);
    expect(getFound.some((t) => t.id === 'get-nearby-to-seen')).toBe(false);

    const getNearby = allTips(ctx('discovery'));
    expect(getNearby.some((t) => t.id === 'get-nearby-to-seen')).toBe(true);
    expect(getNearby.some((t) => t.id === 'get-found-to-nearby')).toBe(false);

    const getSeen = allTips(ctx('storefront'));
    expect(getSeen.some((t) => t.id === 'storefront-to-sales')).toBe(true);

    const getSales = allTips(ctx('omnichannel'));
    expect(getSales.some((t) => t.id === 'omnichannel-to-scale')).toBe(true);

    const getScale = allTips(ctx('professional'));
    expect(getScale.some((t) => t.id === 'storefront-to-sales')).toBe(false);
    expect(getScale.some((t) => t.id === 'omnichannel-to-scale')).toBe(false);
  });

  it('projects org-package tips (not internal tier names) for org tiers', () => {
    for (const level of ['organization', 'enterprise', 'chain_starter', 'chain_professional', 'chain_enterprise'] as const) {
      const tips = allTips(ctx(level));
      expect(tips.some((t) => t.id === 'get-franchised-multi-location')).toBe(true);
      expect(tips.some((t) => t.body.includes('organization'))).toBe(true);
    }
  });

  it('never emits internal tier names in merchant-facing copy', () => {
    const levels: TipContext['tierLevel'][] = [
      'directory_presence', 'google_only', 'presence', 'starter', 'discovery', 'storefront',
      'commitment', 'ecommerce', 'omnichannel', 'professional', 'organization', 'enterprise',
      'chain_starter', 'chain_professional', 'chain_enterprise', 'custom',
    ];
    for (const level of levels) {
      const tips = allTips(ctx(level, {
        businessState: {
          hasProducts: true,
          hasStorefront: true,
          hasPublishedDirectory: true,
          hasFAQs: false,
          hasHours: false,
          hasLogo: false,
          hasMap: false,
          hasStoreCategory: false,
          hasSlug: false,
        },
      }));
      for (const tip of tips) {
        const copy = `${tip.title} ${tip.body} ${tip.cta}`;
        expect(copy, `${level} → ${tip.id}`).not.toMatch(LEGACY_TIER_COPY);
      }
    }
  });
});
