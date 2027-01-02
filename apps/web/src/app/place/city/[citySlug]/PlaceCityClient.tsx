'use client';

import { Fragment, useEffect, useMemo, useState, useCallback } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import {
  MapPin,
  Map,
  List,
  Phone,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ShoppingBasket,
} from 'lucide-react';
import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { buildShelfSections } from './place-city-shelves';
import { MarketIntelSurfaceSidebar } from '@/components/place/MarketIntelSurfaceSidebar';
import { MarketIntelBanner } from '@/components/place/MarketIntelBanner';
import ShelfToolbar from '@/components/directory/ShelfToolbar';
import ShelfPagination from '@/components/directory/ShelfPagination';
import LocationBrowseTracker from '@/components/tracking/LocationBrowseTracker';
import { reportShelfListingClick } from '@/services/DirectoryPresencePublicService';
import type { CityMarketIntelTeaser } from '@/services/MarketIntelSurfaceService';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import type {
  CityShelfResponse,
  LocationEnrichmentResponse,
} from '@/services/PlacesBrowsePublicService';

interface PlaceResult {
  id: string;
  tenantId?: string | null;
  businessName: string;
  slug: string;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  logoUrl: string | null;
  description: string | null;
  snapEbtReported: boolean;
  deliveryOffered: boolean;
  pickupOffered: boolean;
  category: string;
  categorySlug: string;
  iconEmoji: string | null;
  /** 'claimed' links to /directory/{slug}; absent/'directory_seed' to /place/{slug}. */
  listingOrigin?: string | null;
}

interface CityResponse {
  city: string;
  state: string | null;
  citySlug: string;
  categories: Array<{ category: string; slug: string; iconEmoji: string | null; places: PlaceResult[] }>;
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  enrichment?: LocationEnrichmentResponse | null;
}

class PlacesCityService extends PublicApiSingleton {
  private static instance: PlacesCityService;
  private constructor() { super('places-city', { ttl: 0 }); }
  static getInstance() {
    if (!PlacesCityService.instance) PlacesCityService.instance = new PlacesCityService();
    return PlacesCityService.instance;
  }

