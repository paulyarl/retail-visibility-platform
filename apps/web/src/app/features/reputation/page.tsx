import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import ReputationSections from '@/components/features/reputation/ReputationSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';

export const metadata: Metadata = {
  title: 'Reputation: Google Reviews, Replies & Repair',
  description:
    'Google review monitoring with AI-drafted responses, testimonials on your storefront and directory listing, and done-for-you options — daily monitoring subscriptions or one-time reputation repair.',
  openGraph: {
    title: 'VisibleShelf Reputation: Google Reviews, Replies & Repair',
    description:
      'See every Google review, reply in minutes with AI drafts you approve, show your best reviews on your pages, and hand the whole thing over if you want.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Reputation: Google Reviews, Replies & Repair',
    description:
      'See every Google review, reply in minutes with AI drafts you approve, show your best reviews on your pages, and hand the whole thing over if you want.',
    images: ['/opengraph-image'],
  },
};

export default function ReputationFeaturePage() {
  return (
    <div className="vs-feature-reputation-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Reputation</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/reputation" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/reputation-hero.svg"
            alt="Line-art of Google review cards with star rows, a drafted reply, and a star badge"
            data-artifact-slot="hero-reputation"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Reviews decide whether shoppers try you. Answer every one.
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                Every Google review lands in your VisibleShelf account with a reply already drafted — three versions, in your voice, waiting for your yes. Your best reviews can show on your storefront and directory listing. And if you'd rather not watch any of it, we can do that part too.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Stage</dt>
                  <dd className="mt-1 text-neutral-600">Trusted</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Prerequisite</dt>
                  <dd className="mt-1 text-neutral-600">Linked Google listing</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/directory" eventParams={{ page: '/features/reputation', label: 'claim_free_listing' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Claim your free listing
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/reputation' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
                <TrackedLink href="/auth/signup?utm_content=features_reputation" eventParams={{ page: '/features/reputation', label: 'signup_directly' }} behavior={{ entityType: 'platform', entityId: 'features_reputation_signup', entityName: 'Sign up directly (features/reputation)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Or sign up directly →
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/reputation-flow.svg"
          alt="Diagram: a Google review arrives, drafts are written, you approve, the reply publishes"
          heading="Review in, reply out"
          lead="New reviews sync in, alerts go out, and three drafted replies wait for your approval — the loop closes in minutes instead of days."
          caption="Illustrative flow — a simplification of the review loop."
        />

        <ReputationSections />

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
            <PackageSelector source="/features/reputation" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/visibility">Google, directory &amp; QR visibility</Link></li>
              <li><Link className="hover:underline" href="/features/storefront">Your owned storefront surface</Link></li>
              <li><Link className="hover:underline" href="/features#pricing">Plans and pricing</Link></li>
              <li><Link className="hover:underline" href="/contact?topic=repair">Talk to us about reputation repair</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
