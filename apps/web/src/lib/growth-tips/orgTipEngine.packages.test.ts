/**
 * Org GrowthTip package projection — the org tier upgrade signal translates
 * to the package above the current package (Get Chain), never the
 * internal Chain Professional / Chain Enterprise tier names.
 */
import { describe, it, expect } from 'vitest';
import { nextOrgTierName, resolveOrgGrowthTips, type OrgTipContext } from './orgTipEngine';

function ctx(orgTier: string, overrides: Partial<OrgTipContext> = {}): OrgTipContext {
  return {
    orgTier,
    orgTierName: orgTier,
    orgCaps: null,
    orgData: null,
    billingCounters: null,
    subscriptionStatus: 'active',
    isTrial: false,
    trialDaysLeft: null,
    isReadOnly: false,
    isPastDue: false,
    lockedTabs: ['propagation'],
    lockedPanels: [],
    heroLocation: null,
    organizationId: 'org-test',
    tenantId: 'tnt-test',
    ...overrides,
  };
}

describe('org GrowthTip package projection', () => {
  it('translates the next org tier to the package above the current package', () => {
    expect(nextOrgTierName('chain_starter')).toBe('Get Chain Silver');
    expect(nextOrgTierName('chain_professional')).toBe('Get Chain Gold');
    expect(nextOrgTierName('chain_enterprise')).toBeNull();
  });

  it('renders the upgrade tip with the package name, not a chain tier name', () => {
    const tips = resolveOrgGrowthTips(ctx('chain_starter'), 100);
    const upgrade = tips.find((t) => t.id === 'org-upgrade-to-professional');
    expect(upgrade).toBeTruthy();
    expect(upgrade!.title).toContain('Get Chain');
    expect(upgrade!.title).not.toMatch(/Chain Professional|Chain Enterprise/);
  });
});
