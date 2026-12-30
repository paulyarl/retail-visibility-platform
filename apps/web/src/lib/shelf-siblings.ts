import placesBrowsePublicService, {
  type PlaceCategory,
} from '@/services/PlacesBrowsePublicService';
import { shelfRefToSurface } from '@/services/DirectoryPresencePublicService';
import {
  resolveShelfForLabel,
  type ReferrerShelf,
  type ShelfSiblings,
} from '@/lib/place-shelves';

/**
 * Shelf-siblings rail data (SHELF_TRAFFIC_GROWTH_SPEC P1) — same-shelf
 * listings the entry page renders as onward links. Shared by the place entry
 * page (unclaimed seeds) and the directory entry page (claimed tenants) so a
 * claimed page links back into the shelf graph instead of dead-ending.
 *
 * Shelf = the ?shelf= category referrer when present, else the listing's
 * primary shelf; city-scoped first, national fallback when the market holds
 * no other sibling.
 */
export async function fetchShelfSiblings(
  listing: any,
  shelfParam: string | undefined,
  shelves: PlaceCategory[],
  referrerShelf: ReferrerShelf | null | undefined,
): Promise<ShelfSiblings | null> {
  const mapped = shelfParam ? shelfRefToSurface(shelfParam) : null;
  const primaryLabel = primaryCategoryLabel(listing);
  const shelfSlug =
    (mapped?.surface === 'place_category' ? mapped.ref : null) ??
    (primaryLabel
      ? resolveShelfForLabel(primaryLabel, listing.city ?? undefined, listing.state ?? undefined, shelves)?.slug ??
        resolveShelfForLabel(primaryLabel, undefined, undefined, shelves)?.slug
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
    primaryLabel ??
    shelfSlug;
  return { shelfSlug, shelfLabel, cityScoped, places };
}

/**
 * Primary category label across listing shapes — the route-normalized
 * `categories[]` entry first, then the raw `primaryCategory` which may be a
 * plain name, a `{name, id}` object, or its JSON-string encoding.
 */
export function primaryCategoryLabel(listing: any): string | null {
  const normalized = (listing?.categories ?? []).find(
    (c: any) => c?.isPrimary && c?.name,
  )?.name;
  if (normalized) return normalized;

  const raw = listing?.primaryCategory;
  if (!raw) return null;
  if (typeof raw === 'object') return raw.name ?? null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed)?.name ?? null;
    } catch {
      // fall through to the raw string
    }
  }
  return trimmed || null;
}
