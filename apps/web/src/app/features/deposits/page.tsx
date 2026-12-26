import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import DepositsSections from '@/components/features/deposits/DepositsSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';

export const metadata: Metadata = {
  title: 'Deposits: Reserve Online, Pay the Rest at Pickup',
  description:
    'Get Deposits adds deposit checkout to your storefront — shoppers reserve with a deposit online and settle the balance at your counter. No full payments, no QR ordering, no monthly register bill.',
  openGraph: {
    title: 'VisibleShelf Deposits: Reserve Online, Pay the Rest at Pickup',
    description:
      'Get Deposits adds deposit checkout to your storefront — shoppers reserve with a deposit online and settle the balance at your counter.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Deposits: Reserve Online, Pay the Rest at Pickup',
    description:
      'Get Deposits adds deposit checkout to your storefront — shoppers reserve with a deposit online and settle the balance at your counter.',
    images: ['/opengraph-image'],
  },
};

export default function DepositsFeaturePage() {
  return (
    <div className="vs-feature-deposits-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Deposits</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/deposits" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/deposits-hero.svg"
            alt="Illustrative flow: a storefront, a deposit payment, and counter pickup"
            data-artifact-slot="hero-deposits"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Take deposits, skip the full checkout
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                {TIER_DISPLAY_NAMES.deposits} adds deposit checkout to your storefront. Shoppers reserve online and pay the rest at your counter — commitment without the full commerce bill.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Package required</dt>
                  <dd className="mt-1 text-neutral-600">{TIER_DISPLAY_NAMES.deposits}: ${TIER_PRICING.deposits}/mo</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Checkout</dt>
                  <dd className="mt-1 text-neutral-600">Deposit + counter pickup</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/auth/signup?package=deposits&utm_content=features_deposits" eventParams={{ page: '/features/deposits', label: 'start_deposits_trial' }} behavior={{ entityType: 'platform', entityId: 'features_deposits_signup', entityName: 'Start deposits trial (features/deposits)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Start free trial
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/deposits' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/deposits-flow.svg"
          alt="Diagram: storefront, deposit payment, and counter pickup in sequence"
          heading="Reserve online, settle at the counter"
          lead="Shoppers find a product, hold it with a deposit, and pay the balance when they pick it up."
          caption="Illustrative flow: a simplification of the deposit journey."
        />

        <DepositsSections />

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
            <PackageSelector source="/features/deposits" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/commerce">Commerce &amp; Pickup: the full checkout</Link></li>
              <li><Link className="hover:underline" href="/features/storefront">Storefront: your owned product surface</Link></li>
              <li><Link className="hover:underline" href="/features/catalog">Catalog &amp; inventory connection</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
