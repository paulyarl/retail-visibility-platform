import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import CommerceModelSections from '@/components/features/commerce/CommerceModelSections';
import FlowFigure from '@/components/features/FlowFigure';
import CommerceCta from './CommerceCta';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';
import CommerceFAQ from '@/components/commerce/CommerceFAQ';

export const metadata: Metadata = {
  title: 'Commerce & Pickup',
  description:
    'How VisibleShelf commitment commerce, holding deposits, full online payment, shopper choice, and pickup-oriented checkout paths work for local retailers.',
  openGraph: {
    title: 'Commerce & Pickup',
    description:
      'How VisibleShelf commitment commerce, holding deposits, full online payment, shopper choice, and pickup-oriented checkout paths work for local retailers.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Commerce & Pickup',
    description:
      'How VisibleShelf commitment commerce, holding deposits, full online payment, shopper choice, and pickup-oriented checkout paths work for local retailers.',
    images: ['/opengraph-image'],
  },
};

export default function CommerceFeaturePage() {
  return (
    <div className="vs-feature-commerce-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <Link prefetch={false} href="/features" className="font-medium text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </Link>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Commerce &amp; Pickup</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/commerce" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/commerce-hero.svg"
            alt="Illustrative flow: discovery, reserve, payment and pickup steps"
            data-artifact-slot="hero-commerce"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="max-w-3xl">
                <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                  Shopper Choice, Retailer Control
                </h1>
                <p className="mt-5 text-xl text-neutral-600">
                  Our commerce plans give shoppers the freedom to choose their payment path while retailers maintain complete control over their business.
                </p>
                <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                  <div className="border-r border-neutral-300 p-3">
                    <dt className="font-semibold text-neutral-900">Stage</dt>
                    <dd className="mt-1 text-neutral-600">Chosen</dd>
                  </div>
                  <div className="p-3">
                    <dt className="font-semibold text-neutral-900">Surface</dt>
                    <dd className="mt-1 text-neutral-600">Commerce &amp; Pickup</dd>
                  </div>
                </dl>
                <div className="mt-8 flex justify-start">
                  <CommerceCta variant="light" />
                </div>
              </div>

              <div className="border-2 border-neutral-900 bg-neutral-50 p-5 vs-feature-hard-shadow">
                <h2 className="text-xl font-bold text-neutral-900">Choose Path</h2>
                <div className="mt-4 divide-y divide-neutral-300 border border-neutral-300 bg-white">
                  <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-[1fr_auto] sm:gap-4">
                    <h3 className="font-semibold text-red-700">Traditional E-commerce</h3>
                    <p className="text-sm text-neutral-600">High Risk, High Abandonment</p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-[1fr_auto] sm:gap-4">
                    <h3 className="font-semibold text-green-800">Commitment Commerce</h3>
                    <p className="text-sm text-neutral-600">Smart Risk Management</p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-[1fr_auto] sm:gap-4">
                    <h3 className="font-semibold text-amber-800">Professional E-commerce</h3>
                    <p className="text-sm text-neutral-600">Maximum Flexibility</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/commerce-flow.svg"
          alt="Diagram: discovery, reserve, payment and pickup steps in sequence"
          heading="From discovery to counter"
          lead="Shoppers find, reserve, and pay — you hand it over at the counter."
          caption="Illustrative flow — a simplification of the shopper journey."
        />

        <CommerceModelSections />

        {/* §14.1 standard tail — layers → proof → trial terms → packages + add-ons */}
        <section className="border-t-2 border-neutral-900 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-3xl font-bold text-neutral-900 mb-8 text-center">What you get, layer by layer</h2>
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
            <PackageSelector source="/features/commerce" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t border-neutral-200 bg-white py-16">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid gap-10 md:grid-cols-2 mb-12">
              <figure>
                <img
                  src="/images/marketing/illustrations/ill-06-deposit-flow.svg"
                  alt="Deposit flow: the shopper pays a deposit online, the item is reserved, and the balance is paid at pickup"
                  className="mx-auto w-full max-w-md"
                />
                <figcaption className="mt-3 text-center text-xs text-neutral-500">
                  Deposits — reserve online, balance at the counter.
                </figcaption>
              </figure>
              <figure>
                <img
                  src="/images/marketing/illustrations/ill-07-return-flow.svg"
                  alt="Return flow: a returned item refunds to the original payment, deposit and balance together"
                  className="mx-auto w-full max-w-md"
                />
                <figcaption className="mt-3 text-center text-xs text-neutral-500">
                  Returns — refund back to the original payment.
                </figcaption>
              </figure>
            </div>
            <CommerceFAQ />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 bg-blue-700 py-24">
          <div className="vs-feature-cta-band max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid items-center gap-8 lg:grid-cols-[1fr_auto]">
              <div className="text-center lg:text-left">
                <h2 className="text-balance text-4xl font-bold tracking-tight text-white sm:text-5xl">
                  Ready to bring your physical shelves online?
                </h2>
                <p className="mt-5 max-w-3xl text-xl text-blue-100">
                  Your store may already be listed in our directory. Claim it free in a few minutes, connect your inventory — Clover, Square, NRS pricebook, or your own spreadsheet — to Google Search, Shopping, and Maps, and put your products on the map for nearby shoppers.
                </p>
              </div>
              <CommerceCta />
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
