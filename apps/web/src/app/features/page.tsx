'use client';

import PublicChromeHeader, { chromeActionGhost, chromeActionPrimary, chromeActionShadow } from '@/components/PublicChromeHeader';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { Button } from '@mantine/core';
import { Badge } from '@/components/ui';
import FeaturesShowcase from '@/components/FeaturesShowcase';
import PublicFooter from '@/components/PublicFooter';
import { useUTM } from '@/hooks/useUTM';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import CapabilityComparisonMatrix from '@/components/subscription/CapabilityComparisonMatrix';
import DecisionMatrixSection from '@/components/features/decision-matrix/DecisionMatrixSection';
import { trackPublicEvent } from '@/lib/analytics';

function CheckMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

function CrossMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
      <path d="m5 5 10 10M15 5 5 15" />
    </svg>
  );
}

function StarMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="currentColor">
      <path d="m10 2.4 2.3 4.7 5.2.8-3.8 3.7.9 5.2L10 14.2l-4.6 2.6.9-5.2-3.8-3.7 5.2-.8L10 2.4Z" />
    </svg>
  );
}


// Contract-derived. Names follow TIER_DISPLAY_NAMES and prices follow
// TIER_PRICING (apps/web/src/lib/tiers/tier-features.ts) — never hand-type a
// price here; the fixture is the source of truth and the contract suites fail
// on drift. The ladder reads: claim connect be found sell.
const money = (key: string) => {
  const value = TIER_PRICING[key] ?? 0;
  return value === 0 ? 'Free' : `$${value}`;
};

