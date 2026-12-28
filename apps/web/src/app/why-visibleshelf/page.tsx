import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import WhySections from '@/components/features/why/WhySections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrackedLink from '@/components/analytics/TrackedLink';
import { SurfacePolicyFootnote } from '@/components/policy/SurfacePolicyFootnote';

export const metadata: Metadata = {
  title: 'Why VisibleShelf',
  description:
    'Why local retail visibility is hard — the four barriers local stores face, what it takes to build, and what guides VisibleShelf.',
  openGraph: {
    title: 'Why VisibleShelf',
    description:
      'Why local retail visibility is hard — the barriers local stores face and what guides VisibleShelf.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Why VisibleShelf',
    description:
      'Why local retail visibility is hard — the barriers local stores face and what guides VisibleShelf.',
    images: ['/opengraph-image'],
  },
};

export default function WhyVisibleShelfPage() {
  return (
    <div className="vs-why-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Why VisibleShelf</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/why-visibleshelf" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/why-visibleshelf-hero.svg"
            alt="Illustrative flow: fragmented stores resolving into a connected network"
            data-artifact-slot="hero-why-visibleshelf"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Why local retail visibility is hard
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                The barriers local stores face, and how VisibleShelf gets your shelves in front of nearby shoppers.
              </p>
              <p className="mt-3 text-lg font-medium text-neutral-900">
                Your store&rsquo;s website — as light as a page with your story, photos and a WhatsApp button for shoppers to message you, or as full as a live catalog that shows up everywhere nearby shoppers look.
              </p>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/auth/signup?utm_content=why_visibleshelf" eventParams={{ page: '/why-visibleshelf', label: 'create_free_account' }} behavior={{ entityType: 'platform', entityId: 'why_visibleshelf_signup', entityName: 'Create free account (why-visibleshelf)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Create free account — no card
                </TrackedLink>
                <TrackedLink href="/directory" eventParams={{ page: '/why-visibleshelf', label: 'claim_free_listing' }} behavior={{ entityType: 'platform', entityId: 'why_visibleshelf_claim', entityName: 'Claim listing (why-visibleshelf)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  Claim your free listing
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/why-visibleshelf' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        {/* tl;dr — the plain-language summary for merchants who won't
            read the barriers analysis (merchant-comm pivot) */}
        <section className="border-b border-neutral-200 bg-white py-12">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="text-sm font-semibold text-neutral-500 mb-3">tl;dr</p>
            <p className="text-xl leading-relaxed text-neutral-900">
              Shoppers nearby search for products, not store names. If your catalog isn&rsquo;t online, they buy from whoever is.
              VisibleShelf puts your real inventory where they look — starting with a free listing, no card required.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-neutral-600">
              From there it grows with you — the same catalog feeds a designed website, Google Search, Shopping, and Maps,* your own storefront, review replies, deposits, and pickup orders at your counter, for one store or every location you run.
              Your weekly hours, holiday dates, and closures feed one open, closing soon, or closed answer on supported cards and storefronts.
            </p>
            {/* §3.3 — the Google-surfaces claim carries the shared footnote
                for every visitor. */}
            <SurfacePolicyFootnote className="mt-3 text-neutral-400" />
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/why-visibleshelf-flow.svg"
          alt="Diagram: scattered store nodes resolving into a connected network"
          heading="From scattered to connected"
          lead="Scattered store listings become a connected directory of local stores."
          caption="Illustrative — a simplified view of how local stores add up to a directory shoppers can search."
        />

        <WhySections />

        {/* What each capability layer does — and which package brings it */}
        <section className="border-t-2 border-neutral-900 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ServiceLayerStrip showStatusExamples />
          </div>
        </section>

        <MerchantProofSection />

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Keep exploring</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/place/about">How VisibleShelf works</Link></li>
              <li><Link className="hover:underline" href="/directory">Browse the directory</Link></li>
              <li><a className="hover:underline" href="/features">Features overview</a></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
