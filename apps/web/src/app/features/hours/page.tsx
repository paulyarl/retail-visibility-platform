import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import HoursSections from '@/components/features/hours/HoursSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';

export const metadata: Metadata = {
  title: 'Store Hours & Holiday Hours — Open, Closing Soon, Closed',
  description:
    'One schedule sets your weekly and holiday hours — even a multi-day event like a 48-hour marathon — and tells shoppers whether you are open, closing soon, opening soon, or closed on supported directory cards, product pages, your storefront, QR codes, and Google.',
  openGraph: {
    title: 'VisibleShelf Hours: Open, Closing Soon, or Closed',
    description:
      'One schedule answers open, closing soon, opening soon, or closed on supported cards, storefronts, and QR codes.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Hours: Open, Closing Soon, or Closed',
    description:
      'One schedule answers open, closing soon, opening soon, or closed on supported cards, storefronts, and QR codes.',
    images: ['/opengraph-image'],
  },
};

export default function HoursFeaturePage() {
  return (
    <div className="vs-feature-hours-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:underline">Features</a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Hours</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/hours" />

        <section className="relative flex min-h-[calc(100svh-11rem)] items-center overflow-hidden border-b-2 border-neutral-900 bg-white py-12">
          <img
            src="/images/marketing/hero-art/hours-hero.svg"
            alt="Illustrative flow: a weekly schedule driving open or closed status across customer cards and storefronts"
            data-artifact-slot="hero-hours"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Your hours are a state, not a string
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                One schedule answers whether you&apos;re open — on supported cards and storefronts.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-1 border-2 border-neutral-900 bg-neutral-50 text-sm sm:grid-cols-3">
                <div className="border-b border-neutral-300 p-3 sm:border-b-0 sm:border-r">
                  <dt className="font-semibold text-neutral-900">Stage</dt>
                  <dd className="mt-1 text-neutral-600">Visible</dd>
                </div>
                <div className="border-b border-neutral-300 p-3 sm:border-b-0 sm:border-r">
                  <dt className="font-semibold text-neutral-900">Also appears in</dt>
                  <dd className="mt-1 text-neutral-600">Claimed → Visible → Chosen</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Inputs</dt>
                  <dd className="mt-1 text-neutral-600">Weekly hours, special dates, multi-day events, holidays, timezone</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/directory" eventParams={{ page: '/features/hours', label: 'claim_free_listing' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Claim your free listing
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/hours' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
                <TrackedLink href="/auth/signup?utm_content=features_hours" eventParams={{ page: '/features/hours', label: 'signup_directly' }} behavior={{ entityType: 'platform', entityId: 'features_hours_signup', entityName: 'Sign up directly (features/hours)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Or sign up directly →
                </TrackedLink>
              </div>
              <p className="mt-5 max-w-xl text-sm text-neutral-600">
                Can&apos;t find your store in the directory?{' '}
                <TrackedLink href="/directory/suggest?source=features_hours" eventParams={{ page: '/features/hours', label: 'suggest_business' }} className="font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Suggest your business
                </TrackedLink>{' '}
                and our team will review it.
              </p>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/hours-flow.svg"
          alt="Diagram: weekly hours, special dates, and location status feeding one status shown on directory cards, product pages, the storefront, and a QR code"
          heading="One schedule, every answer"
          lead="Weekly hours, special dates, and location status feed the same open-or-closed answer on supported cards and storefronts."
          caption="Illustrative flow — what shoppers see depends on each card or storefront's settings and refresh timing."
        />

        <HoursSections />

        <section className="border-t-2 border-neutral-900 bg-white py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ServiceLayerStrip showStatusExamples />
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
            <h2 className="mb-8 text-center text-3xl font-bold text-neutral-900">Pick the package that fits</h2>
            <PackageSelector source="/features/hours" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 bg-neutral-50 py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="mb-4 text-xl font-bold text-neutral-900">Related features</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/visibility">Visibility: Google, directory &amp; QR</Link></li>
              <li><Link className="hover:underline" href="/features/storefront">Storefront: your products and hours in one place</Link></li>
              <li><Link className="hover:underline" href="/features/website">Website: your hours, photos, and story</Link></li>
              <li><Link className="hover:underline" href="/features/multi-location">Multi-location control</Link></li>
              <li><Link className="hover:underline" href="/features#pricing">Packages and pricing</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}