import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildPlaceNav } from '@/lib/page-sections/nav';

import { getPlacePageData } from '../lib/placeData';
import PlaceSubPageClient from '../lib/PlaceSubPageClient';

export const dynamic = 'force-dynamic';

interface PlacePhotosPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ shelf?: string | string[] }>;
}

export async function generateMetadata({ params }: PlacePhotosPageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${slug} - Photos` };
}

export default async function PlacePhotosPage({ params, searchParams }: PlacePhotosPageProps) {
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const shelfParam = Array.isArray(resolvedSearchParams?.shelf)
    ? resolvedSearchParams.shelf[0]
    : resolvedSearchParams?.shelf;
  const data = await getPlacePageData(slug, shelfParam, '/photos');

  const storedSections = (data.dirEntryOpts as any)?.merchantPreferences?.sections ?? null;
  const pageConfig = mergeWithDefaults('place', 'photos', storedSections?.photos);
  if (!pageConfig.enabled) notFound();

  return (
    <PlaceSubPageClient
      {...data}
      sections={pageConfig.sections || []}
      pageKey="photos"
      nav={buildPlaceNav(storedSections, data.listing?.slug || slug).map((item) => ({
        ...item,
        href: `${item.href}${shelfParam ? `?shelf=${encodeURIComponent(shelfParam)}` : ''}`,
      }))}
      pageLabel={pageConfig.label || 'Photos'}
    />
  );
}
