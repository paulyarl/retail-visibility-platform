import { Suspense } from 'react';
import type { Metadata } from 'next';
import placesBrowsePublicService from '@/services/PlacesBrowsePublicService';
import PlacesIndexClient from './PlacesIndexClient';
import PlacesIndexHero from './PlacesIndexHero';
import PlaceNationalPanel from './PlaceNationalPanel';
import PlaceProductsProofStrip from './PlaceProductsProofStrip';
import PlacesIndexDirectory, { type PlacesIndexCityLink } from './PlacesIndexDirectory';
import type { DirectoryProductItem } from '@/app/directory/products/seo';
import { fetchBoostedProducts, mergeBoostedProducts } from '@/lib/shelf-boost';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import { getPlaceCityShelfUrl } from '@/utils/slug';
import { platformOrigin } from '@/lib/storefront-routing';
import { summarizePlaceCoverage } from './place-coverage';

export const dynamic = 'force-dynamic';

const FALLBACK_TITLE = 'Places Directory';
const FALLBACK_DESCRIPTION =
  'Browse local businesses listed on VisibleShelf from public information. Find places by category and city. Claim your listing to take control.';

export async function generateMetadata(): Promise<Metadata> {
  const [categories, allPlaces, national] = await Promise.all([
    placesBrowsePublicService.getCategories(),
    placesBrowsePublicService.getAllPlacesResult(),
    placesBrowsePublicService.getLocationEnrichment('__all__', '__all__'),
  ]);
  const coverage = summarizePlaceCoverage(
    allPlaces.places,
    categories?.categories.length ?? 0,
    allPlaces.total,
  );
  // Packet-led mode: the operator-published SEO packet owns title+description.
  const packetLeads = (national?.context as any)?.panel_copy_mode === 'packet';
  const title = (packetLeads ? national?.effective?.metaTitle : null) || coverage?.title || FALLBACK_TITLE;
  const description = (packetLeads ? national?.effective?.description : null) || coverage?.description || FALLBACK_DESCRIPTION;
  return {
    title,
    description,
    alternates: { canonical: `${platformOrigin()}/place` },
    openGraph: {
      title,
      description,
      type: 'website',
    },
  };
}

async function fetchProofStripProducts(): Promise<DirectoryProductItem[]> {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  if (!base) return [];

  try {
    const res = await fetch(
      `${base.replace(/\/+$/, '')}/api/directory/products?inStock=true&limit=8`,
      { cache: 'no-store' },
    );
    if (!res.ok) return [];
    const json = await res.json();
    return json?.data?.products || [];
  } catch {
    return [];
  }
}

async function fetchMergedProofStripProducts(): Promise<DirectoryProductItem[]> {
  const [organic, boosted] = await Promise.all([
    fetchProofStripProducts(),
    fetchBoostedProducts({ surfaceKey: 'place' }),
  ]);
  return mergeBoostedProducts(organic, boosted);
}

export default async function PlacesIndexPage() {
  // National narratives: the location packet (coverage story) plus the roster
  // of national category packets (per-category framing for the cards below).
  // The category shelf is read here too — the header carries its counts and the
  // grid renders from it without waiting on a client fetch.
  const [national, roster, categories, allPlaces, proofProducts] = await Promise.all([
    placesBrowsePublicService.getLocationEnrichment('__all__', '__all__'),
    placesBrowsePublicService.getNationalCategoryRoster(),
    placesBrowsePublicService.getCategories(),
    // Server-rendered A–Z crawl index (§4.4.2). [] on failure — the page
    // degrades to the category grid rather than erroring.
    placesBrowsePublicService.getAllPlacesResult(),
    // Live product projection proof — [] on failure, the strip renders nothing.
    fetchMergedProofStripProducts(),
  ]);
  const coverage = summarizePlaceCoverage(
    allPlaces.places,
    categories?.categories.length ?? 0,
    allPlaces.total,
  );

  // Packet-led mode (context.panel_copy_mode='packet' on the national row —
  // flipped from the national campaign audit card): the packet's SEO fields
  // and measured national_coverage lead the hero too, so the page doesn't
  // read Indiana-centric over a "2 states covered" band while seed counts
  // lag the published story. Category count stays live — the shelf count
  // isn't location-bound.
  const packetLeads = (national?.context as any)?.panel_copy_mode === 'packet';
  const packetCoverage = national?.context?.national_coverage as
    | { totalListings?: number }
    | undefined;
  const heroTitle = packetLeads
    ? (national?.effective?.metaTitle?.replace(/\s+—.*$/, '').trim() || coverage?.heroTitle)
    : coverage?.heroTitle;
  const heroDescription = packetLeads
    ? (national?.effective?.description?.trim() || coverage?.heroDescription)
    : coverage?.heroDescription;
  const heroPlaces = packetLeads
    ? (packetCoverage?.totalListings ?? allPlaces.total)
    : allPlaces.total;

  // One link per unique market from the listing set. Category city counts can
  // repeat the same business once per category, so they are only the fallback.
  const cityLinks: PlacesIndexCityLink[] = coverage
    ? coverage.markets
        .map((market) => ({
          label: `${market.city}${market.state ? `, ${market.state}` : ''}`,
          href: getPlaceCityShelfUrl(market.city, market.state),
        }))
        .sort((a, b) => a.label.localeCompare(b.label))
    : (() => {
        const links: PlacesIndexCityLink[] = [];
        const seen = new Set<string>();
        for (const category of categories?.categories ?? []) {
          for (const city of category.cities ?? []) {
            const href = getPlaceCityShelfUrl(city.city, city.state);
            if (seen.has(href)) continue;
            seen.add(href);
            links.push({ label: `${city.city}, ${city.state}`, href });
          }
        }
        return links.sort((a, b) => a.label.localeCompare(b.label));
      })();

  return (
    <>
      {/* Header leads the page — the national coverage band below reads as page
          copy under the title, not as a band above it. */}
      <PlacesIndexHero
        totalPlaces={heroPlaces}
        categoryCount={categories?.categories.length ?? 0}
        title={heroTitle}
        description={heroDescription}
      />
      {national && <PlaceNationalPanel enrichment={national} liveCoverage={coverage} />}
      <Suspense
        fallback={
          <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900 flex items-center justify-center">
            <div className="text-center">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-violet-600 mx-auto mb-4"></div>
              <p className="text-neutral-600 dark:text-neutral-400">Loading places...</p>
            </div>
          </div>
        }
      >
        <PlacesIndexClient
          roster={roster}
          initialCategories={categories?.categories ?? null}
        />
      </Suspense>
      {/* Live projection proof — a supplement for prospective merchants,
          ordered after the consumer-facing store/category shelves. */}
      <PlaceProductsProofStrip products={proofProducts} />
      {/* Crawl index — server-rendered so every listing and city has an
          inbound link in the first HTML response. */}
      <PlacesIndexDirectory cities={cityLinks} places={allPlaces.places} />
      {/* Footer closes the page — it lives here, not inside PlacesIndexClient,
          because the client renders above the crawl index (a footer inside it
          would land mid-page). */}
      <PoweredByFooter />
    </>
  );
}
