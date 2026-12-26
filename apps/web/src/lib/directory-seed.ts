/**
 * Unclaimed-seed test shared by the /place ↔ /directory routing split.
 *
 * `listingOrigin` is provenance — how the listing arrived ('directory_seed'
 * for scan-born seeds, 'public_suggestion' / 'owner_submitted' /
 * 'owner_request' / 'chain_spawn' for volunteered seeds, 'claimed' once the
 * owner accepts) — not claim state. An unclaimed seed is a listing with a
 * seed row whose status has not reached 'claimed'; the origin stamp alone
 * only covers scan-born seeds, so a suggestion-born unclaimed seed must not
 * be mistaken for a claimed tenant.
 */
export function isUnclaimedSeedListing(
  listing:
    | {
        listingOrigin?: string | null;
        seedId?: string | null;
        seedStatus?: string | null;
        isClaimed?: boolean;
      }
    | null
    | undefined,
): boolean {
  if (!listing) return false;
  if (listing.isClaimed === true) return false;
  if (listing.listingOrigin === 'directory_seed') return true;
  return !!listing.seedId && listing.seedStatus !== 'claimed';
}
