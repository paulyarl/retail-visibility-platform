import type { LocationEnrichmentResponse, PlaceCategory } from '@/services/PlacesBrowsePublicService';
import {
  LocationEnrichmentBand,
  hasLocationEnrichmentBand,
} from '@/components/directory/LocationEnrichmentSections';

/**
 * Server-rendered location enrichment packet for the seed city shelf —
 * the same ('__location__', city, state) row /directory/location renders,
 * presented with the seed shelf's "listed from public information" framing.
 * Rendered in page.tsx (outside the client's loading gate) so the copy is
 * crawler-visible without waiting for the listings fetch.
 *
 * Delegates to the shared LocationEnrichmentBand (spec R7b) — the band is
 * identical on both location surfaces; this wrapper pins the seed shelf's
 * place-resolver + outer band surface.
 *
 * The packet's narrative (`bodyCopy`) is NOT rendered here — it leads the
 * hero (PlaceCityHero), so this band carries only the sections below it.
 */
export default function PlaceCityEnrichmentContent({
  enrichment,
  city,
  state,
  shelfIndex = [],
  nearby = [],
}: {
  enrichment: LocationEnrichmentResponse;
  city: string;
  state: string | null;
  // Live shelf index — resolves area strong_categories labels to hot shelf
  // links (exact label + this market's count > 0). Optional so legacy/test
  // renders degrade to inert chips.
  shelfIndex?: PlaceCategory[];
  // Nearby markets — the "Explore markets" rail (parity with the directory
  // city view).
  nearby?: { city: string; state: string; count: number }[];
}) {
  if (!hasLocationEnrichmentBand(enrichment, nearby)) return null;
  return (
    <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
        <LocationEnrichmentBand
          enrichment={enrichment}
          city={city}
          state={state}
          shelfIndex={shelfIndex}
          shelfMode="place"
          nearby={nearby}
        />
      </div>
    </div>
  );
}
