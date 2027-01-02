import Link from 'next/link';
import { MapPin, ArrowLeft } from 'lucide-react';
import type { LocationEnrichmentResponse, PlaceCategory } from '@/services/PlacesBrowsePublicService';
import { stripStaleBusinessCount } from '@/lib/strip-stale-business-count';
import { resolveShelfForLabel, shelfHrefFor } from '@/lib/place-shelves';
import ShelfHero from '@/components/directory/ShelfHero';
import { LocationEnrichmentIntro } from '@/components/directory/LocationEnrichmentSections';

/**
 * Server-rendered seed city shelf hero — breadcrumb, title, listing count,
 * the location packet's narrative as a clamped lede, and the top-category
 * chips (the location pair's market navigation — spec R1/R2).
 *
 * Rendered by page.tsx OUTSIDE the client's loading gate so the packet copy
 * is crawler-visible without waiting for the listings fetch (same contract
 * as PlaceCityEnrichmentContent).
 */
export default function PlaceCityHero({
  citySlug,
  city,
  state,
  total,
  enrichment,
  shelfIndex = [],
}: {
  citySlug: string;
  city: string;
  state: string | null;
  total: number;
  enrichment: LocationEnrichmentResponse | null;
  // Live shelf index — resolves top_categories labels to hot shelf links.
  // Optional so legacy/test renders degrade to inert chips.
  shelfIndex?: PlaceCategory[];
}) {
  const locationName = state ? `${city}, ${state}` : city;
  const topCategories = enrichment?.topCategories ?? [];

  const jsonLd = enrichment
    ? {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: stripStaleBusinessCount(enrichment.effective.metaTitle) || `Places in ${locationName}`,
        description: stripStaleBusinessCount(enrichment.effective.description) ?? undefined,
        url: `${process.env.NEXT_PUBLIC_SITE_URL || 'https://visibleshelf.com'}/place/city/${citySlug}`,
      }
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      )}
      <ShelfHero
        containerClass="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8"
        breadcrumb={
          <>
            <Link href="/directory" className="hover:text-neutral-700 dark:hover:text-neutral-200">
              Directory
            </Link>
            <span aria-hidden="true">/</span>
            <Link href="/place" className="hover:text-neutral-700 dark:hover:text-neutral-200">
              Places
            </Link>
            <span aria-hidden="true">/</span>
            <span className="text-neutral-900 dark:text-neutral-100 font-medium">{locationName}</span>
          </>
        }
        icon={
          <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
            <MapPin className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
        }
        title={`Places in ${locationName}`}
        meta={
          total > 0
            ? `${total} business${total !== 1 ? 'es' : ''} listed from public information`
            : undefined
        }
        action={
          <Link
            href="/place"
            className="inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200 flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4 mr-1" />
            All places
          </Link>
        }
      >
        <LocationEnrichmentIntro
          enrichment={enrichment}
          city={city}
          state={state}
          className="mt-4"
        />

        {topCategories.length > 0 && (
          <div className="mt-6">
            <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2">Top categories in {city}</p>
            <div className="flex flex-wrap gap-2 max-w-3xl">
              {topCategories.slice(0, 8).map((category) => {
                const shelf = resolveShelfForLabel(category, city, state ?? undefined, shelfIndex);
                if (!shelf) {
                  return (
                    <span
                      key={category}
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                    >
                      {category}
                    </span>
                  );
                }
                return (
                  <Link
                    key={category}
                    href={shelfHrefFor(shelf.slug, city, state ?? undefined)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100 dark:active:bg-blue-900/50 motion-safe:transition-colors"
                  >
                    {category}
                    <span className="text-blue-400 dark:text-blue-500">{shelf.count}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </ShelfHero>
    </>
  );
}
