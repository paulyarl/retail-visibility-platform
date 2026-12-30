import Link from 'next/link';
import { MapPin, Store } from 'lucide-react';
import type { LocationEnrichmentResponse } from '@/services/PlacesBrowsePublicService';
import type { PlaceCoverageSummary } from './place-coverage';
import { getPlaceCityShelfUrl } from '@/utils/slug';

/**
 * Server-rendered national coverage band for the /place home. Renders the
 * national location enrichment packet (city='__all__' row) — intro narrative,
 * measured coverage stats, and the top covered markets linking into the seed
 * city shelves. Renders nothing when no national packet exists.
 */
export default function PlaceNationalPanel({
  enrichment,
  liveCoverage,
}: {
  enrichment: LocationEnrichmentResponse;
  /** Live coverage computed from unique place listings — overrides the
   *  packet's stale copy, stats, and market ordering when available. */
  liveCoverage?: PlaceCoverageSummary | null;
}) {
  const coverage = enrichment.context?.national_coverage as
    | {
        totalStates?: number;
        totalCities?: number;
        totalListings?: number;
        topCities?: { city: string; state: string; listingCount: number }[];
        topCategories?: { category: string; slug?: string; listingCount: number }[];
      }
    | undefined;
  // Operator flip (context.panel_copy_mode='packet', set from the national
  // campaign audit card): the packet's prose + measured coverage lead the
  // band; live coverage falls back where the packet has no fact layer.
  const packetLeads = (enrichment.context as any)?.panel_copy_mode === 'packet';
  const intro = packetLeads
    ? enrichment.bodyCopy || enrichment.effective?.description || liveCoverage?.panelIntro || null
    : liveCoverage?.panelIntro || enrichment.bodyCopy || enrichment.effective?.description || null;
  const heading = packetLeads ? 'National coverage' : liveCoverage?.panelHeading || 'National coverage';
  const packetTopCities = (coverage?.topCities ?? [])
    .map((c) => ({ ...c, count: c.listingCount ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
    .slice(0, 8);
  const liveTopCities = (liveCoverage?.markets ?? []).slice(0, 8).map((market) => ({
    city: market.city,
    state: market.state,
    count: market.count,
  }));
  const topCities = packetLeads
    ? (packetTopCities.length ? packetTopCities : liveTopCities)
    : liveCoverage ? liveTopCities : packetTopCities;

  const packetTopCategories = (coverage?.topCategories ?? [])
    .map((c) => ({ ...c, count: c.listingCount ?? 0 }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category))
    .slice(0, 8);
  const liveTopCategories = (liveCoverage?.topCategories ?? []).slice(0, 8);
  const topCategories = packetLeads
    ? (packetTopCategories.length ? packetTopCategories : liveTopCategories)
    : liveCoverage ? liveTopCategories : packetTopCategories;

  const totalListings = packetLeads
    ? coverage?.totalListings ?? liveCoverage?.totalPlaces
    : liveCoverage?.totalPlaces ?? coverage?.totalListings;
  const totalCities = packetLeads
    ? coverage?.totalCities ?? liveCoverage?.totalCities
    : liveCoverage?.totalCities ?? coverage?.totalCities;
  const totalStates = packetLeads
    ? coverage?.totalStates ?? liveCoverage?.totalStates
    : liveCoverage?.totalStates ?? coverage?.totalStates;

  if (!intro && topCities.length === 0) return null;

  return (
    <div className="bg-white dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-700">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <p className="text-xs font-semibold text-violet-600 dark:text-violet-400 mb-2">
          {heading}
        </p>
        {intro && (
          <p className="text-neutral-700 dark:text-neutral-300 max-w-3xl leading-relaxed">
            {intro}
          </p>
        )}

        {(totalListings || totalCities || totalStates) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-neutral-500 dark:text-neutral-400">
            {!!totalListings && (
              <span className="inline-flex items-center gap-1.5">
                <Store className="w-4 h-4" />
                {totalListings} {totalListings === 1 ? 'place' : 'places'} listed
              </span>
            )}
            {!!totalCities && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4" />
                {totalCities} {totalCities === 1 ? 'market' : 'markets'}
              </span>
            )}
            {!!totalStates && (
              <span>{totalStates} {totalStates === 1 ? 'state' : 'states'} covered</span>
            )}
          </div>
        )}

        {topCities.length > 0 && (
          <div className="mt-5">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 mb-2">
              Top markets
            </p>
            <div className="flex flex-wrap gap-2">
              {topCities.map((c) => (
                <Link
                  key={`${c.city}-${c.state}`}
                  href={getPlaceCityShelfUrl(c.city, c.state)}
                  className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-violet-50 hover:text-violet-700 dark:hover:bg-violet-900/40 dark:hover:text-violet-300 transition-colors"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  {c.city}, {c.state}
                  <span className="text-neutral-500 dark:text-neutral-400">
                    {c.count}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}

        {topCategories.length > 0 && (
          <div className="mt-5">
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100 mb-2">
              Leading categories
            </p>
            <div className="flex flex-wrap gap-2">
              {topCategories.map((c) => (
                <Link
                  key={c.slug || c.category}
                  href={`/place/category/${c.slug || c.category.toLowerCase().replace(/[^a-z0-9\s]/g, '').replace(/\s+/g, '-')}`}
                  className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full bg-neutral-100 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 hover:bg-violet-50 hover:text-violet-700 dark:hover:bg-violet-900/40 dark:hover:text-violet-300 transition-colors"
                >
                  <Store className="w-3.5 h-3.5" />
                  {c.category}
                  <span className="text-neutral-500 dark:text-neutral-400">
                    {c.count}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
