import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import VisibilitySections from '@/components/features/visibility/VisibilitySections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';

export const metadata: Metadata = {
  title: 'Visibility: Google, Directory & QR',
  description:
    'Where verified business and product truth can appear when shoppers search or browse: Google Search, Shopping and Maps, the VisibleShelf directory, and QR print-to-digital campaigns.',
  openGraph: {
    title: 'VisibleShelf Visibility: Google, Directory & QR',
    description:
      'Put real products where nearby shoppers search: Google surfaces, the VisibleShelf directory, and QR campaigns with scan analytics.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Visibility: Google, Directory & QR',
    description:
      'Put real products where nearby shoppers search: Google surfaces, the VisibleShelf directory, and QR campaigns with scan analytics.',
    images: ['/opengraph-image'],
  },
};

export default function VisibilityFeaturePage() {
  return (
    <div className="vs-feature-visibility-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Visibility</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/visibility" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/visibility-hero.svg"
            alt="Illustrative flow: one product record fanning out to map, search results, storefront and QR surfaces"
            data-artifact-slot="hero-visibility"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Put real products where nearby shoppers search
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                Your verified hours, address, and products can show up on Google Search, Shopping and Maps, in the VisibleShelf directory, and on QR codes you print for your shop.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Stage</dt>
                  <dd className="mt-1 text-neutral-600">Visible</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Prerequisite</dt>
                  <dd className="mt-1 text-neutral-600">Connected catalog</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/directory" eventParams={{ page: '/features/visibility', label: 'claim_free_listing' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Claim your free listing
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/visibility' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
                <TrackedLink href="/auth/signup?utm_content=features_visibility" eventParams={{ page: '/features/visibility', label: 'signup_directly' }} behavior={{ entityType: 'platform', entityId: 'features_visibility_signup', entityName: 'Sign up directly (features/visibility)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Or sign up directly →
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/visibility-flow.svg"
          alt="Diagram: one product record fanning out to map, results list, storefront and QR surfaces"
          heading="One record, every surface"
          lead="Your product list can appear on Google Search, Shopping and Maps, in the VisibleShelf directory, and behind a QR code."
          caption="Illustrative — one product record shown in every place shoppers look."
        />

        <VisibilitySections />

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
            <PackageSelector source="/features/visibility" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/catalog">Catalog &amp; inventory connection</Link></li>
              <li><Link className="hover:underline" href="/features/storefront">Your owned storefront surface</Link></li>
              <li><Link className="hover:underline" href="/features#pricing">Plans and pricing</Link></li>
              {/* Campaign surface — distinct acquisition intent from this
                  feature reference; kept as a related link, not a canonical
                  duplicate (spec Slice 5.4). */}
              <li><Link className="hover:underline" href="/solutions/google-visibility">Google visibility campaign</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
