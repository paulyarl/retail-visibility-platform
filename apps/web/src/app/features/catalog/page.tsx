import type { Metadata } from 'next';
import Link from 'next/link';
import PublicChromeHeader from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import TrackedLink from '@/components/analytics/TrackedLink';
import FeatureSubnav from '@/components/features/FeatureSubnav';
import CatalogSections from '@/components/features/catalog/CatalogSections';
import FlowFigure from '@/components/features/FlowFigure';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';

export const metadata: Metadata = {
  title: 'Catalog & Inventory Connection',
  description:
    'How your products get online: register sync, pricebook upload, manual entry, CSV import, and barcode scanning.',
  openGraph: {
    title: 'VisibleShelf Catalog & Inventory Connection',
    description:
      'How your products get online: register sync, pricebook upload, manual entry, CSV import, and barcode scanning.',
    type: 'website',
    images: [{ url: '/opengraph-image', width: 1200, height: 630, alt: 'VisibleShelf' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VisibleShelf Catalog & Inventory Connection',
    description:
      'How your products get online: register sync, pricebook upload, manual entry, CSV import, and barcode scanning.',
    images: ['/opengraph-image'],
  },
};

export default function CatalogFeaturePage() {
  return (
    <div className="vs-feature-catalog-page min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      <PublicChromeHeader />
      <main className="flex-1">
        <div className="border-b border-neutral-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 py-3 sm:px-6 lg:px-8">
            <nav aria-label="Breadcrumb" className="text-sm text-neutral-600">
              <a href="/features" className="font-semibold text-blue-700 hover:text-blue-800 hover:underline">
                Features
              </a>
              <span aria-hidden="true" className="mx-2">/</span>
              <span className="text-neutral-900">Catalog</span>
            </nav>
          </div>
        </div>

        <FeatureSubnav current="/features/catalog" />

        <section className="relative overflow-hidden border-b-2 border-neutral-900 bg-white min-h-[calc(100svh-11rem)] flex items-center py-12">
          <img
            src="/images/marketing/hero-art/catalog-hero.svg"
            alt="Illustrative flow: register, document and barcode feeds converging into one product table"
            data-artifact-slot="hero-catalog"
            className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-auto select-none lg:block"
          />
          <div className="relative max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="max-w-3xl">
              <h1 className="text-balance text-5xl font-bold tracking-tight text-neutral-900 sm:text-7xl">
                Connect your inventory once
              </h1>
              <p className="mt-5 text-xl text-neutral-600">
                Connect your Clover or Square register, upload an NRS pricebook, import a CSV, scan items,
                or add them by hand. Your inventory becomes one product list — ready for your page,
                the directory, and Google.
              </p>
              <dl className="mt-8 grid max-w-xl grid-cols-2 border-2 border-neutral-900 bg-neutral-50 text-sm">
                <div className="border-r border-neutral-300 p-3">
                  <dt className="font-semibold text-neutral-900">Stage</dt>
                  <dd className="mt-1 text-neutral-600">Connected</dd>
                </div>
                <div className="p-3">
                  <dt className="font-semibold text-neutral-900">Input</dt>
                  <dd className="mt-1 text-neutral-600">Clover or Square register, NRS pricebook, CSV, scan, or manual entry</dd>
                </div>
              </dl>
              <div className="vs-feature-hero-cta mt-8 flex flex-wrap items-center gap-4">
                <TrackedLink href="/directory" eventParams={{ page: '/features/catalog', label: 'claim_free_listing' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-neutral-900 px-6 py-2.5 font-semibold text-white hover:bg-neutral-800">
                  Claim your free listing
                </TrackedLink>
                <TrackedLink href="/features#pricing" event="pricing_anchor_click" eventParams={{ page: '/features/catalog' }} className="inline-flex min-h-11 items-center justify-center border-2 border-neutral-900 bg-white px-6 py-2.5 font-semibold text-neutral-900 hover:bg-neutral-50">
                  See packages and pricing
                </TrackedLink>
                <TrackedLink href="/contact?topic=pos" eventParams={{ page: '/features/catalog', label: 'ask_about_pos_connection' }} className="inline-flex min-h-11 items-center justify-center border-2 border-blue-700 bg-white px-6 py-2.5 font-semibold text-blue-700 hover:bg-blue-50">
                  Ask about register connection
                </TrackedLink>
                <TrackedLink href="/auth/signup?utm_content=features_catalog" eventParams={{ page: '/features/catalog', label: 'signup_directly' }} behavior={{ entityType: 'platform', entityId: 'features_catalog_signup', entityName: 'Sign up directly (features/catalog)', pageType: 'feature_page' }} className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Or sign up directly →
                </TrackedLink>
              </div>
            </div>
          </div>
        </section>

        <FlowFigure
          src="/images/marketing/hero-art/catalog-flow.svg"
          alt="Diagram: register, document and barcode feeds converging into one ruled product table"
          heading="Every input becomes one record"
          lead="Register sync, pricebook upload, CSV import, or a barcode scan — every path lands in the same product list."
          caption="Illustrative — every input ends up in one product list."
        />

        <CatalogSections />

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
            <PackageSelector source="/features/catalog" />
            <AddOnsStrip className="mt-8" />
          </div>
        </section>

        <section className="border-t-2 border-neutral-900 py-24 bg-neutral-50">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-xl font-bold text-neutral-900 mb-4">Related surfaces</h2>
            <ul className="space-y-2 text-blue-700">
              <li><Link className="hover:underline" href="/features/visibility">Visibility: Google, directory &amp; QR</Link></li>
              <li><Link className="hover:underline" href="/features/storefront">Your owned storefront surface</Link></li>
              <li><Link className="hover:underline" href="/features#pricing">Plans and pricing</Link></li>
            </ul>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
