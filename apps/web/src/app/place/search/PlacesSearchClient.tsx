'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { PublicApiSingleton } from '@/providers/base/PublicApiSingleton';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import HoursStatusMessage from '@/components/storefront/HoursStatusMessage';
import EmojiIcon from '@/components/shared/EmojiIcon';

interface PlaceResult {
  id: string;
  tenantId?: string | null;
  businessName: string;
  slug: string;
  address: string;
  city: string;
  state: string;
  phone: string | null;
  snapEbtReported: boolean;
  deliveryOffered: boolean;
  pickupOffered: boolean;
  category: string;
  categorySlug: string;
  iconEmoji: string | null;
  logoUrl: string | null;
  description: string | null;
  attributes?: Array<{ key?: string; label?: string; ownerConfirmed?: boolean; sourcePlatform?: string }>;
  productMatch?: boolean;
  /** 'claimed' links to /directory/{slug}; absent/'directory_seed' to /place/{slug}. */
  listingOrigin?: string | null;
}

interface SearchResponse {
  places: PlaceResult[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
}

class PlacesSearchService extends PublicApiSingleton {
  private static instance: PlacesSearchService;
  private constructor() { super('places-search', { ttl: 0 }); }
  static getInstance() {
    if (!PlacesSearchService.instance) PlacesSearchService.instance = new PlacesSearchService();
    return PlacesSearchService.instance;
  }

  async search(params: { q?: string; category?: string; city?: string; snapEbt?: boolean; delivery?: boolean; pickup?: boolean; sort?: string; page?: number }): Promise<SearchResponse | null> {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category) qs.set('category', params.category);
    if (params.city) qs.set('city', params.city);
    if (params.snapEbt) qs.set('snapEbt', 'true');
    if (params.delivery) qs.set('delivery', 'true');
    if (params.pickup) qs.set('pickup', 'true');
    if (params.sort) qs.set('sort', params.sort);
    if (params.page) qs.set('page', String(params.page));
    qs.set('perPage', '24');

    try {
      const result = await this.makeDefaultRequest<any>(
        `/api/public/directory/places/search?${qs.toString()}`,
        { method: 'GET' },
        undefined,
        0,
      );
      const data = result.data?.data ?? result.data;
      return data as SearchResponse;
    } catch {
      return null;
    }
  }

  async logSearchDemand(input: { searchQuery: string; resolvedCategory?: string; resolvedCity?: string; resultCount: number }): Promise<void> {
    try {
      await this.makeDefaultRequest<any>(
        `/api/public/directory/search-demand`,
        { method: 'POST', body: JSON.stringify(input) },
        undefined,
        0,
      );
    } catch {
      // Best-effort — silently fail
    }
  }
}

const searchService = PlacesSearchService.getInstance();

function ownerConfirmedProductLines(place: PlaceResult): string[] {
  return (Array.isArray(place.attributes) ? place.attributes : [])
    .filter((attr) =>
      typeof attr?.key === 'string'
      && attr.key.startsWith('carries_')
      && (attr.ownerConfirmed === true || ['owner_confirmed', 'owner_intake', 'owner_claim'].includes(String(attr.sourcePlatform || '')))
      && typeof attr.label === 'string',
    )
    .map((attr) => attr.label as string);
}

