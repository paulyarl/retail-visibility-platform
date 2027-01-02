import { Suspense } from 'react';
import type { Metadata } from 'next';
import PlaceCategoryClient from './PlaceCategoryClient';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import marketIntelSurfaceService from '@/services/MarketIntelSurfaceService';
import { platformOrigin } from '@/lib/storefront-routing';
import type { DirectoryProductItem } from '@/app/directory/products/seo';
import { fetchBoostedProducts, mergeBoostedProducts } from '@/lib/shelf-boost';

export const dynamic = 'force-dynamic';

function formatCategoryName(slug: string): string {
  return decodeURIComponent(slug)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

async function fetchCategoryProofProducts(
  categoryName: string,
  city?: string,
): Promise<DirectoryProductItem[]> {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  if (!base) return [];

  const qs = new URLSearchParams({ category: categoryName, inStock: 'true', limit: '8' });
  if (city) qs.set('city', city);

  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/directory/products?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    return json?.data?.products || [];
  } catch {
    return [];
  }
}

async function fetchMergedCategoryProofProducts(
  categoryName: string,
  categorySlug: string,
  city?: string,
): Promise<DirectoryProductItem[]> {
  const [organic, boosted] = await Promise.all([
    fetchCategoryProofProducts(categoryName, city),
    fetchBoostedProducts({ category: categoryName, city, surfaceKey: `place_category:${categorySlug}` }),
  ]);
  return mergeBoostedProducts(organic, boosted);
}

interface PageProps {
  params: Promise<{ categorySlug: string }>;
  searchParams: Promise<{ city?: string; state?: string }>;
}

export async function generateMetadata({
  params,
  searchParams,
}: PageProps): Promise<Metadata> {
  const { categorySlug } = await params;
  const resolvedSearchParams = await searchParams;
  const city = resolvedSearchParams.city;
  const state = resolvedSearchParams.state;

  const categoryName = decodeURIComponent(categorySlug)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

  // With no city the page shows the national category view — fetch the
  // '__all__' (national) enrichment packet written by a national-scope
  // directory_enrichment campaign. Falls back to boilerplate when none exists.
  // A state that misses the market (?city=X&state=wrong) retries unscoped —
  // a unique market match still normalizes the canonical params below.
  let enrichment = city
    ? await placesBrowsePublicService.getCategoryEnrichment(categorySlug, city, state)
    : await placesBrowsePublicService.getCategoryEnrichment(categorySlug, '__all__');
  if (city && state && !enrichment) {
    enrichment = await placesBrowsePublicService.getCategoryEnrichment(categorySlug, city);
  }

  // Scoped + national listing counts drive the thin-market gate below and the
  // whole-shelf collapse. Both calls share the service's 5-min cache key with
  // the page component (and the national shelf's own render), so they cost no
  // extra request in practice.
  const [scopedPlaces, nationalPlaces] = city
    ? await Promise.all([
        placesBrowsePublicService.getPlacesByCategory(categorySlug, city).catch(() => null),
        placesBrowsePublicService.getPlacesByCategory(categorySlug).catch(() => null),
      ])
    : [null, null];
  const scopedCount = scopedPlaces?.count ?? 0;

  // Whole-shelf collapse: when the market holds the shelf's entire inventory
  // the scoped page is the national page verbatim — Google clusters them and
  // overrides the self-canonical ("Duplicate, Google chose different
  // canonical than user"). Declare the consolidation instead: canonicalize to
  // the national shelf. A second market joining the shelf flips the page back
  // to its parameterized self-canonical automatically.
  const wholeShelf =
    city != null && nationalPlaces != null && scopedCount >= nationalPlaces.count;

  // The city filter changes content, so it stays in the canonical; the
  // national view is the bare shelf URL. `?sort`/`?page` variants canonicalize
  // here too (spec §4.5). Params normalize to the enrichment market's stored
  // city/state so `?city=indianapolis` / `?state=Indiana` spellings collapse
  // onto one URL.
  const canonicalCity = enrichment?.market?.city ?? city;
  const canonicalState = enrichment?.market?.state ?? state;
  const canonical = `${platformOrigin()}/place/category/${categorySlug}${
    city && !wholeShelf
      ? `?city=${encodeURIComponent(canonicalCity ?? city)}${canonicalState ? `&state=${encodeURIComponent(canonicalState)}` : ''}`
      : ''
  }`;

  // Thin-market index gate (SHELF_TRAFFIC_GROWTH_SPEC P2): a city-scoped shelf
  // below 3 listings noindexes, mirroring the city page's `total >= 3` floor.
  // The national shelf stays indexable — it's the vocabulary anchor.
  const robots = city ? (scopedCount >= 3 ? undefined : { index: false, follow: true }) : undefined;

  if (enrichment?.market) {
    return {
      title: enrichment.effective.metaTitle,
      description: enrichment.effective.description,
      keywords: enrichment.effective.keywords,
      alternates: { canonical },
      robots,
      openGraph: {
        title: enrichment.effective.metaTitle,
        description: enrichment.effective.description,
        type: 'website',
      },
    };
  }

  const cityClause = city ? ` in ${city}` : '';
  const fallbackDescription = `Browse ${categoryName} businesses${cityClause} listed on VisibleShelf from public information. Find places near you and claim your listing.`;

  return {
    title: city
      ? `${categoryName}${cityClause}${state ? `, ${state}` : ''} — Places Directory — VisibleShelf`
      : `${categoryName} — Places Directory — VisibleShelf`,
    description: fallbackDescription,
    alternates: { canonical },
    robots,
    openGraph: {
      title: `${categoryName} — Places Directory — VisibleShelf`,
      description: `Browse ${categoryName} businesses listed on VisibleShelf.`,
      type: 'website',
    },
  };
}

