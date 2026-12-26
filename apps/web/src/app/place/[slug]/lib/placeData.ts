import { notFound, permanentRedirect } from 'next/navigation';

import { directoryService } from '@/services/DirectorySingletonService';
import { tenantDirectoryService } from '@/services/TenantDirectorySingletonService';
import { publicDirectoryService } from '@/services/PublicDirectoryService';
import { publicUnifiedCapabilityService } from '@/services/PublicUnifiedCapabilityService';
import { tenantPublicService } from '@/services/TenantPublicService';
import marketIntelPublicService from '@/services/MarketIntelPublicService';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import {
  resolveReferrerShelf,
  resolveSecondaryShelves,
  resolveShelfForLabel,
  secondaryCategoryNames,
  type ShelfSiblings,
} from '@/lib/place-shelves';
import { shelfRefToSurface } from '@/services/DirectoryPresencePublicService';
import { isUnclaimedSeedListing } from '@/lib/directory-seed';
import { clientLogger } from '@/lib/client-logger';

/**
 * Shared place-page data assembly — listing fetch (with retry + soft-404
 * guards), seed/publish gates, and the sidecar data the entry and sub-pages
 * need. Returns the full PlaceEntryEditorialLayoutProps bag.
 *
 * `suffix` is the sub-page path ('' for entry, '/about', '/photos') so a
 * tenant-id link can 308 to the canonical slug on the same sub-page.
 */
export async function getPlacePageData(slug: string, shelfParam?: string, suffix = '') {
  // The consolidated API returns success:true + listing:null for a genuine
  // miss, while makeDefaultRequest collapses transport failures into a
  // {success:false} ApiResult. A failed fetch must not render as a 404 —
  // crawlers would read a transient API blip as a dead page (soft-404).
  const fetchListing = async (): Promise<{ listing: any; failed: boolean }> => {
    try {
      const data = await directoryService.getDirectoryConsolidated(slug);
      if (!data || (data as any).success === false) return { listing: null, failed: true };
      return { listing: data?.listing ?? null, failed: false };
    } catch (error) {
      clientLogger.error('[Place] Error fetching place data:', { detail: error });
      return { listing: null, failed: true };
    }
  };

  let fetchResult = await fetchListing();
  if (fetchResult.failed) fetchResult = await fetchListing(); // one retry on failure

  if (!fetchResult.listing) {
    if (fetchResult.failed) throw new Error(`Place fetch failed for slug "${slug}"`);
    // Slug-only lookup missed. Cards emit /place/tid-{tenantId} when a seed's
    // slug isn't on their payload — resolve tenant-id (or renamed slug) to the
    // canonical slug and 308, mirroring the /directory/[slug] fallback chain.
    const status = await tenantDirectoryService.getTenantDirectoryStatus(slug).catch(() => null);
    if (status?.slug && status.slug !== slug) {
      permanentRedirect(`/place/${status.slug}${suffix}`);
    }
    notFound();
  }
  const listing = fetchResult.listing;

  // Suppressed seeds are hidden from shoppers even when the underlying
  // listing row is still published.
  if (listing.seedStatus === 'suppressed') {
    notFound();
  }

  // Non-seed (claimed) listings redirect server-side to the claimed
  // directory surface — claim state comes from the seed row, not
  // listing_origin, so volunteered-origin unclaimed seeds stay on /place.
  if (!isUnclaimedSeedListing(listing)) {
    permanentRedirect(`/directory/${listing.slug || slug}`);
  }

  // Sidebar/skill data in parallel. Each failure degrades to null rather than
  // erroring the page — the listing content is the SEO payload that matters.
  const [businessHours, tenantInfo, dirEntryOpts, resolvedSlug, marketIntelTeaser, placesIndex] =
    await Promise.all([
      getBusinessHours(listing),
      tenantPublicService.getPublicTenantInfo(listing.tenantId).catch(() => null),
      publicUnifiedCapabilityService.getDirectoryEntryOptionsState(listing.tenantId).catch(() => null),
      publicDirectoryService.resolveBySlug(slug).catch(() => null),
      // Server-render the teaser so crawlers see it without JS (§11.5).
      marketIntelPublicService.getTeaserSummary(slug).catch(() => null),
      // Live shelf index — resolves the ?shelf= referrer label and the seed's
      // secondary categories to real shelves (5-min cached, shared with /place).
      placesBrowsePublicService.getCategories().catch(() => null),
    ]);

  const shelves = placesIndex?.categories ?? [];
  const market = { shelves, city: listing.city, state: listing.state };
  const referrerShelf = resolveReferrerShelf(shelfParam, market);
  const secondaryShelves = resolveSecondaryShelves(secondaryCategoryNames(listing), {
    ...market,
    exclude: referrerShelf?.categoryLabel ?? listing.primaryCategory,
  });
  // Entry-only rail — sub-pages don't render it, skip the extra shelf fetch.
  const shelfSiblings = suffix === ''
    ? await fetchShelfSiblings(listing, shelfParam, shelves, referrerShelf)
    : null;

  return {
    slug,
    listing,
    businessHours,
    tenantInfo,
    dirEntryOpts,
    slugForRelated: resolvedSlug || slug,
    marketIntelTeaser,
    referrerShelf,
    secondaryShelves,
    shelfSiblings,
  };
}

