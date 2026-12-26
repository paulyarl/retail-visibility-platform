import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import WebsiteSections from '@/components/features/website/WebsiteSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';

export const metadata: Metadata = {
  title: 'Website: A Designed Website, Set Up Once',
  description:
    'Get Established is a designed website — your hours, photos, and story, set up once. No catalog, no monthly bill. Grow into a storefront when you\'re ready.',
  openGraph: {
    title: 'VisibleShelf Website: A Designed Website, Set Up Once',
    description:
      'Get Established is a designed website — your hours, photos, and story, set up once. No catalog, no monthly bill. Grow into a storefront when you\'re ready.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Website: A Designed Website, Set Up Once',
    description:
      'Get Established is a designed website — your hours, photos, and story, set up once. No catalog, no monthly bill. Grow into a storefront when you\'re ready.',
    images: ['/opengraph-image'],
  },
};

export default function WebsiteFeaturePage() {
  return (
    <div className="vs-feature-website-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Website</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/website" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/website-hero.svg"
            alt="Illustrative flow: a designed website beside a shop listing"
            data-artifact-slot="hero-website"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                A designed website, set up once
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                Not a website builder — we design it for you. Your hours, photos, and story at your VisibleShelf address. Pay once; no catalog, no monthly bill.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Package</dt>
                  <dd className="mt-1 text-neutral-600">Get Established</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Billing</dt>
                  <dd className="mt-1 text-neutral-600">One-time</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/auth/signup?package=established&utm_content=features_website" eventParams={{ page: '/features/website', label: 'get_a_website' }} behavior={{ entityType: 'platform', entityId: 'features_website_signup', entityName: 'Get a website (features/website)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Get a website
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/website' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/website-flow.svg"
          alt="Diagram: a designed website beside a shop listing"
          heading="One setup, always yours"
          lead="We design your website once — then it stays live at your address with no monthly bill."
          caption="Illustrative flow — a simplification of the one-time setup."
        />

        <WebsiteSections />

        {/* §14.1 standard tail — layers → proof → trial terms → packages + add-ons */}
        <section className="border-t-2 border-neutral-900 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ServiceLayerStrip />
          </div>
        </section>

        <MerchantProofSection />

        <section className="border-t border-neutral-200 bg-white py-16">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <TrialTermsCard />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 bg-neutral-50 py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-3xl font-bold text-neutral-900 mb-8 text-center">Pick the package that fits</h2>
            <PackageSelector source="/features/website" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/storefront">Storefront: your owned product surface</Link></li>
              <li><Link className="hover:underline" href="/features/visibility">Visibility: Google, directory &amp; QR</Link></li>
              <li><Link className="hover:underline" href="/features/catalog">Catalog &amp; inventory connection</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