export default function PlacesSearchClient() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const city = searchParams.get('city') || '';
  const snapEbt = searchParams.get('snapEbt') === 'true';
  const delivery = searchParams.get('delivery') === 'true';
  const pickup = searchParams.get('pickup') === 'true';
  const sort = searchParams.get('sort') || 'name';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const [searchInput, setSearchInput] = useState(q);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const doSearch = useCallback(async () => {
    setLoading(true);
    const data = await searchService.search({ q, category, city, snapEbt, delivery, pickup, sort, page });
    setResults(data);
    setLoading(false);

    // Log search demand for zero-result or low-result searches (Sprint 7)
    if (data && data.total < 5 && q) {
      try {
        await searchService.logSearchDemand({
          searchQuery: q,
          resolvedCategory: category || undefined,
          resolvedCity: city || undefined,
          resultCount: data.total,
        });
      } catch {
        // Silently fail — demand logging is best-effort
      }
    }
  }, [q, category, city, snapEbt, delivery, pickup, sort, page]);

  useEffect(() => { doSearch(); }, [doSearch]);

  const updateParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) params.set(key, value); else params.delete(key);
    if (key !== 'page') params.delete('page');
    router.push(`/place/search?${params.toString()}`);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateParam('q', searchInput);
  };

  return (
    <div className="bg-neutral-50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Search panel */}
        <form
          onSubmit={handleSearch}
          className="bg-white border border-neutral-200 rounded-2xl p-4 sm:p-6 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by business, city, category, or product..."
              aria-label="Search places"
              className="flex-1 px-4 py-3 border border-neutral-300 rounded-lg text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-violet-600 text-white rounded-lg hover:bg-violet-700 font-medium transition-colors"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              Search
            </button>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-neutral-100">
            <input
              type="text"
              value={city}
              onChange={(e) => updateParam('city', e.target.value)}
              placeholder="City"
              aria-label="Filter by city"
              className="px-3 py-2 border border-neutral-300 rounded-lg text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
            <input
              type="text"
              value={category}
              onChange={(e) => updateParam('category', e.target.value)}
              placeholder="Category"
              aria-label="Filter by category"
              className="px-3 py-2 border border-neutral-300 rounded-lg text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            />
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={snapEbt}
                onChange={(e) => updateParam('snapEbt', e.target.checked ? 'true' : '')}
                className="rounded accent-violet-600"
              />
              SNAP/EBT only
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={delivery}
                onChange={(e) => updateParam('delivery', e.target.checked ? 'true' : '')}
                className="rounded accent-violet-600"
              />
              Delivery only
            </label>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="checkbox"
                checked={pickup}
                onChange={(e) => updateParam('pickup', e.target.checked ? 'true' : '')}
                className="rounded accent-violet-600"
              />
              Pickup only
            </label>
            <select
              value={sort}
              onChange={(e) => updateParam('sort', e.target.value)}
              aria-label="Sort results"
              className="px-3 py-2 border border-neutral-300 rounded-lg text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent"
            >
              <option value="name">Name (A-Z)</option>
              <option value="city">City</option>
              <option value="recent">Recently Added</option>
              <option value="snap">SNAP/EBT First</option>
            </select>
          </div>
        </form>

        {/* Results */}
        <div className="mt-8">
          {loading && <p className="text-neutral-500">Loading...</p>}
          {!loading && results && results.places.length === 0 && (
            <div className="rounded-xl border border-dashed border-neutral-300 bg-white p-8 text-center">
              <p className="text-neutral-700 font-medium">No places found.</p>
              <p className="text-sm text-neutral-500 mt-1">
                Try a different search, or add the business below so it shows up next time.
              </p>
            </div>
          )}
          {!loading && results && results.places.length > 0 && (
            <>
              <p className="text-sm text-neutral-500 mb-4">
                {results.total} result{results.total !== 1 ? 's' : ''}
                {q && ` for "${q}"`}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {results.places.map((p) => (
                  <SearchPlaceCard key={p.id} place={p} />
                ))}
              </div>

              {/* Pagination */}
              {results.totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-8">
                  {page > 1 && (
                    <button
                      onClick={() => updateParam('page', String(page - 1))}
                      className="px-3 py-2 border border-neutral-300 rounded-lg text-sm text-neutral-700 bg-white hover:bg-neutral-50"
                    >
                      ← Prev
                    </button>
                  )}
                  <span className="text-sm text-neutral-600">
                    Page {page} of {results.totalPages}
                  </span>
                  {page < results.totalPages && (
                    <button
                      onClick={() => updateParam('page', String(page + 1))}
                      className="px-3 py-2 border border-neutral-300 rounded-lg text-sm text-neutral-700 bg-white hover:bg-neutral-50"
                    >
                      Next →
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ====================
// SearchPlaceCard — result card; hooks live here so each card can fetch its
// own cached hours status.
// ====================

function SearchPlaceCard({ place: p }: { place: PlaceResult }) {
  const { status: hoursStatus } = useStoreStatus(p.tenantId ?? undefined, true);

  return (
    <Link
      href={`/${p.listingOrigin === 'claimed' ? 'directory' : 'place'}/${p.slug}?source=search`}
      className="bg-white border border-neutral-200 rounded-xl p-4 hover:border-violet-300 hover:shadow-md transition-all"
    >
      <div className="flex items-start gap-3">
        {p.iconEmoji && <EmojiIcon emoji={p.iconEmoji} alt={p.category} className="w-6 h-6" />}
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-neutral-900 truncate">{p.businessName}</h3>
          <p className="text-sm text-neutral-500">{p.category}</p>
          <p className="text-sm text-neutral-600 mt-1">{p.city}, {p.state}</p>
          <div className="mt-1.5">
            <HoursStatusBadge status={hoursStatus} />
          </div>
          {ownerConfirmedProductLines(p).slice(0, 2).map((label) => (
            <span
              key={label}
              className="inline-block mt-2 mr-1 text-xs bg-teal-50 text-teal-700 px-2 py-0.5 rounded-full"
              title="Owner-confirmed carried-product line — not live inventory"
            >
              Carries {label}
            </span>
          ))}
          {p.snapEbtReported && (
            <span className="inline-block mt-2 text-xs bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
              SNAP/EBT
            </span>
          )}
          {p.deliveryOffered && (
            <span className="inline-block mt-2 ml-1 text-xs bg-violet-50 text-violet-700 px-2 py-0.5 rounded-full">
              Delivery
            </span>
          )}
          {p.pickupOffered && (
            <span className="inline-block mt-2 ml-1 text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded-full">
              Pickup
            </span>
          )}
          <HoursStatusMessage status={hoursStatus} className="mt-2" />
        </div>
      </div>
    </Link>
  );
}