/**
 * Shelf-siblings rail data (SHELF_TRAFFIC_GROWTH_SPEC P1) — same-shelf seeds
 * the entry page renders as onward links. Shelf = the ?shelf= category
 * referrer when present, else the listing's primary shelf; city-scoped first,
 * national fallback when the market holds no other sibling.
 */
async function fetchShelfSiblings(
  listing: any,
  shelfParam: string | undefined,
  shelves: import('@/services/PlacesBrowsePublicService').PlaceCategory[],
  referrerShelf: import('@/lib/place-shelves').ReferrerShelf | null | undefined,
): Promise<ShelfSiblings | null> {
  const mapped = shelfParam ? shelfRefToSurface(shelfParam) : null;
  const shelfSlug =
    (mapped?.surface === 'place_category' ? mapped.ref : null) ??
    (listing.primaryCategory
      ? resolveShelfForLabel(listing.primaryCategory, listing.city ?? undefined, listing.state ?? undefined, shelves)?.slug ??
        resolveShelfForLabel(listing.primaryCategory, undefined, undefined, shelves)?.slug
      : null) ??
    null;
  if (!shelfSlug) return null;

  const notSelf = (p: any) => p?.slug && p.slug !== listing.slug && p.tenantId !== listing.tenantId;

  let places: any[] = [];
  let cityScoped = false;
  if (listing.city) {
    const scoped = await placesBrowsePublicService
      .getPlacesByCategory(shelfSlug, listing.city)
      .catch(() => null);
    places = (scoped?.places ?? []).filter(notSelf);
    cityScoped = places.length > 0;
  }
  if (!cityScoped) {
    const national = await placesBrowsePublicService
      .getPlacesByCategory(shelfSlug)
      .catch(() => null);
    places = (national?.places ?? []).filter(notSelf);
  }
  places = places.slice(0, 6);
  if (!places.length) return null;

  const shelfLabel =
    shelves.find((s) => s.slug === shelfSlug)?.category ??
    referrerShelf?.categoryLabel ??
    listing.primaryCategory ??
    shelfSlug;
  return { shelfSlug, shelfLabel, cityScoped, places };
}

export function normalizeListingBusinessHours(raw: any): any {
  if (!raw || typeof raw !== 'object') return null;

  const periods: any[] = [];
  const fullDays: any = {};

  Object.entries(raw).forEach(([day, value]: [string, any]) => {
    if (!value || typeof value !== 'object') return;
    const dayName = day.toUpperCase();
    if (!value.closed && value.open && value.close) {
      periods.push({ day: dayName, open: value.open, close: value.close });
      fullDays[dayName] = { open: value.open, close: value.close };
    }
  });

  if (periods.length === 0) return null;
  return { periods, ...fullDays, timezone: raw.timezone };
}

export async function getBusinessHours(listing: any) {
  const tenantId = listing?.tenantId;

  // Prefer the tenant's business_hours_list (same service /t/:tenantId/settings/hours uses).
  if (tenantId) {
    try {
      const data = await directoryService.getBusinessHours(tenantId);
      if (data?.data?.periods && Array.isArray(data.data.periods) && data.data.periods.length > 0) {
        return data.data;
      }
    } catch (error) {
      clientLogger.error('Error fetching tenant business hours:', { detail: error });
    }
  }

  // Fallback to the hours stored on the listing itself for directory seeds.
  if (listing?.businessHours) {
    const listingHours = normalizeListingBusinessHours(listing.businessHours);
    if (listingHours) return listingHours;
  }

  return null;
}
