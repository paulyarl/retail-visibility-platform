import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildPlaceNav } from '@/lib/page-sections/nav';

import { getPlacePageData } from '../lib/placeData';
import PlaceSubPageClient from '../lib/PlaceSubPageClient';

export const dynamic = 'force-dynamic';

interface PlaceAboutPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PlaceAboutPageProps): Promise<Metadata> {
  const { slug } = await params;
  return { title: `${slug} - About` };
}

export default async function PlaceAboutPage({ params }: PlaceAboutPageProps) {
  const { slug } = await params;
  const data = await getPlacePageData(slug, undefined, '/about');

  const storedSections = (data.dirEntryOpts as any)?.merchantPreferences?.sections ?? null;
  const pageConfig = mergeWithDefaults('place', 'about', storedSections?.about);
  if (!pageConfig.enabled) notFound();

  return (
    <PlaceSubPageClient
      {...data}
      sections={pageConfig.sections || []}
      pageKey="about"
      nav={buildPlaceNav(storedSections, data.slugForRelated || slug)}
      pageLabel={pageConfig.label || 'About'}
    />
  );
}
