import { Suspense } from 'react';
import type { Metadata } from 'next';
import CategoryViewClient from './CategoryViewClient';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import marketIntelSurfaceService from '@/services/MarketIntelSurfaceService';
import { platformOrigin } from '@/lib/storefront-routing';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{
    categorySlug: string;
  }>;
  searchParams: Promise<{
    lat?: string;
    lng?: string;
    radius?: string;
    page?: string;
  }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { categorySlug } = await params;

  // This is the national (city-agnostic) category view — consume the
  // '__all__' enrichment packet written by a national directory_enrichment
  // campaign. Falls back to a default title when no packet exists.
  const enrichment = await placesBrowsePublicService.getCategoryEnrichment(categorySlug, '__all__');
  // Legacy duplicate of /place/category/{slug} — same national shelf and the
  // same '__all__' packet — so it consolidates there, not self-canonicals
  // (canonicalize, not redirect: tenant links may still land here).
  const canonical = `${platformOrigin()}/place/category/${categorySlug}`;
  if (enrichment?.market) {
    return {
      title: enrichment.effective.metaTitle,
      description: enrichment.effective.description,
      keywords: enrichment.effective.keywords,
      alternates: { canonical },
      openGraph: {
        title: enrichment.effective.metaTitle,
        description: enrichment.effective.description,
        type: 'website',
      },
    };
  }

  const categoryName = decodeURIComponent(categorySlug)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  return {
    title: `${categoryName} — Directory — VisibleShelf`,
    description: `Browse ${categoryName} businesses listed on VisibleShelf.`,
    alternates: { canonical },
  };
}

export default async function CategoryViewPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = await searchParams;

  // Server-render the market intel teaser for SEO (§12.3/§11.5) + the
  // '__all__' enrichment packet (spec R1) so the lede/band land in the SSR
  // HTML. The service's 5-min cache shares the call with generateMetadata.
  const [marketIntelTeaser, initialEnrichment] = await Promise.all([
    marketIntelSurfaceService
      .getCategoryTeaser(resolvedParams.categorySlug, '__all__', null)
      .catch(() => null),
    placesBrowsePublicService
      .getCategoryEnrichment(resolvedParams.categorySlug, '__all__')
      .catch(() => null),
  ]);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-neutral-600 dark:text-neutral-400">
              Loading category...
            </p>
          </div>
        </div>
      }
    >
      <CategoryViewClient
        categorySlug={resolvedParams.categorySlug}
        searchParams={resolvedSearchParams}
        marketIntelTeaser={marketIntelTeaser}
        initialEnrichment={initialEnrichment}
      />
    </Suspense>
  );
}
