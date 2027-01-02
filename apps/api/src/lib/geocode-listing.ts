import { prisma } from '../prisma';
import { logger } from '../logger';

/**
 * Geocode a directory listing when its coordinates are missing.
 *
 * Coordinates are address-derived, not publish-derived — every write point
 * that lands an address (createSeed, updateFields, publishSeed, verify
 * backfill, campaign NAP sync) calls this so a listing can pin the moment it
 * goes live. Fill-only: it never overwrites coordinates a caller or
 * operator already set (including via the "Get Coordinates" button), and
 * non-fatal — a geocode failure must never block the caller's write (the
 * pin just stays off the map until coordinates arrive another way).
 */
export async function geocodeListingIfMissing(listingId: string): Promise<void> {
  try {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT business_name, address, city, state, zip_code, latitude, longitude
      FROM directory_listings_list
      WHERE id = ${listingId} LIMIT 1
    `;
    const listing = rows[0];
    if (!listing || (listing.latitude != null && listing.longitude != null)) return;
    // Too vague to resolve — need at least a ZIP or city+state.
    if (!listing.zip_code && !(listing.city && listing.state)) return;

    // 'Address not available' is a createSeed placeholder, not a street.
    const street = /^address not available$/i.test(listing.address || '') ? null : listing.address;
    const fullAddress = [
      street, listing.city, listing.state, listing.zip_code, 'USA',
    ].filter(Boolean).join(', ');
    // Some rows carry a full 'street, city, ST zip' inside `address` — the
    // structured Census 'street' param wants only the street segment.
    const seg = street?.split(',')[0]?.trim() || null;
    const loc = await geocodeUsAddress(seg, listing.city, listing.state, listing.zip_code)
      // Unit designators ('Suite 16A', 'STE#2', '#3') break street matching —
      // retry stripped before falling back to the text geocoders.
      ?? await geocodeUsAddress(stripUnitDesignator(seg), listing.city, listing.state, listing.zip_code)
      ?? await geocodeAddressText(fullAddress)
      // Nominatim is format-strict on US street syntax — a POI name search
      // resolves many storefronts the address string misses.
      ?? await geocodeAddressText(
        [listing.business_name, listing.city, listing.state, 'USA'].filter(Boolean).join(', '),
      );
    if (!loc) {
      logger.warn('geocodeListingIfMissing — no result', undefined, { listingId });
      return;
    }
    // Guard against a concurrent write (operator "Get Coordinates" racing a
    // background geocode) — never overwrite coordinates that landed since
    // the SELECT.
    await prisma.$executeRaw`
      UPDATE directory_listings_list
      SET latitude = ${loc.lat}, longitude = ${loc.lng}, updated_at = now()
      WHERE id = ${listingId} AND (latitude IS NULL OR longitude IS NULL)
    `;
  } catch (err: any) {
    logger.warn('geocodeListingIfMissing failed', undefined, {
      listingId,
      error: err?.message,
    });
  }
}

/**
 * US Census Bureau geocoder — free, keyless, strong on US street addresses
 * (TIGER address-range interpolation) where Nominatim misses. Structured
 * input only — no POI names — and street-less queries return nothing.
 */
export async function geocodeUsAddress(
  street: string | null | undefined,
  city: string | null | undefined,
  state: string | null | undefined,
  zip: string | null | undefined,
): Promise<{ lat: number; lng: number } | null> {
  if (!street) return null;
  try {
    const params = new URLSearchParams({ benchmark: 'Public_AR_Current', format: 'json' });
    params.set('street', street);
    if (city) params.set('city', city);
    if (state) params.set('state', state);
    if (zip) params.set('zip', zip);
    const url = `https://geocoding.geo.census.gov/geocoder/locations/address?${params}`;
    const data = await (await fetch(url)).json() as {
      result?: { addressMatches?: Array<{ coordinates: { x: number; y: number } }> };
    };
    const hit = data.result?.addressMatches?.[0]?.coordinates;
    if (!hit) return null;
    return { lat: hit.y, lng: hit.x };
  } catch {
    return null;
  }
}

/**
 * Street minus the unit designator — '6250 S Cedar St Suite 16A' →
 * '6250 S Cedar St'. Returns null when nothing is left or input was empty.
 */
export function stripUnitDesignator(address: string | null | undefined): string | null {
  if (!address) return null;
  const stripped = address
    .replace(/[,\s]+(ste|suite|unit|apt|apartment|bldg|rm|room|fl|floor|#)\s*\.?\s*[\w#-]*\s*$/i, '')
    .trim();
  return stripped || null;
}

/**
 * Address text → lat/lng. Google Geocoding API when a server-usable key
 * exists (a referrer-restricted NEXT_PUBLIC key answers REQUEST_DENIED —
 * detected and skipped to the same fallback), then Nominatim — the same
 * geocoder OpenStreetMapService already uses.
 */
export async function geocodeAddressText(fullAddress: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const { unifiedConfig } = await import('../config/unifiedConfig');
    const apiKey = unifiedConfig.googleMapsApiKey;
    if (apiKey) {
      const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(fullAddress)}&key=${apiKey}`;
      const data = await (await fetch(url)).json() as {
        status: string;
        results?: Array<{ geometry: { location: { lat: number; lng: number } } }>;
      };
      const loc = data.results?.[0]?.geometry?.location;
      if (data.status === 'OK' && loc) return loc;
    }
  } catch {
    // Fall through to Nominatim.
  }
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(fullAddress)}`;
    const data = await (await fetch(url, {
      headers: { 'User-Agent': 'retail-visibility-platform listing-geocode' },
    })).json() as Array<{ lat: string; lon: string }>;
    const hit = data?.[0];
    if (!hit) return null;
    const lat = parseFloat(hit.lat);
    const lng = parseFloat(hit.lon);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  } catch {
    return null;
  }
}
