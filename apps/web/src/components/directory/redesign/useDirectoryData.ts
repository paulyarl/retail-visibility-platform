'use client';

/**
 * useDirectoryData — Single shared hook for the directory home page.
 *
 * Encapsulates ALL logic currently spread across DirectoryClient.tsx:
 * - useDirectoryStores (store search/pagination/caching)
 * - Categories & store-types fetch via DirectorySingletonService
 * - Geolocation auto-detect + URL param sync
 * - Behavior tracking (page view + search)
 * - View-mode & page-size persistence (localStorage)
 * - Pagination handlers (router.push, not window.location.href)
 *
 * Every layout variant (discovery / editorial / immersive) consumes the
 * same returned DirectoryData object — no variant fetches independently.
 */

import { useEffect, useState, useRef, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useDirectoryStores } from '@/hooks/useDirectoryStores';
import { directoryService } from '@/services/DirectorySingletonService';
import type { DirectoryCategory } from '@/services/DirectorySingletonService';
import { recommendationsService } from '@/services/RecommendationsSingletonService';
import placesBrowsePublicService, {
  type CategoryEnrichmentResponse,
  type LocationEnrichmentResponse,
} from '@/services/PlacesBrowsePublicService';
import type { DirectoryShelfIndexEntry } from '@/lib/directory-shelves';
import { externalApiService } from '@/services/ExternalApiService';
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import { useActiveFeatured } from '@/hooks/useActiveFeatured';
import type {
  DirectoryData,
  DirectoryViewMode,
  DirectoryStoreType,
  DirectoryLocation,
  DirectoryUserLocation,
  DirectoryPaginationInfo,
  DirectoryCounts,
} from './types';
import { clientLogger } from '@/lib/client-logger';

// ---------------------------------------------------------------------------
// Cache config for categories & store types (localStorage with TTL)
// ---------------------------------------------------------------------------

const CACHE_CONFIG = {
  categories: {
    key: 'directory-categories',
    ttl: 24 * 60 * 60 * 1000, // 24 hours
  },
  storeTypes: {
    key: 'directory-store-types',
    ttl: 24 * 60 * 60 * 1000, // 24 hours
  },
};

function getCachedData<T>(key: string): T | null {
  try {
    const cached = localStorage.getItem(key);
    if (!cached) return null;
    const { data, timestamp } = JSON.parse(cached);
    const config = Object.values(CACHE_CONFIG).find((c) => c.key === key);
    if (!config || Date.now() - timestamp > config.ttl) {
      localStorage.removeItem(key);
      return null;
    }
    return data as T;
  } catch {
    return null;
  }
}

function setCachedData(key: string, data: unknown): void {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ data, timestamp: Date.now() }),
    );
  } catch {
    // ignore quota errors
  }
}

// ---------------------------------------------------------------------------
// Geolocation utility (extracted from DirectoryClient)
// ---------------------------------------------------------------------------

