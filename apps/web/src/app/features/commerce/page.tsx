import type { Metadata } from 'next';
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
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';

export const metadata: Metadata = {
  title: 'Commerce & Pickup',
  description:
    'How Get Sales adds deposit checkout, full online payment, pickup, delivery, and shipping to a VisibleShelf storefront for local retailers.',
  openGraph: {
    title: 'Commerce & Pickup',
    description:
      'How Get Sales adds deposit checkout, full online payment, pickup, delivery, and shipping to a VisibleShelf storefront for local retailers.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Commerce & Pickup',
    description:
      'How Get Sales adds deposit checkout, full online payment, pickup, delivery, and shipping to a VisibleShelf storefront for local retailers.',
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
              <a href="/features" className="font-medium text-blue-700 hover:text-blue-800 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                Features
              </a>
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
                  Turn nearby product discovery into orders
                </h1>
                <p className="mt-5 text-xl text-neutral-600">
                  {TIER_DISPLAY_NAMES.omnichannel} adds checkout to your storefront. You control payment and fulfillment.
                </p>
                <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                  <div className="border-r border-neutral-300 p-3">
                    <dt className="font-semibold text-neutral-900">Package required</dt>
                    <dd className="mt-1 text-neutral-600">{TIER_DISPLAY_NAMES.omnichannel}: ${TIER_PRICING.omnichannel}/mo</dd>
                  </div>
                  <div className="p-3">
                    <dt className="font-semibold text-neutral-900">Checkout choice</dt>
                    <dd className="mt-1 text-neutral-600">Deposit, full payment, or both</dd>
                  </div>
                </dl>
                <div className="mt-8 flex justify-start">
                  <CommerceCta variant="light" />
                </div>
              </div>

              <div className="border-2 border-neutral-900 bg-neutral-50 p-5 vs-feature-hard-shadow">
                <h2 className="text-xl font-bold text-neutral-900">What the merchant can expect</h2>
                <ol className="mt-4 divide-y divide-neutral-300 border border-neutral-300 bg-white">
                  {[
                    ['1', 'A shopper finds a product', 'They arrive from Google, the directory, or your storefront.'],
                    ['2', 'They choose how to pay', 'Deposit, full payment, or either option when you enable both.'],
                    ['3', 'The order reaches your dashboard', 'Items, customer details, payment state, and fulfillment method stay together.'],
                    ['4', 'You fulfill the order', 'Counter pickup is the core flow; delivery and shipping can be enabled when you offer them.'],
                  ].map(([step, title, body]) => (
                    <li key={step} className="grid grid-cols-[2rem_1fr] gap-3 p-4">
                      <span className="flex h-7 w-7 items-center justify-center border border-neutral-900 bg-neutral-900 text-sm font-bold text-white">{step}</span>
                      <div>
                        <h3 className="font-semibold text-neutral-900">{title}</h3>
                        <p className="mt-1 text-sm text-neutral-600">{body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/commerce-flow.svg"
          alt="Diagram: discovery, reserve, payment and pickup steps in sequence"
          heading="From discovery to counter"
          lead="Shoppers find a product, reserve it with a deposit or pay in full, and you fulfill the order from your dashboard."
          caption="Illustrative flow: a simplification of the shopper journey."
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
                  Deposits: reserve online, balance at the counter.
                </figcaption>
              </figure>
              <figure>
                <img
                  src="/images/marketing/illustrations/ill-07-return-flow.svg"
                  alt="Return flow: a returned item refunds to the original payment, deposit and balance together"
                  className="mx-auto w-full max-w-md"
                />
                <figcaption className="mt-3 text-center text-xs text-neutral-500">
                  Returns: refund back to the original payment.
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
                  Ready to take orders online?
                </h2>
                <p className="mt-5 max-w-3xl text-xl text-blue-100">
                  Start with the free listing and build up when your store is ready. {TIER_DISPLAY_NAMES.omnichannel} adds deposit checkout, full online payment, QR ordering, and pickup for ${TIER_PRICING.omnichannel}/mo.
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
