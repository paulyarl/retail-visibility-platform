import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { getConsolidatedDirectoryData, getDirectoryEntryBundle } from '../lib/entryData';
import { mergeWithDefaults } from '@/lib/page-sections/defaults';
import { buildDirectoryNav } from '@/lib/page-sections/nav';
import type { SectionsConfig } from '@/lib/page-sections/types';
import EntrySubPageClient from '../lib/EntrySubPageClient';

export const dynamic = 'force-dynamic';

interface DirectoryReviewsPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: DirectoryReviewsPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getConsolidatedDirectoryData(slug);
  const name = result?.type === 'listing' ? result.data.listing?.businessName : null;
  return { title: name ? `${name} - Reviews` : 'Reviews' };
}

export default async function DirectoryReviewsPage({ params }: DirectoryReviewsPageProps) {
  const { slug: identifier } = await params;
  const result = await getConsolidatedDirectoryData(identifier);
  if (!result || result.type !== 'listing') notFound();

  const bundle = await getDirectoryEntryBundle(identifier, result.data);
  const stored = (bundle.directoryEntryOptions?.merchantPreferences?.sections ?? null) as SectionsConfig | null;
  const pageConfig = mergeWithDefaults('directory', 'reviews', stored?.reviews);
  if (!pageConfig.enabled) notFound();

  const nav = buildDirectoryNav(stored, bundle.listing.slug || identifier);

  return (
    <EntrySubPageClient
      identifier={identifier}
      consolidatedData={result.data}
      tenantLogo={bundle.tenantLogo}
      businessProfile={bundle.businessProfile}
      businessHours={bundle.businessHours}
      relatedProducts={bundle.relatedProducts}
      storefrontCategories={bundle.storefrontCategories}
      actualProductCount={bundle.actualProductCount}
      tenantInfo={bundle.tenantInfo}
      slugForRelated={bundle.slugForRelated}
      featuredOptionsState={bundle.featuredOptionsState}
      faqFlags={bundle.faqFlags}
      crmFlags={bundle.crmFlags}
      directoryEntryOptions={bundle.directoryEntryOptions}
      nav={nav}
      sections={pageConfig.sections || []}
      pageLabel={pageConfig.label || 'Reviews'}
    />
  );
}