const tiers = [
  // ── Entry Presence — where you're visible ──────────────────────────────
  {
    name: 'Directory Presence',
    layer: 'presence',
    price: money('directory_presence'),
    period: '',
    tagline: 'A page that looks like a business',
    description: 'A verified, claimable listing built from public business information — hours, address, phone, reviews and a web address to share. Claim it free, then connect your inventory when you are ready.',
    trial: 'Free',
    features: [
      'Listed in the VisibleShelf directory',
      'Verified name, address, phone & store hours',
      'Claim your listing and correct your details',
      '5 free product slots for signature items',
      'Directory QR code',
      'SNAP/EBT visibility badge when sourced'
    ],
    excluded: ['Owner branding & layouts', 'Google visibility', 'Platform storefront', 'Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Claim your free listing',
    popular: false,
    badge: 'START FREE',
    color: 'from-emerald-500 to-teal-600'
  },
  {
    name: 'Storefront',
    layer: 'presence',
    price: money('presence'),
    period: '/month',
    tagline: 'Sell from your page — deposit checkout',
    description: 'Your own storefront with deposit checkout, so an online browse can become a committed store visit.',
    trial: '14-day free trial',
    features: [
      'Everything in Directory Presence',
      'Owner-controlled page: logo, about, gallery, social',
      'Editorial & immersive layouts',
      'Deposit checkout on your own page',
      'Connect inventory from your POS or by hand'
    ],
    excluded: ['Full online payment', 'Delivery / shipping'],
    commerceMode: 'Payments: deposit only',
    cta: 'Start free trial',
    popular: false,
    badge: 'STOREFRONT',
    color: 'from-blue-500 to-indigo-600'
  },
  {
    name: 'Nearby',
    layer: 'presence',
    price: money('discovery'),
    period: '/month',
    tagline: 'Your products on Google',
    description: "Item-level Google visibility — connect your inventory once and your shelves appear in Search, Shopping and Maps / See What's In Store.",
    trial: '14-day free trial',
    features: [
      'Everything in Directory Presence',
      'Google Search indexing for products',
      'Google Shopping visibility',
      "Google Maps / See What's In Store",
      'Up to 75 products indexed',
      'Directory QR codes'
    ],
    excluded: ['Platform storefront', 'Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Start free trial',
    popular: true,
    badge: 'GOOGLE',
    color: 'from-green-500 to-emerald-600'
  },
  {
    name: 'Storefront+',
    layer: 'presence',
    price: money('storefront'),
    period: '/month',
    tagline: 'Your full catalog, browsable',
    description: 'The branded storefront at full scale — shoppers browse your aisles, check prices, and contact you.',
    trial: '14-day free trial',
    features: [
      'Everything in Nearby',
      'Branded mobile web storefront (PWA)',
      'Platform search & full aisle browse',
      'Up to 200 products indexed',
      'Store profile, hours & directions',
      'Shopper inquiry / contact seller'
    ],
    excluded: ['Any checkout'],
    commerceMode: 'Payments: none',
    cta: 'Start free trial',
    popular: false,
    badge: 'STOREFRONT',
    color: 'from-purple-500 to-indigo-600'
  },
  // ── Commerce — how customers pay ───────────────────────────────────────
  {
    name: 'Commitment',
    layer: 'commerce',
    price: money('commitment'),
    period: '/month',
    tagline: 'Take deposits for store pickup',
    description: 'Deposit-based commerce for physical retailers — turn online item searches into committed store visits.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Add to cart & checkout',
      'Holding deposits (15% default, configurable)',
      'Reserve / hold in store',
      'Click & collect / BOPIS',
      'Shopper notifications',
      'Order analytics'
    ],
    excluded: ['Full online payment', 'Delivery / shipping'],
    commerceMode: 'Payments: deposit only',
    cta: 'Start free trial',
    popular: false,
    badge: 'DEPOSIT',
    color: 'from-green-500 to-emerald-600'
  },
  {
    name: 'E-commerce',
    layer: 'commerce',
    price: money('ecommerce'),
    period: '/month',
    tagline: 'In-store pickup & direct online checkout',
    description: 'Complete online checkout for counter pickup and local orders without marketplace commissions.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Fast online payment collection',
      'In-store & curbside counter pickup',
      'No marketplace commission on orders',
      'Local fulfillment & shipping options',
      'Order management dashboard'
    ],
    excluded: ['Deposit payment options'],
    commerceMode: 'Payments: full payment only',
    cta: 'Start free trial',
    popular: false,
    badge: 'CHECKOUT',
    color: 'from-cyan-500 to-blue-600'
  },
  {
    name: 'Omnichannel',
    layer: 'commerce',
    price: money('omnichannel'),
    period: '/month',
    tagline: 'Every channel, unified at your counter',
    description: 'Deposit reservations or full payment, counter pickup, and automated POS sync.',
    trial: '14-day free trial',
    features: [
      'Everything in the presence tiers',
      'Flexible payment (deposit OR full payment)',
      'In-store pickup & local fulfillment',
      'Advanced analytics',
      'API access & custom integrations',
      'Priority directory placement'
    ],
    excluded: [],
    commerceMode: 'Payments: deposit or full payment',
    cta: 'Start free trial',
    popular: false,
    badge: 'OMNICHANNEL',
    color: 'from-indigo-500 to-purple-600'
  }
];

