/**
 * Directions short links — server-side resolve + track for
 *   /place/{slug}/directions[?view=map]
 *   /directory/{slug}/directions[?view=map]
 *
 * The "Get Directions" / "View on Google Maps" buttons render these short
 * platform URLs so the browser status bar shows
 * visibleshelf.store/place/{slug}/directions instead of the ~160-char
 * google.com/maps query. The route handler resolves the listing's address
 * server-side, records a `directions_clicked` engagement event (with the
 * visitor's real UA/referrer/IP forwarded — see scanTrackingHeaders), and
 * 307s to Google.
 *
 * intent 'map' → /maps/search/?query= (the place result — "View on Google
 * Maps"); default → /maps/dir/?destination= (the directions UI). The query
 * is "Name, address" — the same shape GoogleMapEmbed composes.
 */

import { NextRequest, NextResponse } from 'next/server';
import { directoryService } from '@/services/DirectorySingletonService';
import directoryPresencePublicService from '@/services/DirectoryPresencePublicService';
import { formatPlaceAddress } from '@/lib/place-address';
import { scanTrackingHeaders } from '@/lib/scan-tracking-headers';
import { clientLogger } from '@/lib/client-logger';

export async function resolveDirectionsTarget(
  slug: string,
  intent?: 'map',
): Promise<string | null> {
  try {
    const data = await directoryService.getDirectoryConsolidated(slug);
    const listing = (data as any)?.listing;
    if (!listing) return null;
    const address = formatPlaceAddress(listing) || listing.address;
    if (!address) return null;
    const query = listing.businessName?.trim()
      ? `${listing.businessName.trim()}, ${address}`
      : address;
    const q = encodeURIComponent(query);
    return intent === 'map'
      ? `https://www.google.com/maps/search/?api=1&query=${q}`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}`;
  } catch (error) {
    clientLogger.error('[directions-redirect] resolve failed:', { detail: error });
    return null;
  }
}

/**
 * Record the redirect as `directions_clicked` — the server-side counterpart
 * of the client trackers, so shared/direct hits of the short link count too.
 * forwardHeaders carries the visitor's UA/referrer/IP/geo; without it every
 * event lands with the fetch's own UA and the web host's IP (one shared
 * rate-limit bucket on the API).
 */
export async function trackDirectionsRedirect(
  slug: string,
  forwardHeaders?: Record<string, string>,
): Promise<void> {
  await directoryPresencePublicService.trackEvent(
    slug,
    {
      eventType: 'directions_clicked',
      referrer: forwardHeaders?.referer,
    },
    forwardHeaders,
  );
}

/**
 * Shared GET handler for both redirect routes. Unresolvable slugs bounce
 * back to the entry page, which applies its own fallback/404 logic.
 */
export async function directionsRedirectResponse(
  request: NextRequest,
  surface: 'place' | 'directory',
  slug: string,
): Promise<NextResponse> {
  const intent = request.nextUrl.searchParams.get('view') === 'map' ? 'map' : undefined;
  const target = await resolveDirectionsTarget(slug, intent);

  await trackDirectionsRedirect(slug, await scanTrackingHeaders());

  if (!target) {
    return NextResponse.redirect(
      new URL(`/${surface}/${encodeURIComponent(slug)}`, request.url),
      307,
    );
  }
  return NextResponse.redirect(target, 307);
}
