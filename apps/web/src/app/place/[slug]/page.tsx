import { getPlacePageData } from './lib/placeData';
import PlacePageClient from './PlacePageClient';

// Never prerender at build time — the listing API isn't reachable during
// builds and a statically baked "not found" would be served to crawlers.
export const dynamic = 'force-dynamic';

interface PlacePageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ shelf?: string | string[] }>;
}

export default async function PlacePage({ params, searchParams }: PlacePageProps) {
  const { slug } = await params;
  const resolvedSearchParams = await searchParams;
  const shelfParam = Array.isArray(resolvedSearchParams?.shelf)
    ? resolvedSearchParams.shelf[0]
    : resolvedSearchParams?.shelf;

  const data = await getPlacePageData(slug, shelfParam);

  return <PlacePageClient {...data} />;
}
