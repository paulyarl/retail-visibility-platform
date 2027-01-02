/**
 * LocationEnrichmentSections — shared render path for a location market
 * enrichment packet (the ('__location__', city, state) row).
 *
 * Consumed by both location shelves — the canonical seed shelf
 * (/place/city/[citySlug], via the PlaceCityEnrichmentContent wrapper) and
 * the legacy directory surface (/directory/location/[location]) — so the
 * band can never drift between the pair (spec: CATEGORY_PAGE_LAYOUT_
 * RESTRUCTURE_SPEC.md R2/R7b).
 *
 *   <LocationEnrichmentIntro /> — the packet narrative as a clamped lede
 *   <LocationEnrichmentBand />  — Shopping + Browse by Area + Metro + FAQ
 *                                 accordion + "Explore markets" rail
 *
 * Server-safe: no client state; the FAQ is a <details> accordion and the
 * lede's expand state lives inside the client EnrichmentLede island.
 */

import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import { EnrichmentLede } from '@/components/directory/CategoryEnrichmentSections';
import { stripStaleBusinessCount } from '@/lib/strip-stale-business-count';
import {
  resolveDirectoryShelfForLabel,
  directoryShelfHrefFor,
  type DirectoryShelfIndexEntry,
} from '@/lib/directory-shelves';
import { resolveShelfForLabel, shelfHrefFor } from '@/lib/place-shelves';
import type {
  LocationEnrichmentResponse,
  PlaceCategory,
} from '@/services/PlacesBrowsePublicService';

type ShelfMode = 'directory' | 'place';

export interface NearbyLocation {
  city: string;
  state: string;
  count: number;
}

// ====================
// Intro — the packet narrative as the hero lede. Same copy resolution the
// heroes apply today: bodyCopy first (minus the legacy "Browse top
// categories:" trailer), then a composed fallback — the meta description is
// never rendered as page copy, and legacy baked counts are stripped.
// ====================

export function LocationEnrichmentIntro({
  enrichment,
  city,
  state,
  className = '',
}: {
  enrichment: LocationEnrichmentResponse | null;
  city: string;
  state: string | null;
  className?: string;
}) {
  const locationName = state ? `${city}, ${state}` : city;
  // Legacy packets append a "Browse top categories: a, b, c" trailer to the
  // narrative — cut at it rather than drop the copy.
  const narrative =
    enrichment?.bodyCopy?.split('Browse top categories:')[0].trim() || null;
  const copy = stripStaleBusinessCount(
    narrative ||
      (enrichment
        ? `Discover local businesses in ${locationName}, assembled from public information and organized by category so you can choose where to shop.`
        : null),
  );

  return <EnrichmentLede copy={copy} className={className} />;
}

// ====================
// Band — left column prose (Shopping → Browse by Area → Metro), "Explore
// markets" rail (nearby locations when the surface carries them), FAQ
// accordion last. DOM order is [prose], [rail], [FAQ] so the mobile stack
// reads Shopping → Browse by Area → Metro → Explore markets → FAQ.
// ====================

/** Whether the packet (or the rail content) gives the band anything to
 *  show — lets callers skip the outer band wrapper entirely. */
export function hasLocationEnrichmentBand(
  enrichment: LocationEnrichmentResponse | null,
  nearby: NearbyLocation[] = [],
): boolean {
  return !!(
    enrichment?.shopperGuide ||
    (enrichment?.faq && enrichment.faq.length > 0) ||
    (enrichment?.areaBreakdown && enrichment.areaBreakdown.length > 0) ||
    enrichment?.context?.metro_context ||
    nearby.length > 0
  );
}