  async getCity(citySlug: string, params: { sort?: string; page?: number }): Promise<CityResponse | null> {
    const qs = new URLSearchParams();
    if (params.sort) qs.set('sort', params.sort);
    if (params.page) qs.set('page', String(params.page));
    qs.set('perPage', '24');

    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/directory/places/city/${encodeURIComponent(citySlug)}?${qs.toString()}`,
        { method: 'GET' },
        undefined,
        0,
      );
      const data = result.data?.data ?? result.data;
      return data as CityResponse;
    } catch {
      return null;
    }
  }
}

const DirectoryMapGoogle = dynamic(() => import('@/components/directory/DirectoryMapGoogle'), {
  ssr: false,
  loading: () => <div className="w-full h-[500px] bg-neutral-100 rounded-xl flex items-center justify-center text-sm text-neutral-500">Loading map…</div>,
});

const cityService = PlacesCityService.getInstance();

interface PlaceCityClientProps {
  citySlug: string;
  marketIntelTeaser?: CityMarketIntelTeaser | null;
  enrichment?: LocationEnrichmentResponse | null;
  /** Server-rendered first page (page 1, name sort) — spec §4.4.1. */
  initialData?: CityShelfResponse | null;
}

export default function PlaceCityClient({ citySlug: citySlugProp, marketIntelTeaser, enrichment: enrichmentProp, initialData }: PlaceCityClientProps) {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const citySlug = citySlugProp || (params?.citySlug as string) || '';

  const sort = searchParams.get('sort') || 'name';
  const page = parseInt(searchParams.get('page') || '1');
  const viewMode = searchParams.get('view') === 'map' ? 'map' : 'list';

  const [data, setData] = useState<CityResponse | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);

  const fetchData = useCallback(async () => {
    setLoading(true);
    const result = await cityService.getCity(citySlug, { sort, page });
    setData(result);
    setLoading(false);
  }, [citySlug, sort, page]);

  useEffect(() => {
    // The server prefilled page 1 with the name sort — any other sort or page
    // still needs the client fetch.
    if (initialData && page === 1 && sort === 'name') return;
    fetchData();
  }, [fetchData, initialData, page, sort]);

  const updateParam = (key: string, value: string) => {
    const sp = new URLSearchParams(searchParams.toString());
    if (value) sp.set(key, value); else sp.delete(key);
    if (key !== 'page') sp.delete('page');
    router.push(`/place/city/${citySlug}?${sp.toString()}`);
  };

  // Keep the shelf sections for scanability/SEO, but render each business as a
  // full card only once — its first shelf — and as a compact row on the shelves
  // that follow (see buildShelfSections).
  const shelfSections = useMemo(
    () => (data ? buildShelfSections(data.categories) : []),
    [data],
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <p className="text-neutral-500">Loading…</p>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mb-2">No Places Found</h2>
          <p className="text-neutral-600 dark:text-neutral-400 mb-4">We don&apos;t have any listings in this city yet.</p>
          <Link href="/place" className="text-blue-600 dark:text-blue-400 hover:underline">← Browse all places</Link>
        </div>
      </div>
    );
  }

  // The packet embeds in the city response — the prop is the server-fetched
  // copy (page.tsx) for the same row, so either source renders identically.
  // The hero (breadcrumb/title/overview/top categories) is server-rendered by
  // PlaceCityHero so that copy is crawler-visible; this client owns the
  // listings only.
  const enrichment = data.enrichment ?? enrichmentProp ?? null;
  const locationName = data.state ? `${data.city}, ${data.state}` : data.city;
  // Shelf chip counts come from THIS page's row set, so they only equal the true
  // shelf size when the whole city fits on one page. Paginated → the per-shelf
  // number would undercount, so it isn't shown (the live city total is above).
  const shelfCountsAreComplete = data.totalPages <= 1;
  // Canonical parity — the scoped shelf's <link rel=canonical> carries state;
  // the shelf links here must match it (SHELF_TRAFFIC_GROWTH_SPEC P2).
  const marketQs = `?city=${encodeURIComponent(data.city)}${data.state ? `&state=${encodeURIComponent(data.state)}` : ''}`;
  // Pagination links stay crawlable and preserve the live sort/view params
  // (spec R6) — the toolbar's updateParam still clears page on changes.
  const hrefForPage = (p: number) => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set('page', String(p));
    return `/place/city/${citySlug}?${sp.toString()}`;
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900">
      {/* Seed city shelf browse event (Layer 2 surface: 'place') — mirrors
          /directory/location's LocationBrowseTracker. */}
      <LocationBrowseTracker
        location={citySlug}
        city={data.city}
        state={data.state || enrichment?.market?.state || data.categories.flatMap((c) => c.places)[0]?.state || ''}
        locationName={data.city}
        surface="place"
        filterSignature={sort}
      />

      {/* Toolbar — the shelf's own controls, already URL-scoped (spec R3). */}
      {data.total > 0 && (
        <ShelfToolbar containerClass="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="text-sm text-neutral-500 dark:text-neutral-400">Sort:</span>
            <select
              value={sort}
              onChange={(e) => updateParam('sort', e.target.value)}
              className="px-3 py-2 min-h-11 border border-neutral-500 dark:border-neutral-500 rounded-lg text-sm bg-white dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <option value="name">Name (A-Z)</option>
              <option value="recent">Recently Added</option>
              <option value="snap">SNAP/EBT First</option>
            </select>
          </div>
          <div className="ml-auto inline-flex rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 p-0.5">
            <button
              type="button"
              onClick={() => updateParam('view', '')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex min-h-11 items-center gap-1.5 px-3 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:opacity-80 motion-safe:transition-colors ${
                viewMode === 'list'
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              <List className="w-4 h-4" />
              Shelves
            </button>
            <button
              type="button"
              onClick={() => updateParam('view', 'map')}
              aria-pressed={viewMode === 'map'}
              className={`inline-flex min-h-11 items-center gap-1.5 px-3 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:opacity-80 motion-safe:transition-colors ${
                viewMode === 'map'
                  ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                  : 'text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-neutral-100'
              }`}
            >
              <Map className="w-4 h-4" />
              Product Map
            </button>
          </div>
        </ShelfToolbar>
      )}

      {/* Listings + tall-banner rail (spec R5/R8) — the same frame the
          directory surfaces run: listings column left, sticky 300×600
          report slot right at lg+. The in-feed square keeps its
          highest-viewability placement at <lg. */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="lg:flex lg:gap-8">
          <div className="min-w-0 flex-1">
        {data.total === 0 ? (
          <div className="text-center py-16">
            <h2 className="text-xl font-semibold text-neutral-900 dark:text-neutral-100 mb-2">
              No Places in {locationName} Yet
            </h2>
            <p className="text-neutral-600 dark:text-neutral-400 mb-6">
              We don&apos;t have any published listings in this city yet.
            </p>
            <Link href="/place" className="inline-flex items-center text-blue-600 hover:text-blue-700 dark:hover:text-blue-400 font-medium">
              <ArrowLeft className="w-4 h-4 mr-1" />
              Browse all places
            </Link>
          </div>
        ) : (
          <>

            {viewMode === 'map' ? (
              <div className="mb-10 space-y-4">
                <div className="rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-950 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Stores in {data.city} project products directly on this map. Claim your listing free. Its 5 product slots put your items here, and connecting Clover POS or your catalog syncs the whole shelf.
                  </span>
                  <Link href="/place/about" className="font-semibold text-violet-700 hover:underline whitespace-nowrap">
                    See how it works
                  </Link>
                </div>
                <DirectoryMapGoogle
                  listings={[]}
                  useMapEndpoint={true}
                  shelfRef={`place/city/${citySlug}`}
                  filters={{
                    city: data.city,
                    state: data.state || undefined,
                  }}
                />
              </div>
            ) : (
              <>

            {/* Shelf quick-nav — collapsed by default. The shelf list grows
                with the directory's category vocabulary (a city can carry
                dozens), so it can't be a flat chip row. <details> keeps every
                shelf link in the DOM while hidden, so crawlers still follow
                them — a JS-toggled conditional render would drop them. */}
            {data.categories.length > 1 && (
              <details className="mb-8 group">
                <summary className="cursor-pointer list-none select-none inline-flex items-center gap-1.5 text-sm text-neutral-600 hover:text-neutral-900">
                  <ChevronRight className="w-4 h-4 transition-transform group-open:rotate-90" />
                  Browse by category
                  <span className="text-neutral-400">({data.categories.length})</span>
                </summary>
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.categories.map((c) => (
                    <Link
                      key={c.slug}
                      href={`/place/category/${c.slug}${marketQs}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-neutral-200 rounded-full text-sm hover:bg-neutral-50"
                    >
                      {c.iconEmoji && <span>{c.iconEmoji}</span>}
                      <span>{c.category}</span>
                      {shelfCountsAreComplete && (
                        <span className="text-neutral-400">({c.places.length})</span>
                      )}
                    </Link>
                  ))}
                </div>
              </details>
            )}

            {/* Listings grouped by shelf, each business carded once. */}
            <div className="space-y-10">
              {shelfSections.map((cat, idx) => (
                <Fragment key={cat.slug}>
                <section id={`shelf-${cat.slug}`}>
                  <div className="flex items-baseline justify-between gap-3 mb-3">
                    <h2 className="text-xl font-semibold text-neutral-900">
                      {cat.iconEmoji && <span className="mr-2">{cat.iconEmoji}</span>}
                      {cat.category}
                    </h2>
                    <Link
                      href={`/place/category/${cat.slug}${marketQs}`}
                      className="inline-flex items-center text-sm text-blue-600 hover:underline flex-shrink-0"
                    >
                      View shelf
                      <ArrowRight className="w-3.5 h-3.5 ml-1" />
                    </Link>
                  </div>

                  {cat.fresh.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {cat.fresh.map((p) => (
                        <CityPlaceCard key={p.id} place={p} citySlug={citySlug} />
                      ))}
                    </div>
                  )}

                  {cat.repeats.length > 0 && (
                    <ul className={`divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white ${cat.fresh.length > 0 ? 'mt-3' : ''}`}>
                      {cat.repeats.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={`/${p.listingOrigin === 'claimed' ? 'directory' : 'place'}/${p.slug}?shelf=place/city/${encodeURIComponent(citySlug)}`}
                            onClick={() => reportShelfListingClick(`place/city/${citySlug}`)}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-neutral-50"
                          >
                            <span className="min-w-0">
                              <span className="font-medium text-neutral-900">{p.businessName}</span>
                              {p.address && (
                                <span className="text-neutral-500">, {p.address}</span>
                              )}
                            </span>
                            <span className="text-xs text-neutral-400 flex-shrink-0">Listed above</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                {/* Square banner slot (300x250) — in-feed placement after the
                    first shelf, the highest-viewability spot in the flow.
                    <lg only; the sticky rail owns the impression at lg+ (R8). */}
                {idx === 0 && (
                  <div className="flex justify-center lg:hidden">
                    <MarketIntelBanner
                      variant="square"
                      surfaceType="city"
                      teaser={marketIntelTeaser}
                    />
                  </div>
                )}
                </Fragment>
              ))}
            </div>

            {/* Pagination — crawlable links, shared compact form (spec R6). */}
            <ShelfPagination
              page={page}
              totalPages={data.totalPages}
              hrefForPage={hrefForPage}
            />
              </>
            )}
          </>
        )}
          </div>

          <aside className="hidden shrink-0 lg:block lg:w-[336px]">
            <div className="lg:sticky lg:top-20">
              <MarketIntelBanner
                variant="tall"
                surfaceType="city"
                teaser={marketIntelTeaser}
              />
            </div>
          </aside>
        </div>
      </div>

      {/* Market Intel sidebar (§12.3) — server-rendered teaser for SEO.
          showBanner=false: the tall slot lives in the right rail, so the
          panel carries only the intelligence cards (one tall slot/page). */}
      <MarketIntelSurfaceSidebar
        surfaceType="city"
        surfaceKey={citySlug}
        initialTeaser={marketIntelTeaser}
        showBanner={false}
      />
    </div>
  );
}

