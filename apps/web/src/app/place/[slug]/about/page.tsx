import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildPlaceNav } from '@/lib/page-sections/nav';

import { getCachedPlacePageData } from '../lib/placeData';
import PlaceSubPageClient from '../lib/PlaceSubPageClient';

export const dynamic = 'force-dynamic';

interface PlaceAboutPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ shelf?: string | string[] }>;
}

export async function generateMetadata({ params, searchParams }: PlaceAboutPageProps): Promise<Metadata> {
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const shelfParam = Array.isArray(resolvedSearchParams?.shelf)
    ? resolvedSearchParams.shelf[0]
    : resolvedSearchParams?.shelf;
  try {
    const data = await getCachedPlacePageData(slug, shelfParam, '/about');
    const name = data.listing?.displayName || data.listing?.businessName;
    if (name) return { title: `${name} - About` };
  } catch {
    // fall through to the slug title — metadata must never error the page
  }
  return { title: `${slug} - About` };
}

export default async function PlaceAboutPage({ params, searchParams }: PlaceAboutPageProps) {
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const shelfParam = Array.isArray(resolvedSearchParams?.shelf)
    ? resolvedSearchParams.shelf[0]
    : resolvedSearchParams?.shelf;
  const data = await getCachedPlacePageData(slug, shelfParam, '/about');

  const storedSections = (data.dirEntryOpts as any)?.merchantPreferences?.sections ?? null;
  const pageConfig = mergeWithDefaults('place', 'about', storedSections?.about);
  if (!pageConfig.enabled) notFound();

  return (
    <PlaceSubPageClient
      {...data}
      sections={pageConfig.sections || []}
      pageKey="about"
      nav={buildPlaceNav(storedSections, data.listing?.slug || slug)
        .filter((item) => !(item.href.endsWith('/photos') && (data.listing as any)?.photoCount === 0))
        .map((item) => ({
          ...item,
          href: `${item.href}${shelfParam ? `?shelf=${encodeURIComponent(shelfParam)}` : ''}`,
        }))}
      pageLabel={pageConfig.label || 'About'}
    />
  );
}
