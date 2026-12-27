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
  const enrichment = city
    ? await placesBrowsePublicService.getCategoryEnrichment(categorySlug, city, state)
    : await placesBrowsePublicService.getCategoryEnrichment(categorySlug, '__all__');

  // The city filter changes content, so it stays in the canonical; the
  // national view is the bare shelf URL. `?sort`/`?page` variants canonicalize
  // here too (spec §4.5).
  const canonical = `${platformOrigin()}/place/category/${categorySlug}${
    city
      ? `?city=${encodeURIComponent(city)}${state ? `&state=${encodeURIComponent(state)}` : ''}`
      : ''
  }`;

  // Thin-market index gate (SHELF_TRAFFIC_GROWTH_SPEC P2): a city-scoped shelf
  // below 3 listings noindexes, mirroring the city page's `total >= 3` floor.
  // The national shelf stays indexable — it's the vocabulary anchor. The
  // scoped fetch shares the service's 5-min cache key with the page component,
  // so this costs no extra request in practice.
  const robots = city
    ? ((await placesBrowsePublicService
        .getPlacesByCategory(categorySlug, city)
        .catch(() => null))?.count ?? 0) >= 3
      ? undefined
      : { index: false, follow: true }
    : undefined;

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
    title: `${categoryName} — Places Directory — VisibleShelf`,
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
  const [marketIntelTeaser, placesResult, proofProducts] = await Promise.all([
    marketIntelSurfaceService
      .getCategoryTeaser(resolvedParams.categorySlug, city, state)
      .catch(() => null),
    // First page of the shelf — server-rendered detail links (spec §4.4.1).
    placesBrowsePublicService
      .getPlacesByCategory(resolvedParams.categorySlug, resolvedSearchParams.city)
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
        proofProducts={proofProducts}
      />
    </Suspense>
  );
}