export function LocationEnrichmentBand({
  enrichment,
  city,
  state,
  shelfIndex = [],
  shelfMode = 'directory',
  nearby = [],
}: {
  enrichment: LocationEnrichmentResponse | null;
  city: string;
  state: string | null;
  shelfIndex?: DirectoryShelfIndexEntry[] | PlaceCategory[];
  /** Which shelf vocabulary the area chips resolve against + link to. */
  shelfMode?: ShelfMode;
  /** Nearby markets — the "Explore markets" rail (/directory/location). */
  nearby?: NearbyLocation[];
}) {
  if (!hasLocationEnrichmentBand(enrichment, nearby)) return null;

  const locationName = state ? `${city}, ${state}` : city;
  const shopperGuide = enrichment?.shopperGuide;
  const areaBreakdown = enrichment?.areaBreakdown ?? [];
  const metroContext = enrichment?.context?.metro_context;
  const faq = enrichment?.faq ?? [];

  const hasProse = !!(shopperGuide || areaBreakdown.length > 0 || metroContext);
  const hasFaq = faq.length > 0;
  const hasRail = nearby.length > 0;

  const prose = hasProse && (
    <div>
      {shopperGuide && (
        <section>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
            Shopping in {locationName}
          </h2>
          <p className="max-w-prose text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
            {shopperGuide}
          </p>
        </section>
      )}

      {areaBreakdown.length > 0 && (
        <section className={shopperGuide ? 'border-t border-neutral-200 dark:border-neutral-700 pt-6 mt-6' : ''}>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
            Browse by Area
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {areaBreakdown.map((area, idx) => (
              <div
                key={idx}
                className="rounded-lg p-4 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40"
              >
                <h3 className="font-semibold text-neutral-900 dark:text-white mb-1">{area.area_name}</h3>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-2">{area.description}</p>
                {area.strong_categories && area.strong_categories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {area.strong_categories.map((cat) => (
                      <AreaShelfChip
                        key={cat}
                        label={cat}
                        shelves={shelfIndex}
                        mode={shelfMode}
                        city={city}
                        state={state ?? undefined}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {metroContext && (
        <section className={shopperGuide || areaBreakdown.length > 0 ? 'border-t border-neutral-200 dark:border-neutral-700 pt-6 mt-6' : ''}>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
            Metro Area
          </h2>
          <p className="max-w-prose text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
            {metroContext}
          </p>
        </section>
      )}
    </div>
  );

  const rail = hasRail && (
    <aside>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
        Explore markets
      </h2>
      <section>
        <h3 className="text-sm font-semibold text-neutral-900 dark:text-white mb-2">
          Nearby Locations
        </h3>
        <ul className="divide-y divide-neutral-100 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40">
          {nearby.map((loc) => {
            const slug = `${loc.city.toLowerCase().replace(/\s+/g, '-')}-${loc.state.toLowerCase()}`;
            return (
              <li key={slug}>
                <Link
                  href={`/directory/location/${slug}`}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm hover:bg-white dark:hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-100 dark:active:bg-neutral-700 motion-safe:transition-colors"
                >
                  <span className="font-medium text-neutral-900 dark:text-white">
                    {loc.city}, {loc.state}
                  </span>
                  <span className="text-xs text-neutral-500 dark:text-neutral-400">
                    {loc.count} {loc.count === 1 ? 'business' : 'businesses'}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </aside>
  );

  const faqSection = hasFaq && (
    <section>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-1">
        Frequently Asked Questions
      </h2>
      <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
        {faq.map((item, idx) => (
          <details key={idx} className="group" open={idx === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-semibold text-neutral-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
              {item.question}
              <ChevronDown className="h-4 w-4 flex-shrink-0 text-neutral-400 motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <p className="pb-4 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed max-w-prose">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
      {/* FAQ Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: faq.map((item) => ({
              '@type': 'Question',
              name: item.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
              },
            })),
          }),
        }}
      />
    </section>
  );

  if (!hasProse && !hasFaq) return <>{rail}</>;

  return (
    <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10 lg:space-y-0">
      {prose}
      {rail}
      {faqSection}
    </div>
  );
}

// ====================
// AreaShelfChip — strong-category label that links to its live shelf when
// one exists. `directory` resolves against the MV shelf index; `place`
// resolves against the place shelf index with market scoping.
// ====================

function AreaShelfChip({
  label,
  shelves,
  mode,
  city,
  state,
}: {
  label: string;
  shelves: DirectoryShelfIndexEntry[] | PlaceCategory[];
  mode: ShelfMode;
  city: string;
  state?: string;
}) {
  const base =
    'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 border border-neutral-200 dark:border-neutral-700';

  const resolved =
    mode === 'place'
      ? resolveShelfForLabel(label, city, state, shelves as PlaceCategory[])
      : resolveDirectoryShelfForLabel(label, shelves as DirectoryShelfIndexEntry[]);

  if (!resolved) {
    return <span className={base}>{label}</span>;
  }

  const href =
    mode === 'place'
      ? shelfHrefFor(resolved.slug, city, state)
      : directoryShelfHrefFor(resolved.slug);

  return (
    <Link href={href} className={`${base} hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:border-blue-400 dark:active:border-blue-600 motion-safe:transition-colors`}>
      {label}
      <span className="ml-1 text-neutral-400 dark:text-neutral-500">{resolved.count}</span>
    </Link>
  );
}
