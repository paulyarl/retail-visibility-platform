'use client';

import PublicChromeHeader, { chromeActionGhost, chromeActionPrimary, chromeActionShadow } from '@/components/PublicChromeHeader';
import { motion } from 'framer-motion';
import Link from 'next/link';
import { Button } from '@mantine/core';
import { Badge } from '@/components/ui';
import FeaturesShowcase from '@/components/FeaturesShowcase';
import PublicFooter from '@/components/PublicFooter';
import { useUTM } from '@/hooks/useUTM';
import CapabilityComparisonMatrix from '@/components/subscription/CapabilityComparisonMatrix';
import DecisionMatrixSection from '@/components/features/decision-matrix/DecisionMatrixSection';
import type { PublicMatrix } from '@/components/features/decision-matrix/DecisionMatrixGrid';
import PackageSelector from '@/components/merchant/PackageSelector';
import AddOnsStrip from '@/components/merchant/AddOnsStrip';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import CapabilityMatrixModal from '@/components/merchant/CapabilityMatrixModal';
import { trackPublicEvent } from '@/lib/analytics';
import { trackBehaviorClient } from '@/utils/behaviorTracking';
import { Network, Umbrella } from 'lucide-react';
import { useState } from 'react';

function CheckMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}




export default function FeaturesPageClient({ matrix = null }: { matrix?: PublicMatrix | null }) {
  const { withUTM } = useUTM();
  const [matrixOpen, setMatrixOpen] = useState(false);

  return (
    <div className="vs-features-page min-h-screen bg-white flex flex-col">
      <PublicChromeHeader actions={
        <div className="flex items-center gap-3">
          <a href="/auth/login" className={chromeActionGhost} style={chromeActionShadow}>Sign In</a>
          <a
            href={withUTM('/auth/signup?utm_content=features_get_started')}
            onClick={() => trackBehaviorClient({ entityType: 'platform', entityId: 'features_get_started_signup', entityName: 'Get Started (features header)', pageType: 'feature_page' })}
            className={chromeActionPrimary}
            style={chromeActionShadow}
          >Get Started</a>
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
              When nearby shoppers search for what you carry, they should find your store, not just a supermarket. Start with a free listing — its 5 product slots put your first items on the map — then connect your inventory, Clover, Square, NRS pricebook, or your own spreadsheet, to Google Search, Shopping, and Maps, and put your whole catalog on the map before pickup at your counter. From first listing to full local commerce.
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

      {/* Ways in — every entry lane ends in the same account; the directory
          claim is one path, not the only door. */}
      <section className="py-16 bg-white border-b border-neutral-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-3 text-center">
            Three ways in — same account either way
          </h2>
          <p className="text-lg text-neutral-600 mb-8 text-center max-w-2xl mx-auto">
            We may already have your business in the directory. Claiming it is free — but you never have to wait for us to find you.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <h3 className="font-bold text-neutral-900 mb-2">We found you</h3>
              <p className="text-sm text-neutral-700 mb-4">
                Your business may already be listed. Claim it free — your listing, your report, your own web address, 5 product slots on the map, your upgrades.
              </p>
              <a href={withUTM('/directory')} onClick={() => trackPublicEvent('cta_click', { page: '/features', label: 'way_in_claim', destination: '/directory' })} className="text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                Find my business →
              </a>
            </div>
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <h3 className="font-bold text-neutral-900 mb-2">You sign up</h3>
              <p className="text-sm text-neutral-700 mb-4">
                Pick a package and start the 14-day trial directly. We seed your listing and run your free intel report.
              </p>
              <a href={withUTM('/auth/signup?utm_content=features_way_in')} onClick={() => {
                trackPublicEvent('cta_click', { page: '/features', label: 'way_in_signup', destination: '/auth/signup' });
                trackBehaviorClient({ entityType: 'platform', entityId: 'features_way_in_signup', entityName: 'Sign up directly (features ways-in)', pageType: 'feature_page' });
              }} className="text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                Sign up directly →
              </a>
            </div>
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <h3 className="font-bold text-neutral-900 mb-2">You run many</h3>
              <p className="text-sm text-neutral-700 mb-4">
                Chains and franchises — organization accounts, propagation, scoped pricing. Talk to us.
              </p>
              <a href={withUTM('/contact?topic=sales')} onClick={() => trackPublicEvent('cta_click', { page: '/features', label: 'way_in_multi_location', destination: '/contact' })} className="text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                Talk to us →
              </a>
            </div>
          </div>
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
              supermarket. Your physical store is already where shoppers pick up: at the counter,
              no delivery fleet to manage, no marketplace commission on in-store sales.
            </p>
            <p className="text-neutral-600 leading-relaxed mb-4">
              VisibleShelf is built by retailers for retailers: the connection between your shelves and
              local search, without paying an agency.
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
              <p className="relative text-sm text-neutral-700">Register sync, pricebook upload, item wizard, CSV import, and barcode scanning. Connect your inventory once.</p>
            </Link>
            <Link href="/features/visibility" id="qr" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/visibility' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/visibility-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-visibility" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Local Visibility</h3>
              <p className="relative text-sm text-neutral-700">Google Search, Shopping, and Maps surfaces, Business Profile sync, directory presence, and QR codes, so shoppers find you where they search.</p>
            </Link>
            <Link href="/features/hours" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/hours' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/hours-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-hours" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <div className="relative flex items-center justify-between gap-3 mb-2">
                <h3 className="text-lg font-bold text-neutral-900">Live Hours</h3>
                <HoursStatusBadge status={{ status: 'open', label: 'Open now • Closes at 9:00 PM EST' }} size="xs" />
              </div>
              <p className="relative text-sm text-neutral-700">Four-state open status, split and overnight schedules, holiday-aware badges, and special hours projected across the shopper journey.</p>
            </Link>
            <Link href="/features/website" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/website' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/website-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-website" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Designed Website</h3>
              <p className="relative text-sm text-neutral-700">Get Established — your hours, photos, and story on a designed website, set up once. No catalog, no monthly bill.</p>
            </Link>
            <Link href="/features/storefront" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/storefront' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/storefront-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-storefront" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Storefront &amp; Addresses</h3>
              <p className="relative text-sm text-neutral-700">A product catalog with search, store maps, and SEO on your VisibleShelf page, a subdomain, or your own domain.</p>
            </Link>
            <Link href="/features/reputation" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/reputation' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/reputation-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-reputation" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Reputation</h3>
              <p className="relative text-sm text-neutral-700">Google review monitoring, AI-drafted replies, testimonials on your pages — and repair when a profile needs it.</p>
            </Link>
            <Link href="/features/deposits" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/deposits' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/deposits-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-deposits" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Deposits</h3>
              <p className="relative text-sm text-neutral-700">Get Deposits — shoppers reserve online with a deposit and pay the rest at your counter. Commerce without the full register.</p>
            </Link>
            <Link href="/features/commerce" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/commerce' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/commerce-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-commerce" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Commerce &amp; Pickup</h3>
              <p className="relative text-sm text-neutral-700">Deposit checkout, full online payment, pickup, delivery or shipping, and order management.</p>
            </Link>
            <Link href="/features/multi-location" onClick={() => trackPublicEvent('feature_detail_click', { from: '/features', to: '/features/multi-location' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/multi-location-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-multi-location" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Multi-location Scale</h3>
              <p className="relative text-sm text-neutral-700">Organization accounts, inheritance, upgrades, and propagation, so you operate many locations without copying work store by store.</p>
            </Link>
            <Link href="#capabilities" onClick={() => trackPublicEvent('section_anchor_click', { page: '/features', anchor: '#capabilities' })} className="relative overflow-hidden block border-2 border-neutral-900 p-6 bg-white hover:bg-neutral-50">
              <img src="/images/marketing/hero-art/why-visibleshelf-hero.svg" alt="" aria-hidden="true" data-artifact-slot="chapter-measurement" className="pointer-events-none absolute inset-y-0 right-0 h-full w-auto select-none" />
              <h3 className="relative text-lg font-bold text-neutral-900 mb-2">Measurement &amp; Operations</h3>
              <p className="relative text-sm text-neutral-700">The capability matrix and package progression below: what each package includes, grouped by journey stage, surface, and package.</p>
            </Link>
          </div>
        </div>
      </section>

      {/* Surface picker — the shared tier showcase (peer-mode triad + growth ladder) */}
      <section className="py-16 bg-white">
        <FeaturesShowcase mode="hybrid" />
      </section>

      {/* Real-merchant proof — renders only when published
          merchant_proof_list rows exist (D6; no composites) */}
      <MerchantProofSection />

      {/* 14-Day Trial Section */}
      <section className="py-16 bg-neutral-50">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white border-2 border-green-200 p-8 vs-feature-hard-shadow">
            <div className="flex items-start gap-6">
              <div className="shrink-0 border border-green-300 bg-green-50 px-3 py-2 text-sm font-bold text-green-700">Free trial</div>
              <div className="flex-1">
                <h2 className="text-3xl font-bold text-neutral-900 mb-3">14-Day Free Trial</h2>
                <p className="text-lg text-neutral-700 mb-6">
                  Try your chosen package with full access to its features. No credit card required.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                  <div>
                    <h3 className="font-semibold text-neutral-900 mb-3">What's Included:</h3>
                    <ul className="space-y-2 text-sm">
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Try any paid package before you commit</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Full access to every feature in your package</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Register integration & automatic sync</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>Google Search, Shopping & Maps visibility</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <CheckMark className="text-green-600" />
                        <span>VisibleShelf directory & storefront (Get Seen)</span>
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
                        <span>Pick your package at signup</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>Add payment before trial ends to continue</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>No card on file — nothing to cancel</span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-neutral-400 mt-0.5">•</span>
                        <span>When the trial ends you keep Get Found: your listing stays online in read-only mode — free, no cost, always — but you can't add or update products until you pick a paid package.</span>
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
      <DecisionMatrixSection matrix={matrix} />

      {/* Capability layers → where each becomes part of the deal.
          The strip carries its own heading; no page-level h2 here. */}
      <section className="py-16 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <ServiceLayerStrip />
        </div>
      </section>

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

            {/* Trial terms — the D8 vocabulary, one source */}
            <TrialTermsCard className="mx-auto max-w-4xl" />
            <button
              type="button"
              onClick={() => setMatrixOpen(true)}
              className="mt-6 text-sm font-semibold text-teal-700 underline-offset-4 hover:underline"
            >
              Compare every capability across packages
            </button>
          </div>

          <img
            src="/images/marketing/illustrations/ill-01-package-comparison.svg"
            alt="Packages grow in rings: Get Found is the map pin, Get Seen adds the storefront and review stars, Get Sales adds checkout"
            className="mx-auto mb-10 w-full max-w-2xl"
          />

          {/* Package selector — PUBLIC_PACKAGES-driven; the hand-rolled
              tier grid was retired in the merchant-communication pivot (P2). */}
          <PackageSelector source="/features" />

          <AddOnsStrip className="mt-12" />
        </div>
      </section>

      {/* Partner program — the wholesale lane for agencies & consultants;
          the prices above are the direct retail lane. */}
      <section className="py-16 bg-white border-t border-neutral-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="border-2 border-neutral-900 bg-white p-8 md:p-10 vs-feature-hard-shadow">
            <p className="text-xs font-semibold uppercase tracking-widest text-neutral-500 mb-2">Partner program</p>
            <h2 className="text-2xl md:text-3xl font-bold text-neutral-900 mb-4">
              Managing stores for clients, not just your own?
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed mb-6">
              Prices above are retail, direct. Agencies and consultants buy wholesale — roughly sixty
              percent of list — and run every account from one portal, with signed consent on each
              client link and a monthly ledger instead of per-store invoices. Certification is free.
            </p>
            <div className="flex items-center gap-4 flex-wrap">
              <a
                href="/partner"
                onClick={() => trackPublicEvent('cta_click', { page: '/features', label: 'partner_program', destination: '/partner' })}
                className="inline-flex items-center border-2 border-neutral-900 px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-neutral-900 hover:text-white transition-colors"
              >
                Explore the partner program
              </a>
              <a
                href="/partner/pricing"
                onClick={() => trackPublicEvent('cta_click', { page: '/features', label: 'partner_wholesale_pricing', destination: '/partner/pricing' })}
                className="text-sm font-semibold text-teal-700 underline-offset-4 hover:underline"
              >
                See wholesale pricing
              </a>
            </div>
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
              Your package includes capabilities: commerce types, fulfillment, storefront options, coupons, funnels, and more. "Flexible" means every option in that capability is included.
            </p>
          </div>

          {/* Capability Matrix Table - capability-aware, powered by shared component */}
          <CapabilityComparisonMatrix />

          {/* Tier Progression Visual — the V3 layer journey */}
          <div className="mt-16 text-center">
            <h3 className="text-2xl font-bold text-neutral-900 mb-8">Your growth journey</h3>
            <div className="flex flex-col lg:flex-row items-center justify-between gap-4 max-w-6xl mx-auto">
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-emerald-500 to-teal-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  1
                </div>
                <h4 className="font-semibold text-emerald-600 mb-1">Get Found</h4>
                <p className="text-sm text-neutral-600">You're on the map</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-violet-500 to-purple-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  2
                </div>
                <h4 className="font-semibold text-violet-600 mb-1">Get Established</h4>
                <p className="text-sm text-neutral-600">A designed website — once, not monthly</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-indigo-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  3
                </div>
                <h4 className="font-semibold text-blue-600 mb-1">Get Nearby</h4>
                <p className="text-sm text-neutral-600">Products on Google</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-green-500 to-emerald-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  4
                </div>
                <h4 className="font-semibold text-green-600 mb-1">Get Seen</h4>
                <p className="text-sm text-neutral-600">Your storefront, designed</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-purple-500 to-pink-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  5
                </div>
                <h4 className="font-semibold text-pink-600 mb-1">Get Deposits</h4>
                <p className="text-sm text-neutral-600">Reserve with a deposit</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-rose-500 to-orange-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  6
                </div>
                <h4 className="font-semibold text-rose-600 mb-1">Get Sales</h4>
                <p className="text-sm text-neutral-600">Sell at your counter</p>
              </div>
              <div className="hidden lg:block text-2xl text-neutral-400"></div>
              <div className="flex-1 text-center">
                <div className="w-16 h-16 bg-gradient-to-br from-amber-500 to-orange-600 rounded-full flex items-center justify-center text-white font-bold text-xl mx-auto mb-3">
                  7
                </div>
                <h4 className="font-semibold text-amber-600 mb-1">Get Scale</h4>
                <p className="text-sm text-neutral-600">Every tool, all included</p>
              </div>
            </div>
            <p className="mt-10 text-xs font-semibold uppercase tracking-widest text-neutral-400">Beyond the packages</p>
            <div className="mt-4 flex flex-col items-center justify-center gap-8">
              <div className="text-center">
                <div className="w-16 h-16 border-2 border-dashed border-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-slate-600">
                  <Network className="h-6 w-6" aria-label="Talk to us" />
                </div>
                <h4 className="font-semibold text-slate-700 mb-1">Get Chain</h4>
                <p className="text-sm text-neutral-600">Every location, one business — talk to us</p>
              </div>
              <div className="text-center">
                <div className="w-16 h-16 border-2 border-dashed border-slate-400 rounded-full flex items-center justify-center mx-auto mb-3 text-slate-600">
                  <Umbrella className="h-6 w-6" aria-label="Talk to us" />
                </div>
                <h4 className="font-semibold text-slate-700 mb-1">Get Franchised</h4>
                <p className="text-sm text-neutral-600">Your brand, licensed locations — talk to us</p>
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
            Your store may already be listed in our directory. Claim it free in a few minutes — its 5 product slots put your first items on the map — then connect your inventory, Clover, Square, NRS pricebook, or your own spreadsheet, to Google Search, Shopping, and Maps, and put your whole catalog on the map for nearby shoppers.
          </p>
          <div className="flex items-center justify-center gap-4 flex-wrap">
            <a href={withUTM('/directory')}>
              <Button size="lg" variant="secondary">
                Claim your free listing
              </Button>
            </a>
            <Link href="/contact?topic=sales">
              <Button size="lg" variant="ghost" className="bg-transparent text-white border border-white hover:bg-white hover:text-primary-600">
                Contact Sales
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <CapabilityMatrixModal isOpen={matrixOpen} onClose={() => setMatrixOpen(false)} />

      <PublicFooter />
    </div>
  );
}
