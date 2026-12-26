import { describe, it, expect } from 'vitest';
import { isUnclaimedSeedListing } from './directory-seed';

describe('isUnclaimedSeedListing', () => {
  it('treats a directory_seed origin as unclaimed', () => {
    expect(isUnclaimedSeedListing({ listingOrigin: 'directory_seed' })).toBe(true);
  });

  it('treats volunteered-origin seeds with a live seed row as unclaimed', () => {
    for (const origin of ['public_suggestion', 'owner_submitted', 'owner_request', 'chain_spawn']) {
      expect(
        isUnclaimedSeedListing({ listingOrigin: origin, seedId: 'dps-1', seedStatus: 'invited' }),
      ).toBe(true);
      expect(
        isUnclaimedSeedListing({ listingOrigin: origin, seedId: 'dps-1', seedStatus: 'published' }),
      ).toBe(true);
    }
  });

  it('treats a claimed seed as claimed regardless of the origin stamp', () => {
    expect(
      isUnclaimedSeedListing({ listingOrigin: 'public_suggestion', seedId: 'dps-1', seedStatus: 'claimed' }),
    ).toBe(false);
    expect(isUnclaimedSeedListing({ listingOrigin: 'claimed', isClaimed: true })).toBe(false);
  });

  it('lets an explicit isClaimed flag win over the origin heuristic', () => {
    expect(isUnclaimedSeedListing({ listingOrigin: 'directory_seed', isClaimed: true })).toBe(false);
  });

  it('does not treat plain tenant listings as seeds', () => {
    expect(isUnclaimedSeedListing({ listingOrigin: 'claimed' })).toBe(false);
    expect(isUnclaimedSeedListing({ listingOrigin: null })).toBe(false);
    expect(isUnclaimedSeedListing({})).toBe(false);
    expect(isUnclaimedSeedListing(null)).toBe(false);
    expect(isUnclaimedSeedListing(undefined)).toBe(false);
  });
});
