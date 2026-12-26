import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import MultiLocationSections from '@/components/features/multi-location/MultiLocationSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';
import { cookies } from 'next/headers';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import { ADDON_PRICING } from '@/lib/tiers/public-pricing';

export const metadata: Metadata = {
  title: 'Multi-Location & Chains',
  description:
    'Operate many locations without copying work store by store: one package for your organization, any store can move up, and shoppers can search across every location.',
  openGraph: {
    title: 'VisibleShelf Multi-Location & Chains',
    description:
      'Operate many locations without copying work store by store: one package for your organization, any store can move up, and shoppers can search across every location.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Multi-Location & Chains',
    description:
      'Operate many locations without copying work store by store: one package for your organization, any store can move up, and shoppers can search across every location.',
    images: ['/opengraph-image'],
  },
};

export default async function MultiLocationFeaturePage() {
  const store = await cookies();
  const signedIn = store
    .getAll()
    .some(({ name }) => name.startsWith('auth0') || name.startsWith('appSession'));
  return (
    <div className="vs-feature-multi-location-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Multi-Location</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/multi-location" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/multi-location-hero.svg"
            alt="Illustrative flow: organization settings propagating to storefront locations"
            data-artifact-slot="hero-multi-location"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Operate many locations without copying work — or start with one and scale when you're ready
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                One organization, one package for every store, and any location can move up on its own — manage your chain once, not store by store.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Stage</dt>
                  <dd className="mt-1 text-neutral-600">Scale</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Audience</dt>
                  <dd className="mt-1 text-neutral-600">Chains &amp; organizations</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                {signedIn ? (
                  <TrackedLink href="/settings/organization" eventParams={{ page: '/features/multi-location', label: 'add_location' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                    Add a location to your organization
                  </TrackedLink>
                ) : (
                  <TrackedLink href="/auth/signup?package=seen&utm_content=features_multi_location" eventParams={{ page: '/features/multi-location', label: 'start_seen_scale_later' }} behavior={{ entityType: 'platform', entityId: 'features_multi_location_signup', entityName: 'Start seen, scale later (features/multi-location)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                    Start with Get Seen, scale later
                  </TrackedLink>
                )}
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/multi-location' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/multi-location-flow.svg"
          alt="Diagram: organization node branching into three storefronts"
          heading="Set once, apply everywhere"
          lead="Change a setting at the organization level and it applies to every location — no copying work store by store."
          caption="Illustrative — a simplified view of how organization settings reach each store."
        />

        <MultiLocationSections />

        {/* Single-store growth framing + per-location pricing (spec §10.1, D4) */}
        <section className="border-t border-neutral-200 bg-white py-14">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <figure>
              <img
                src="/images/marketing/illustrations/ill-08-multi-location.svg"
                alt="Growth path: one store becomes two, then joins an organization where each location keeps its own package"
                className="mx-auto w-full max-w-2xl"
              />
              <figcaption className="mt-3 text-center text-xs text-neutral-500">
                Single store today — add a location when you open one; each location keeps its own package.
              </figcaption>
            </figure>
            <p className="mt-8 text-center text-lg text-neutral-700">
              Single store today? Start there. When you open location #2, add it to your organization —
              your chain package applies automatically, and any location can move up on its own.
            </p>
            <div className="mt-6 rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-sm text-neutral-700">
              <p className="font-semibold text-neutral-900 text-center">Per-location pricing</p>
              <p className="mt-2 text-center leading-relaxed">
                Each location bills at its own package — Get Nearby ${TIER_PRICING.discovery}/mo ·
                Get Seen ${TIER_PRICING.storefront}/mo · Get Sales ${TIER_PRICING.omnichannel}/mo.
                Managed+ adds ${ADDON_PRICING.managed_plus_location}/mo per location.
                Running 10 or more? <Link href="/contact?topic=multi-location" className="font-semibold text-blue-700 hover:underline">Talk to us</Link>.
              </p>
            </div>
          </div>
        </section>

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
            <PackageSelector source="/features/multi-location" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><a className="hover:underline" href="/features">Features overview</a></li>
              <li><Link className="hover:underline" href="/features#pricing">Plans and pricing</Link></li>
              <li><Link className="hover:underline" href="/contact?topic=multi-location">Contact us about chain operation</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