// ====================
// CityPlaceCard — compact card for the seed city shelf
// ====================

function CityPlaceCard({ place, citySlug }: { place: PlaceResult; citySlug: string }) {
  const shelfRef = `place/city/${citySlug}`;
  const fullAddress = [place.address, place.city, place.state].filter(Boolean).join(', ');
  const { status: hoursStatus } = useStoreStatus(place.tenantId ?? undefined, true);

  return (
    <Link
      href={`/${place.listingOrigin === 'claimed' ? 'directory' : 'place'}/${place.slug}?shelf=${encodeURIComponent(shelfRef)}`}
      onClick={() => reportShelfListingClick(shelfRef)}
      className="block bg-white border border-neutral-200 rounded-xl p-4 hover:shadow-md transition-shadow"
    >
      <div className="flex items-start justify-between gap-2 mb-1">
        <h3 className="font-semibold text-neutral-900 truncate">{place.businessName}</h3>
        {place.snapEbtReported && (
          <span className="inline-flex items-center gap-1 text-xs bg-green-50 text-green-700 px-2 py-0.5 rounded-full flex-shrink-0">
            <ShoppingBasket className="w-3 h-3" />
            SNAP/EBT
          </span>
        )}
      </div>

      {/* Hours Badge - Status */}
      <HoursStatusBadge status={hoursStatus} />

      {(place.deliveryOffered || place.pickupOffered) && (
        <div className="flex flex-wrap gap-1 mb-1.5">
          {place.deliveryOffered && (
            <span className="text-xs bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">Delivery</span>
          )}
          {place.pickupOffered && (
            <span className="text-xs bg-purple-50 text-purple-700 px-2 py-0.5 rounded-full">Pickup</span>
          )}
        </div>
      )}

      {place.description && (
        <p className="text-sm text-neutral-600 line-clamp-2 mb-2">{place.description}</p>
      )}

      <div className="space-y-1 text-sm text-neutral-600">
        {fullAddress && (
          <div className="flex items-start gap-1.5">
            <MapPin className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
            <span>{fullAddress}</span>
          </div>
        )}
        {place.phone && (
          <div className="flex items-center gap-1.5">
            <Phone className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{place.phone}</span>
          </div>
        )}
      </div>

      {/* Status message — bottom of the card */}
      <HoursStatusMessage status={hoursStatus} className="mt-3" wrap />
    </Link>
  );
}