export default async function PlaceCategoryPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;

  // Server-render the market intel teaser for SEO (§11.5).
  const city = resolvedSearchParams.city ?? '__all__';
  const state = resolvedSearchParams.state ?? null;
  const [marketIntelTeaser, placesResult, initialEnrichment, proofProducts] = await Promise.all([
    marketIntelSurfaceService
      .getCategoryTeaser(resolvedParams.categorySlug, city, state)
      .catch(() => null),
    // First page of the shelf — server-rendered detail links (spec §4.4.1).
    placesBrowsePublicService
      .getPlacesByCategory(resolvedParams.categorySlug, resolvedSearchParams.city)
      .catch(() => null),
    // The market's enrichment packet (spec R1) — lede + band land in SSR
    // HTML. Same cached call generateMetadata makes for this route+params.
    placesBrowsePublicService
      .getCategoryEnrichment(resolvedParams.categorySlug, city, state ?? undefined)
      .then((packet) =>
        packet ||
        (resolvedSearchParams.city
          ? placesBrowsePublicService
              .getCategoryEnrichment(resolvedParams.categorySlug, resolvedSearchParams.city)
              .catch(() => null)
          : null),
      )
      .catch(() => null),
    // Category-scoped projection proof — [] on failure, the strip renders nothing.
    fetchMergedCategoryProofProducts(
      formatCategoryName(resolvedParams.categorySlug),
      resolvedParams.categorySlug,
      resolvedSearchParams.city,
    ),
  ]);
  const initialPlaces = placesResult?.places ?? null;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-neutral-600 dark:text-neutral-400">Loading places...</p>
          </div>
        </div>
      }
    >
      <PlaceCategoryClient
        categorySlug={resolvedParams.categorySlug}
        city={resolvedSearchParams.city}
        state={resolvedSearchParams.state}
        marketIntelTeaser={marketIntelTeaser}
        initialPlaces={initialPlaces}
        initialEnrichment={initialEnrichment}
        proofProducts={proofProducts}
      />
    </Suspense>
  );
}