export default function FeaturesPage() {
  const { withUTM } = useUTM();

  return (
    <div className="vs-features-page min-h-screen bg-white flex flex-col">
      <PublicChromeHeader actions={
        <div className="flex items-center gap-3">
          <a href="/auth/login" className={chromeActionGhost} style={chromeActionShadow}>Sign In</a>
          <a href={withUTM('/auth/signup')} className={chromeActionPrimary} style={chromeActionShadow}>Get Started</a>
        </div>
      } />

      {/* Hero Section */}
      <section className="py-20 min-h-[88svh] flex items-center bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center w-full">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
          >
            <Badge className="mb-4">Built for Independent Physical Retailers</Badge>
            <h1 className="text-5xl md:text-6xl font-bold text-neutral-900 mb-6">
              Make your physical shelves visible.
            </h1>
            <p className="text-xl text-neutral-600 mb-8 max-w-3xl mx-auto">
              When nearby shoppers search for what you carry, they should find your store, not just a supermarket. Start with a free listing, connect your Clover POS or catalog to Google Search, Shopping, and Maps, and put your products on the map before pickup at your counter. From first listing to full local commerce.
            </p>
            <div className="flex items-center justify-center gap-4">
              <a href={withUTM('/directory')} onClick={() => trackPublicEvent('cta_click', { page: '/features', label: 'claim_free_listing', destination: '/directory' })}>
                <Button size="lg">Claim your free listing</Button>
              </a>
              <Link href="#pricing" onClick={() => trackPublicEvent('pricing_anchor_click', { page: '/features' })}>
                <Button variant="secondary" size="lg">View pricing</Button>
              </Link>
            </div>
          </motion.div>
        </div>
      </section>

      {/* The invisible shelf problem — compressed; the full argument lives at /why-visibleshelf */}
      <section className="py-16 bg-white border-b border-neutral-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="border-2 border-neutral-900 bg-white p-8 md:p-10">
            <h2 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-4">
              The invisible shelf problem
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed mb-4">
              When nearby shoppers search for what you carry, they should find your store, not just a
              supermarket. Your physical store is already the fulfillment center: pickup at the counter,
              no delivery fleet to manage, no marketplace commission on in-store sales.
            </p>
            <p className="text-neutral-600 leading-relaxed mb-4">
              VisibleShelf is built by retailers for retailers: the bridge between physical shelves and
              local search, without an expensive e-commerce agency.
            </p>
            <p className="text-lg text-neutral-900 font-medium leading-relaxed mb-6">
              Your store&rsquo;s website — as light as a page with your story, photos and a WhatsApp button, or as full as a live catalog that shows up everywhere nearby shoppers look.
            </p>
            <Link
              href="/why-visibleshelf"
              className="inline-flex items-center border-2 border-neutral-900 px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-neutral-900 hover:text-white transition-colors"
            >
              Read the full argument
            </Link>
          </div>
        </div>
      </section>

      {/* Capability chapters — the hub routes to detail pages; it is not a feature grid.
          The id="qr" anchor is preserved for legacy /features#qr links;
          the canonical QR content lives at /features/visibility#qr. */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-4">
              Capability chapters
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed">
              Each chapter is a depth surface: the hub routes you there instead of repeating the
              detail here.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <Link
              href="/features/catalog"
              onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/catalog' })}
              className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50"
            >
              <img src="/images/marketing/hero-art/catalog-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-catalog" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Connected Catalog</h3>
              <p className="relative text-sm text-neutral-700">POS sync, pricebook upload, item wizard, CSV import, and barcode scanning. Connect your inventory once.</p>
            </Link>
            <Link href="/features/visibility" id="qr" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/visibility' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/visibility-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-visibility" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Local Visibility</h3>
              <p className="relative text-sm text-neutral-700">Google Search, Shopping, and Maps surfaces, Business Profile sync, directory presence, and QR codes, so shoppers find you where they search.</p>
            </Link>
            <Link href="/features/storefront" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/storefront' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/storefront-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-storefront" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Storefront &amp; Addresses</h3>
              <p className="relative text-sm text-neutral-700">A product catalog with search, store maps, and SEO on your VisibleShelf page, a subdomain, or your own domain.</p>
            </Link>
            <Link href="/features/commerce" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/commerce' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/commerce-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-commerce" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Commerce &amp; Pickup</h3>
              <p className="relative text-sm text-neutral-700">Commitment commerce, holding deposits, shopper payment choice, and pickup-oriented checkout.</p>
            </Link>
            <Link href="/features/multi-location" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/multi-location' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/multi-location-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-multi-location" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Multi-location Scale</h3>
              <p className="relative text-sm text-neutral-700">Organization accounts, inheritance, upgrades, and propagation, so you operate many locations without copying work store by store.</p>
            </Link>
            <Link href="#capabilities" onClick={() => trackPublicEvent('section_anchor_click', { page: '/features', anchor: '#capabilities' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/why-visibleshelf-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-measurement" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Measurement &amp; Operations</h3>
              <p className="relative text-sm text-neutral-700">The capability matrix and tier progression below: what each plan includes, grouped by journey stage, surface, and tier.</p>
            </Link>
          </div>
        </div>
      </section>

      {/* Surface picker — the shared tier showcase (peer-mode triad + growth ladder) */}
      <section className="py-16 bg-white">
        <FeaturesShowcase mode="hybrid" />
      </section>

      {/* 14-Day Trial Section */}
      <section className="py-16 bg-neutral-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white border-2 border-green-200 p-8 vs-feature-hard-shadow">
            <div className="flex items-start gap-6">
              <div className="shrink-0 border border-green-300 bg-green-50 px-3 py-2 text-sm font-bold text-green-700">Free trial</div>
              <div className="flex-1">
                <h2 className="text-3xl font-bold text-neutral-900 mb-3">14-Day Free Trial</h2>
                <p className="text-lg text-neutral-700 mb-6">
                  Try any tier with full access to its features. No credit card required.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-3">What's Included:</h3>
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Trial any paid tier before you commit</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Full access to all tier features</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Clover POS integration & automatic sync</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Google Search, Shopping & Maps visibility</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Platform directory & storefront (Storefront+)</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Use your real inventory and storefront data</span>
                      </li>
                    </ul>
                  </div>

                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-3">What to know:</h3>
                    <ul className="space-y-2 text-sm text-neutral-700">
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>14 days from account creation</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>No credit card required to start</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Choose your tier at signup</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Add payment before trial ends to continue</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Cancel during the trial with no charges</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>If you don't upgrade, your account moves into read-only visibility mode: your storefront, directory, and Google listings stay online, but you can't add or update products or sync new changes until you choose a paid plan.</span>
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="bg-green-50 border border-green-300 p-4">
                  <p className="text-sm text-neutral-800">
                    <strong>Tip:</strong> Use the trial to connect Clover, preview your product visibility, and decide which paid surface fits your store before you pay.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Decision matrix — surface × buying-mode selector (Slice 6.6) */}
      <DecisionMatrixSection />

      {/* Pricing Section */}
      <section id="pricing" className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Simple, Transparent Pricing
            </h2>
            <p className="text-xl text-neutral-600 max-w-2xl mx-auto mb-6">
              Choose the plan that's right for your business. Individual locations or multi-location chains.
            </p>

            {/* Trial Benefits */}
            <div className="inline-flex items-center gap-6 bg-white border border-primary-200 px-6 py-4 ">
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">14-Day Free Trial</span>
              </div>
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">No Credit Card Required</span>
              </div>
              <div className="flex items-center gap-2">
                <svg aria-hidden="true" className="w-5 h-5 text-primary-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-sm font-medium text-neutral-900">Cancel Anytime</span>
              </div>
            </div>
          </div>

          {/* Plan Type Tabs */}
          <div className="flex justify-center mb-8">
            <div className="inline-flex flex-wrap justify-center bg-white border border-neutral-200 p-1">
              <button className="px-4 sm:px-6 py-2 bg-neutral-900 text-white font-medium text-sm whitespace-nowrap">
                Individual Location
              </button>
              <button className="px-4 sm:px-6 py-2 text-neutral-600 hover:text-neutral-900 font-medium text-sm whitespace-nowrap">
                Multi-Location Chain
              </button>
            </div>
          </div>

          <div className="space-y-14">
            {([
              { layer: 'presence', title: 'Entry Presence: choose your visibility surface', blurb: 'Pick where you want to be found. Start free, then upgrade the surface you need.' },
              { layer: 'commerce', title: 'Commerce: choose how customers pay', blurb: "Add selling when you're ready: deposits, full online payment, or both." },
            ] as const).map(({ layer, title, blurb }) => (
              <div key={layer}>
                <div className="text-center mb-6">
                  <h3 className="text-2xl font-bold text-neutral-900 mb-2">{title}</h3>
                  <p className="text-neutral-600 max-w-2xl mx-auto">{blurb}</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {tiers.filter((t) => t.layer === layer).map((tier, index) => (
                    <motion.div
                      key={tier.name}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true }}
                      transition={{ delay: index * 0.1 }}
                      className={`bg-white  p-8 ${
                        tier.popular ? 'ring-2 ring-primary-600 vs-feature-hard-shadow scale-105' : 'border border-neutral-200'
                      }`}
                    >
                      {tier.popular && (
                        <Badge variant="outline" className="mb-4 border-2 border-neutral-900 text-neutral-900 font-bold tracking-wide uppercase">Most Popular</Badge>
                      )}
                      <h3 className="text-2xl font-bold text-neutral-900 mb-2">{tier.name}</h3>
                      <p className="text-neutral-600 mb-4">{tier.description}</p>
                      <div className="mb-6">
                        <span className="text-5xl font-bold text-neutral-900">{tier.price}</span>
                        <span className="text-neutral-600">{tier.period}</span>
                      </div>

                      {tier.commerceMode && (
                        <div className="mb-4 p-3 bg-neutral-50 border border-blue-200">
                          <div className="text-sm text-blue-700">{tier.commerceMode}</div>
                        </div>
                      )}

                      <a href={tier.price === 'Free' ? '/directory' : withUTM('/auth/signup')} className="block mb-6">
                        <Button className="w-full" variant={tier.popular ? 'primary' : 'secondary'}>
                          {tier.cta}
                        </Button>
                      </a>
                      <ul className="space-y-3">
                        {tier.features.map((feature: any, idx: number) => (
                          <li key={idx} className="flex items-start text-sm text-neutral-700">
                            <svg aria-hidden="true" className="w-5 h-5 text-primary-600 mr-2 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                            </svg>
                            {typeof feature === 'object' ? feature.featureName || feature.featureKey : feature}
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Capability reference — measurement & operations live here, subordinate to the chapters above */}
      <section id="capabilities" className="py-20 bg-white scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Capabilities, not just features
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Your plan includes capabilities: commerce types, fulfillment, storefront options, coupons, funnels, and more. "Flexible" means every option in that capability is included.
            </p>
          </div>

          {/* Capability Matrix Table - capability-aware, powered by shared component */}
          <CapabilityComparisonMatrix />

          {/* Tier Progression Visual — the V3 layer journey */}
          <div className="mt-16 text-center">
            <h3 className="text-2xl font-bold text-neutral-900 mb-8">Your growth journey</h3>
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 max-w-5xl mx-auto">
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  1
                </div>
                <h4 className="font-semibold text-emerald-600 mb-1">Free</h4>
                <p className="text-sm text-neutral-600">You're on the map</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-neutral-900 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  2
                </div>
                <h4 className="font-semibold text-blue-600 mb-1">Starter</h4>
                <p className="text-sm text-neutral-600">Own your listing</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  3
                </div>
                <h4 className="font-semibold text-green-600 mb-1">Discovery</h4>
                <p className="text-sm text-neutral-600">Get found on Google</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-neutral-900 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  4
                </div>
                <h4 className="font-semibold text-purple-600 mb-1">Storefront</h4>
                <p className="text-sm text-neutral-600">Open your store</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-amber-500 to-orange-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  5
                </div>
                <h4 className="font-semibold text-amber-600 mb-1">Commerce</h4>
                <p className="text-sm text-neutral-600">Start selling</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-neutral-900">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-bold text-white mb-4">
            Ready to bring your physical shelves online?
          </h2>
          <p className="text-xl text-neutral-300 mb-8 max-w-2xl mx-auto">
            Your store may already be listed in our directory. Claim it free in a few minutes, connect your inventory, from Clover POS to Google Search, Shopping, and Maps, and put your products on the map for nearby shoppers.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <a href={withUTM('/directory')}>
              <Button size="lg" variant="secondary">
                Claim your free listing
              </Button>
            </a>
            <Link href="/contact">
              <Button size="lg" variant="ghost" className="bg-transparent text-white border border-white hover:bg-white hover:text-primary-600">
                Contact Sales
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
