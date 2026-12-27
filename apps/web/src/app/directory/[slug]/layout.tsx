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

  try {
    // Use the consolidated route (same as /place) so we get the seed-scoped
    // meta_title and composed description. Falls back to publicDirectoryService
    // for claimed tenants whose listing_origin is not 'directory_seed'.
    const data = await directoryService.getDirectoryConsolidated(slug);
    const listing = data?.listing;

    if (!listing) {
      return { title: 'Store Not Found' };
    }

    const businessName = listing.businessName || 'Local Business';
    // Chain members carry a location-qualified displayName ("Name — City, ST")
    // so sibling listings don't compete under identical title tags. A merchant-
    // or seed-authored metaTitle still wins outright.
    const displayName = listing.displayName || businessName;
    const description =
      listing.description ||
      listing.publicDisclaimer ||
      `Visit ${displayName} on VisibleShelf to browse products, hours, and contact information.`;
    const baseUrl = process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_APP_ORIGIN || process.env.WEB_URL || 'http://localhost:3000';
    const image = listing.logoUrl || `${baseUrl}/favicon.ico`;
    const title = listing.metaTitle || `${displayName} - VisibleShelf Directory`;
    const canonicalUrl = `${baseUrl}/directory/${listing.slug || slug}`;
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
    return {
      title: 'Store Directory',
    };
  }
}

export default async function DirectorySlugLayout({ params, children }: LayoutProps) {
  const { slug } = await params;

  // Directory presence seeds (unclaimed listings seeded from public
  // information) live at /place/{slug}. /directory/{slug} is the canonical
  // path for claimed tenants. Claim state is keyed on the seed row —
  // volunteered origins (public_suggestion et al) are unclaimed too — so
  // every unclaimed seed redirects away, one canonical URL per listing.
  //
  // Dead slugs get one rescue attempt (same insurance as /place): a tenant
  // slug rename orphans the old URL, so when exactly one live claimed listing
  // explains the requested slug, 308 to its canonical slug. Zero or ambiguous
  // matches fall through to the page's 404.
  let redirectTo: string | null = null;
  try {
    const data = await directoryService.getDirectoryConsolidated(slug);
    const listing = data?.listing;

    if (listing && isUnclaimedSeedListing(listing)) {
      redirectTo = `/place/${listing.slug || slug}`;
    } else if (!listing) {
      redirectTo = await placesBrowsePublicService.resolveSlugVariant(slug, 'directory');
      if (redirectTo) redirectTo = `/directory/${redirectTo}`;
    }
  } catch {
    // If the lookup fails, fall through to the page which handles not-found.
  }

  // permanentRedirect throws NEXT_REDIRECT — it must run outside the
  // try/catch or a swallowed throw silently drops the redirect.
  if (redirectTo) permanentRedirect(redirectTo);

  return <>{children}</>;
}