async function getUserLocation(): Promise<DirectoryUserLocation | null> {
  try {
    if (typeof window !== 'undefined' && 'geolocation' in navigator) {
      const position = await new Promise<GeolocationPosition>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            timeout: 10000,
            enableHighAccuracy: true,
          });
        },
      );

      const { latitude, longitude } = position.coords;
      const data = await externalApiService.reverseGeocode(latitude, longitude);

      if (!data) {
        return { latitude, longitude, city: 'Unknown', state: 'Unknown' };
      }

      const address = data.address || {};
      const city =
        address.city || address.town || address.village || 'Unknown';
      const state = address.state || 'Unknown';

      return { latitude, longitude, city, state };
    }
  } catch {
    // fall through to IP-based
  }

  // Fallback to IP-based location
  try {
    const getUserIdFromContext = () => {
      const userId =
        localStorage.getItem('userId') ||
        sessionStorage.getItem('userId');
      if (userId) return userId;
      const cookies = document.cookie.split(';');
      const userIdCookie = cookies.find((cookie) =>
        cookie.trim().startsWith('userId='),
      );
      if (userIdCookie) return userIdCookie.split('=')[1]?.trim();
      return null;
    };

    const getSessionIdFromContext = () => {
      let sessionId = sessionStorage.getItem('sessionId');
      if (!sessionId) {
        sessionId =
          'session_' +
          Date.now() +
          '_' +
          Math.random().toString(36).substr(2, 9);
        sessionStorage.setItem('sessionId', sessionId);
      }
      return sessionId;
    };

    const userId = getUserIdFromContext();
    const sessionId = getSessionIdFromContext();
    const userContext = userId || sessionId || 'anonymous';
    const cacheKey = `ip-geolocation-${userContext}`;

    const ipLocation = await externalApiService.getIpGeolocation(cacheKey);

    if (!ipLocation || !ipLocation.latitude || !ipLocation.longitude) {
      return null;
    }

    return {
      latitude: ipLocation.latitude,
      longitude: ipLocation.longitude,
      city: ipLocation.city || 'Unknown',
      state: ipLocation.region || 'Unknown',
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useDirectoryData(): DirectoryData {
  const searchParams = useSearchParams();
  const router = useRouter();

  // --- URL-derived params ---
  const searchQuery =
    searchParams.get('q') || searchParams.get('search') || null;
  const activeCategory = searchParams.get('category') || null;
  const activeCity = searchParams.get('city');
  const activeState = searchParams.get('state');
  const activeSort = searchParams.get('sort') || 'activity';
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const hasLocation = !!(latParam && lngParam);
  const pageParam = searchParams.get('page')
    ? parseInt(searchParams.get('page')!, 10)
    : 1;
  const limitParam = searchParams.get('limit')
    ? parseInt(searchParams.get('limit')!, 10)
    : 24;

  // --- Store data via useDirectoryStores ---
  const {
    stores,
    loading,
    error,
    pagination,
    openNowCount,
    refetch,
  } = useDirectoryStores({
    search: searchQuery || undefined,
    category: activeCategory || undefined,
    city: activeCity || undefined,
    state: activeState || undefined,
    minRating: searchParams.get('minRating') || undefined,
    openNow: searchParams.get('openNow') === 'true' || undefined,
    claim: searchParams.get('claim') || undefined,
    lat:
      activeSort === 'distance' && latParam
        ? parseFloat(latParam)
        : undefined,
    lng:
      activeSort === 'distance' && lngParam
        ? parseFloat(lngParam)
        : undefined,
    sort: activeSort,
    page: pageParam,
    limit: limitParam,
  });

  // --- Categories & store types ---
  const [categories, setCategories] = useState<DirectoryCategory[]>([]);
  const [storeTypes, setStoreTypes] = useState<DirectoryStoreType[]>([]);

  // --- Locations derived from the current listings (MV data) ---
  // Recomputed only while no city/state filter is active, so the option list
  // persists while a location filter narrows the result set.
  const [locations, setLocations] = useState<DirectoryLocation[]>([]);
  const hasLocationFilter = !!(activeCity || activeState);
  useEffect(() => {
    if (hasLocationFilter) return;
    const byKey = new Map<string, DirectoryLocation>();
    for (const store of stores) {
      if (!store.city || !store.state) continue;
      const key = `${store.city}|${store.state}`;
      const existing = byKey.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        byKey.set(key, { city: store.city, state: store.state, count: 1 });
      }
    }
    const derived = Array.from(byKey.values()).sort(
      (a, b) => b.count - a.count || a.city.localeCompare(b.city),
    );
    setLocations(derived);
  }, [stores, hasLocationFilter]);

  // --- User location ---
  const [userLocation, setUserLocation] =
    useState<DirectoryUserLocation | null>(null);

  // --- Category enrichment packet (only while ?category= filters the view) ---
  const [categoryEnrichment, setCategoryEnrichment] =
    useState<CategoryEnrichmentResponse | null>(null);
  const [categoryShelfIndex, setCategoryShelfIndex] = useState<
    DirectoryShelfIndexEntry[]
  >([]);

  const [categoryCities, setCategoryCities] = useState<
    { city: string; state: string; count: number }[]
  >([]);

  // --- Location enrichment packet (market-resolved, no ?category= active) ---
  const [locationEnrichment, setLocationEnrichment] =
    useState<LocationEnrichmentResponse | null>(null);
  const [locationShelfIndex, setLocationShelfIndex] = useState<
    DirectoryShelfIndexEntry[]
  >([]);
  const [nearbyMarkets, setNearbyMarkets] = useState<
    { city: string; state: string; count: number }[]
  >([]);

  // --- UI state ---
  const [viewMode, setViewModeState] = useState<DirectoryViewMode>('grid');
  const [pageSize, setPageSizeState] = useState(24);

  // --- Track searches to avoid duplicate events ---
  const trackedSearchesRef = useRef<Set<string>>(new Set());

  // --- Hydration: load persisted view mode & page size ---
  useEffect(() => {
    const savedView = localStorage.getItem('directory-view-mode');
    if (
      savedView &&
      ['grid', 'list', 'map'].includes(savedView)
    ) {
      setViewModeState(savedView as DirectoryViewMode);
    }
    const savedPageSize = localStorage.getItem('directory-page-size');
    if (
      savedPageSize &&
      [12, 24, 48, 96].includes(Number(savedPageSize))
    ) {
      setPageSizeState(Number(savedPageSize));
    }

    // Track directory page view
    trackBehaviorClient({
      entityType: 'category',
      entityId: 'directory_home',
      entityName: 'Directory Home',
      pageType: 'directory_home',
    });
  }, []);

  // --- Auto-detect location on first visit ---
  useEffect(() => {
    if (latParam && lngParam) return; // already has location
    const autoLocationDisabled = localStorage.getItem(
      'directory-auto-location-disabled',
    );
    if (autoLocationDisabled === 'true') return;

    getUserLocation()
      .then((location) => {
        if (location) {
          setUserLocation(location);
          const params = new URLSearchParams(searchParams.toString());
          params.set('lat', location.latitude.toString());
          params.set('lng', location.longitude.toString());
          params.set('sort', 'distance');
          router.replace(`?${params.toString()}`, { scroll: false });
        }
      })
      .catch(() => {
        // non-fatal
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Fetch categories & store types ---
  useEffect(() => {
    const fetchFilters = async () => {
      try {
        // Start non-blocking location detection for UI display
        getUserLocation()
          .then((loc) => setUserLocation(loc))
          .catch(() => setUserLocation(null));

        // Categories — clear cache to force fresh (matches existing behavior)
        if (typeof window !== 'undefined') {
          localStorage.removeItem(CACHE_CONFIG.categories.key);
        }
        const cats = getCachedData<DirectoryCategory[]>(
          CACHE_CONFIG.categories.key,
        );
        if (!cats || cats.length === 0) {
          const categoriesData =
            await directoryService.getDirectoryCategories();
          if (categoriesData) {
            setCategories(categoriesData);
          } else {
            setCategories([]);
          }
        }

        // Store types — clear cache to force fresh (matches existing behavior)
        if (typeof window !== 'undefined') {
          localStorage.removeItem(CACHE_CONFIG.storeTypes.key);
        }
        let types = getCachedData<DirectoryStoreType[]>(
          CACHE_CONFIG.storeTypes.key,
        );
        if (!types) {
          const typesData =
            await directoryService.getDirectoryStoreTypes();
          if (typesData) {
            types = typesData as DirectoryStoreType[];
          } else {
            types = [];
          }
        }
        setStoreTypes(types || []);
      } catch (err) {
        clientLogger.error('Error fetching filters:', { detail: err });
      }
    };

    fetchFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // --- Category enrichment packet ---
  // While ?category= filters the view, resolve the market packet the same way
  // the canonical category page does: the visitor's resolved city packet when
  // one exists (the city lane of the rollout), national '__all__' as the floor.
  useEffect(() => {
    if (!activeCategory) {
      setCategoryEnrichment(null);
      setCategoryCities([]);
      return;
    }
    let cancelled = false;
    const city = userLocation?.city;
    const state = userLocation?.state;
    const hasResolvedMarket =
      !!city && !!state && city !== 'Unknown' && state !== 'Unknown';

    (async () => {
      const [national, mv, local, cities] = await Promise.all([
        placesBrowsePublicService.getCategoryEnrichment(activeCategory, '__all__'),
        recommendationsService.getDirectoryMVCategories(),
        hasResolvedMarket
          ? placesBrowsePublicService.getCategoryEnrichment(activeCategory, city, state)
          : Promise.resolve(null),
        // "Top cities" hero chips — per-city listing counts for this
        // category (parity with the place category shelf hero).
        recommendationsService.getLocations(activeCategory).catch(() => null),
      ]);
      if (cancelled) return;
      setCategoryShelfIndex(mv?.categories ?? []);
      setCategoryEnrichment(local ?? national);
      setCategoryCities(cities?.locations ?? []);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeCategory, userLocation?.city, userLocation?.state]);

  // --- Location enrichment packet ---
  // City parity with /place/city/[citySlug]: while a market is resolved —
  // explicit ?city=&state= win, the visitor's auto-detected location as the
  // floor — and no category filter is active (the category band is already
  // market-aware and takes precedence), fetch the ('__location__', city,
  // state) packet + the MV shelf index for the "Explore shelves" rail.
  const marketCity =
    activeCity && activeCity !== 'Unknown'
      ? activeCity
      : userLocation?.city && userLocation.city !== 'Unknown'
        ? userLocation.city
        : null;
  const marketState =
    activeState && activeState !== 'Unknown'
      ? activeState
      : userLocation?.state && userLocation.state !== 'Unknown'
        ? userLocation.state
        : null;

  useEffect(() => {
    if (activeCategory || !marketCity || !marketState) {
      setLocationEnrichment(null);
      setLocationShelfIndex([]);
      setNearbyMarkets([]);
      return;
    }
    let cancelled = false;
    (async () => {
      const [packet, mv, locs] = await Promise.all([
        placesBrowsePublicService.getLocationEnrichment(marketCity, marketState),
        recommendationsService.getDirectoryMVCategories(),
        recommendationsService.getLocations().catch(() => null),
      ]);
      if (cancelled) return;
      setLocationEnrichment(packet);
      setLocationShelfIndex(mv?.categories ?? []);
      // "Explore markets" rail — same resolution as /directory/location:
      // every other market with listings, nearest-neighbor ordering is the
      // API's own order; capped at 6.
      setNearbyMarkets(
        (locs?.locations ?? [])
          .filter(
            (loc: any) =>
              loc.city.toLowerCase() !== marketCity.toLowerCase() ||
              loc.state.toLowerCase() !== marketState.toLowerCase(),
          )
          .slice(0, 6),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCategory, marketCity, marketState]);

  // --- Track search behavior (once per unique search) ---
  useEffect(() => {
    if (latParam && lngParam && activeSort === 'distance') {
      const searchKey = `near-me-${latParam}-${lngParam}`;
      if (!trackedSearchesRef.current.has(searchKey)) {
        trackedSearchesRef.current.add(searchKey);
        trackBehaviorClient({
          entityType: 'search',
          entityId: searchKey,
          entityName: 'Near Me Search',
          pageType: 'search_results',
          context: {
            searchType: 'location',
            latitude: parseFloat(latParam),
            longitude: parseFloat(lngParam),
            sort: activeSort,
          },
        });
      }
    } else if (searchQuery) {
      const searchKey = `search-${searchQuery}`;
      if (!trackedSearchesRef.current.has(searchKey)) {
        trackedSearchesRef.current.add(searchKey);
        trackBehaviorClient({
          entityType: 'search',
          entityId: searchKey,
          entityName: searchQuery,
          pageType: 'search_results',
          context: {
            searchType: 'text',
            query: searchQuery,
          },
        });
      }
    }
  }, [latParam, lngParam, activeSort, searchQuery]);

  // --- Handlers ---

  const setViewMode = useCallback((mode: DirectoryViewMode) => {
    setViewModeState(mode);
    localStorage.setItem('directory-view-mode', mode);
  }, []);

  const setPageSize = useCallback((size: number) => {
    setPageSizeState(size);
    localStorage.setItem('directory-page-size', size.toString());
  }, []);

  const handlePageChange = useCallback(
    (page: number) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set('page', page.toString());
      router.push(`/directory?${params.toString()}`, { scroll: true });
    },
    [searchParams, router],
  );

  // --- Derived counts ---
  // The hero chips describe the whole filtered result set, so totals and the
  // open-now count come from the API rather than the current page slice.
  const counts: DirectoryCounts = {
    totalStores: pagination?.totalItems ?? stores.length,
    totalCategories: categories.length,
    openNowCount,
  };

  const hasActiveQuery = !!(
    searchQuery ||
    activeCategory ||
    activeCity ||
    activeState ||
    searchParams.get('storeType') ||
    searchParams.get('minRating') ||
    searchParams.get('claim') ||
    searchParams.get('openNow') === 'true' ||
    searchParams.get('q') ||
    searchParams.get('search')
  );

  // --- Active featured (cross-tenant, for directory home spotlight) ---
  const { data: activeFeatured } = useActiveFeatured(null, 'directory_home', { limit: 8 });

  // --- Normalized pagination ---
  const normalizedPagination: DirectoryPaginationInfo | null = pagination
    ? {
        page: pagination.page,
        limit: pagination.limit,
        totalItems: pagination.totalItems,
        totalPages: pagination.totalPages,
        hasNext: pagination.hasNext,
        hasPrev: pagination.hasPrev,
      }
    : null;

  return {
    stores,
    loading,
    error,
    pagination: normalizedPagination,
    categories,
    storeTypes,
    locations,
    userLocation,
    viewMode,
    pageSize,
    counts,
    searchQuery,
    activeCategory,
    activeCity,
    activeState,
    activeSort,
    hasLocation,
    hasActiveQuery,
    categoryEnrichment,
    categoryShelfIndex,
    locationEnrichment,
    locationShelfIndex,
    nearbyMarkets,
    categoryCities,
    marketCity,
    marketState,
    activeFeatured: activeFeatured ?? undefined,
    setViewMode,
    setPageSize,
    handlePageChange,
    refetch,
  };
}
