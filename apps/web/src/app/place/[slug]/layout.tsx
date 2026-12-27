import type { Metadata } from 'next';
import React from 'react';
import { permanentRedirect } from 'next/navigation';
import { directoryService } from '@/services/DirectorySingletonService';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import { isUnclaimedSeedListing } from '@/lib/directory-seed';

interface LayoutProps {
  params: Promise<{ slug: string }>;
  children: React.ReactNode;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;

  const data = await directoryService.getDirectoryConsolidated(slug);
  // A null result or {success:false} ApiResult means the fetch failed —
  // emitting "Place Not Found" for a transport blip would be a soft-404.
  // Throw to the error boundary (retryable 5xx) instead.
  if (!data || (data as any).success === false) {
    throw new Error(`Place metadata fetch failed for slug "${slug}"`);
  }

  try {
    const listing = data?.listing;

    if (!listing) {
      return { title: 'Place Not Found' };
    }

    if (listing.seedStatus === 'suppressed') {
      return {
        title: 'Place Not Found',
        robots: { index: false, follow: false },
      };
    }

    const businessName = listing.businessName || 'Local Business';
    // Chain members carry a location-qualified displayName ("Name — City, ST")
    // so sibling listings don't compete under identical title tags.
    const displayName = listing.displayName || businessName;
    const description =
      listing.description ||
      listing.publicDisclaimer ||
      `${displayName} is listed on VisibleShelf from public information (address and phone). Claim this listing to verify and update details.`;
    const baseUrl = process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_APP_ORIGIN || process.env.WEB_URL || 'http://localhost:3000';
    const image = listing.logoUrl || `${baseUrl}/favicon.ico`;
    const title = listing.metaTitle || `${displayName} - VisibleShelf Place`;
    const canonicalUrl = `${baseUrl}/place/${listing.slug || slug}`;
    // listing.keywords may carry key:value annotations (neighborhood:, origin_country:) —
    // strip the prefix so the meta tag stays human-legible.
    const keywords = Array.isArray(listing.keywords)
      ? listing.keywords.map((kw: string) =>
          kw.includes(':') ? kw.split(':').slice(1).join(':') : kw,
        )
      : undefined;

    return {
      metadataBase: new URL(baseUrl),
      title,
      description,
      keywords,
      alternates: { canonical: canonicalUrl },
      // §4.8 — thin/template seed pages stay live for the claim funnel but
      // must not be indexed. The API owns the predicate so sitemap, page, and
      // publish gate cannot drift.
      robots: listing.seedPublishable === false
        ? { index: false, follow: true }
        : undefined,
      openGraph: {
        title: displayName,
        description,
        type: 'website',
        url: canonicalUrl,
        images: [image],
      },
      twitter: {
        card: 'summary_large_image',
        title: displayName,
        description,
        images: [image],
      },
    };
  } catch {
    return { title: 'VisibleShelf Place' };
  }
}

export default async function PlaceSlugLayout({ params, children }: LayoutProps) {
  const { slug } = await params;

  // Redirect claimed listings to their canonical directory-entry path.
  // /place/{slug} is reserved for unclaimed seeds — keyed on the seed row's
  // claim state, not listing_origin (volunteered origins like
  // 'public_suggestion' are unclaimed too). Claimed tenants live at
  // /directory/{slug}.
  //
  // Dead slugs get one rescue attempt: when exactly one live seed explains
  // the requested slug (old spelling before a rename/republish), 308 to its
  // canonical slug so indexed URLs consolidate instead of rotting. Zero or
  // ambiguous matches fall through to the page's 404.
  let redirectTo: string | null = null;
  try {
    const data = await directoryService.getDirectoryConsolidated(slug);
    const listing = data?.listing;

    if (listing && !isUnclaimedSeedListing(listing)) {
      redirectTo = `/directory/${listing.slug || slug}`;
    } else if (!listing) {
      redirectTo = await placesBrowsePublicService.resolveSeedSlugVariant(slug);
      if (redirectTo) redirectTo = `/place/${redirectTo}`;
    }
  } catch {
    // If the lookup fails, fall through to the page which handles not-found.
  }

  // permanentRedirect throws NEXT_REDIRECT — it must run outside the
  // try/catch or a swallowed throw silently drops the redirect.
  if (redirectTo) permanentRedirect(redirectTo);

  return <>{children}</>;
}
