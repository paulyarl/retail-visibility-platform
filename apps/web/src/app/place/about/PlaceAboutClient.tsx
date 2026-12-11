'use client';

import Link from 'next/link';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import DirectoryBusinessSearch from '@/components/directory/DirectoryBusinessSearch';
import ShelfSlotsPreview from '@/components/place/ShelfSlotsPreview';
import {
  ShieldCheck,
  MapPin,
  ShoppingBag,
  TrendingUp,
  ArrowRight,
  Store,
  Search,
  CheckCircle2,
  Sparkles,
  Package,
  Building2,
  Users,
  Check,
  FileText,
  Tag,
  ToggleRight,
} from 'lucide-react';
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';
import MerchantAddOnsStrip from '@/components/merchant/AddOnsStrip';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import { trackPublicEvent } from '@/lib/analytics';
import { CONNECT_CONNECTIVE_LINE, PACKAGE_ADDONS } from '@/lib/package-ladder';
import AddonsStrip from '@/components/AddonsStrip';

function tierPrice(key: string): string {
  const price = TIER_PRICING[key];
  return price === 0 ? 'Free' : `$${price}/mo`;
}

// The published package ladder (merchant-communication pivot, D1 — the
// Entry Presence triad was retired; presence/commitment/ecommerce demoted).
// Names and prices come from the tier ladder; the mode framing mirrors
// GATEWAY_PACKAGE_RUNGS in DirectoryPresenceUpgradeOptionsService so a
// claimed tenant sees the same packages here as on the claim screen.
const GATEWAY_PACKAGE_RUNGS = [
  {
    key: 'discovery',
    surface: 'Third-party (Google)',
    image: '/assets/place/p02-google-visibility-hero.png',
    primary: false,
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
    icon: Search,
    title: 'Put your products on Google',
    description:
      'Put your products on the map—literally. Connect your register or spreadsheet to Google so shoppers searching for specific items like "cassava flour", "halal ribeye", or specialty imports see your in-stock inventory on Google Maps.',
    features: [
      'Up to 75 products indexed for local search',
      'Item-level "In-Stock Nearby" discovery',
      'Google listing synchronization',
      'Customer direction and phone call tracking',
    ],
  },
  {
    key: 'storefront',
    surface: 'VisibleShelf storefront',
    image: '/assets/place/p01-clover-storefront-hero.png',
    primary: true,
    badgeColor: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
    icon: ShoppingBag,
    title: 'A designed storefront that shows your work',
    description:
      'A branded, browsable storefront on your Visible Shelf address — your aisles, your prices, gallery and hours. Checkout, a custom domain, and review management are add-ons you switch on when you need them.',
    features: [
      'Branded mobile web app (installable PWA)',
      'Gallery, hours & full catalog browse',
      'Up to 200 inventory items',
      'Checkout, custom domain, and review management as add-ons',
    ],
  },
  {
    key: 'omnichannel',
    surface: 'Storefront + checkout',
    image: '/assets/place/p03-deposit-commerce-hero-v2.png',
    primary: false,
    badgeColor: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
    icon: Store,
    title: 'Sell with deposit checkout and pickup',
    description:
      'The full commerce surface — your storefront plus checkout built in. Shoppers pay a deposit and pick up at your counter, or pay in full. Your register stays the fulfillment point — no delivery fleet, no marketplace commission on in-store sales.',
    features: [
      'Deposit checkout and full online payment (Stripe)',
      'Branded storefront on your Visible Shelf address',
      'Up to 2,000 inventory items',
      'Pickup and local fulfillment built in',
    ],
  },
  {
    key: 'professional',
    surface: 'Everything included',
    image: '/assets/place/p01-clover-storefront-hero.png',
    primary: false,
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    icon: Building2,
    title: 'Every tool, all included',
    description:
      'The full toolset — your own domain, Google review management with AI-drafted responses, social posting, and every layout and design option.',
    features: [
      'Everything in Get Sales',
      'Your own domain included',
      'Google review management + AI-drafted responses',
      'Social posting & full design flexibility',
    ],
  },
];

const CLAIM_CONTROL_BENEFITS = [
  {
    icon: Package,
    title: 'Confirm what you carry',
    description:
      'Confirm the product lines and staples your store is known to carry, and add custom lines when the preset list misses one. This is the middle layer between a bare listing and live inventory: better discovery now, with no stock-status claim.',
  },
  {
    icon: ToggleRight,
    title: 'Confirm how your store operates',
    description:
      'Confirm payment methods, accessibility, ownership, service options, and certifications — the non-product attributes shoppers use to decide whether your store fits. They render as facts you confirmed.',
  },
  {
    icon: FileText,
    title: 'Describe your store in your words',
    description:
      'Choose the suggested narrative, adopt it as an editable template, or write your own description so the public page sounds like your business.',
  },
  {
    icon: Tag,
    title: 'Choose your store categories',
    description:
      'Manage your primary and secondary categories. Claiming lets you confirm, correct, or remove the secondary shelves already assigned to your listing.',
  },
];

const CONNECT_PREVIEW_STEPS = [
  { label: 'Step 1 — Claim your page', icon: Store, current: false },
  { label: 'Step 2 — Connect Preview', icon: Package, current: true },
  { label: 'Step 3 — See it live', icon: Search, current: false },
];

export default function PlaceAboutClient() {
  return (
    <div className="vs-place-about-page min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100">
      {/* ─── Hero Section ─── */}
      <section className="vs-place-about-hero" aria-labelledby="place-about-title">
        <div className="vs-place-about-container vs-place-about-hero-grid">
          <div className="vs-place-about-hero-copy">
            <h1 id="place-about-title" className="vs-place-about-title">
              Make your physical shelves <br className="hidden sm:inline" />
              visible to local shoppers.
            </h1>

            <p className="vs-place-about-lede">
              Google knows your address, but not what is inside your door. When neighbors search
              for specialty items, big-box chains and delivery apps often win because your products
              aren&apos;t on the map yet.
            </p>

            <p className="vs-place-about-hero-support">
              Claim your free listing in a few minutes and confirm the products or staples you carry —
              no catalog required. A claimed page already carries your story, photos, hours, and a
              WhatsApp button — some stores stop there, and it is a complete website. When you are ready,
              approve the Clover or Square connection, send your NRS pricebook,
              or add your items by hand. Shoppers can find you now, and richer product visibility can follow
              where eligible. <strong>No delivery fleet to manage and no marketplace commission.</strong>
            </p>

            <div className="vs-place-about-actions">
              <DirectoryBusinessSearch variant="hero" label="Find your store" />
              <Link
                href="/directory/add-business"
                onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: 'add_storefront_hero', destination: '/directory/add-business' })}
                className="vs-place-about-secondary-action"
              >
                Add a New Storefront
              </Link>
            </div>
          </div>

          <aside className="vs-place-about-hero-proof" aria-label="Visibility facts">
            <ul>
              <li>
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>A real page from day one — story, photos, WhatsApp</span>
              </li>
              <li>
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Start with five free product slots</span>
              </li>
              <li>
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Pickup stays at your counter</span>
              </li>
              <li>
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>No marketplace commission on in-store sales</span>
              </li>
              <li>
                <Store className="w-5 h-5" aria-hidden="true" />
                <span>Built for Independent Physical Retailers</span>
              </li>
            </ul>
          </aside>
        </div>
      </section>

      {/* ─── The Ladder: claim → connect → live ─── */}
      <section className="vs-place-about-section vs-place-about-ladder" aria-labelledby="place-about-ladder-title">
        <div className="vs-place-about-container">
          <div className="vs-place-about-section-head">
            <h2 id="place-about-ladder-title">
              Claim your page. Connect your inventory. See it live.
            </h2>
            <p>
              Only step one is required. A claimed page — story, photos, hours, contact buttons — is
              already a working website; inventory and everything past it is optional growth.
            </p>
          </div>

          <ol className="vs-place-about-steps">
            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">1</span><h3>Claim your page</h3></div>
              <p>
                Two minutes, no credit card. Your hours, phone, photos, categories, product-line and
                store-feature confirmations, description, and a web address you control — before you
                ever manage inventory.
              </p>
            </li>

            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">2</span><h3>Connect your inventory</h3></div>
              <p>
                Clover and Square sync straight from the register, NRS pricebooks upload in a click, and
                with no register connection you can walk items through the item wizard — name, price, variants, photos —
                or import a CSV you build yourself. You only need the one you have — it stocks your
                first 5 products, free.
              </p>
            </li>

            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">3</span><h3>See it live</h3></div>
              <p>
                Products on your page in minutes. On Google in days to weeks — Google sets that clock,
                not us.
              </p>
            </li>
          </ol>

          <p className="vs-place-about-system-narrative">
            <strong>Local retail visibility starts before a merchant signs up.</strong>{' '}
            VisibleShelf assembles what is publicly known about a business into a free listing. The
            owner can claim that listing, correct the record, and control the pre-inventory facts
            shoppers rely on — categories, product lines or staples, store features, and the public
            description. When ready, the owner connects inventory through whichever path exists:
            Clover, Square, an NRS pricebook, manual entry, or a merchant-built CSV. From there, the
            same product truth can appear first on the merchant&apos;s page and then across
            directory, Google, hosted storefront, or custom-address surfaces where enabled. Shopper
            discovery can become a call, visit, inquiry, reservation, purchase, or pickup. The loop
            is complete when the merchant can review what visibility produced.
          </p>
        </div>
      </section>

      <section className="vs-place-about-section vs-place-about-control" aria-labelledby="place-about-control-title">
        <div className="vs-place-about-container">
          <div className="vs-place-about-section-head">
            <h2 id="place-about-control-title">
              Claiming puts you in control before inventory
            </h2>
            <p className="vs-place-about-section-fact">Included with a free claim</p>
            <p>
              The free claim is not just a verification badge. It puts the pre-inventory layer in your
              hands — what you carry, how your store operates, how you describe it, and which category
              shelves it belongs on.
            </p>
          </div>

          <ol className="vs-place-about-spec-list">
            {CLAIM_CONTROL_BENEFITS.map((benefit) => (
              <li key={benefit.title}>
                <h3>{benefit.title}</h3>
                <p>{benefit.description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ─── The Invisible Shelf Problem ─── */}
      <section className="vs-place-about-section vs-place-about-problem" aria-labelledby="place-about-problem-title">
        <div className="vs-place-about-container">
          <div className="vs-place-about-section-head">
            <h2 id="place-about-problem-title">
              Why local shoppers walk past your store to buy online
            </h2>
            <p className="vs-place-about-section-fact">The local retail gap</p>
            <p>
              Search engines treat physical stores like static pins on a map. When customers search for specific items,
              they find big e-commerce sites or national chains, even when you have the exact item on your shelf 2 blocks away.
            </p>
          </div>

          <div className="vs-place-about-problem-table">
            <article>
              <h3>1. The Generic Map Pin</h3>
              <p>
                Google, Yelp, and Apple Maps only know your store as a generic category label like &quot;Grocery&quot; or &quot;Convenience Store&quot;. They cannot see your unique inventory, imported goods, or fresh items.
              </p>
              <p className="vs-place-about-result">
                Result: Little or no product-level search visibility
              </p>
            </article>

            <article>
              <h3>2. The Displaced Shopper</h3>
              <p>
                When a local resident searches for a specialty ingredient, spice, or provision, search engines direct them to Amazon or order via DoorDash at a 30% markup because your stock isn&apos;t indexed.
              </p>
              <p className="vs-place-about-result">
                Result: Lost foot traffic and basket sales
              </p>
            </article>

            <article>
              <h3>3. The Visible Shelf</h3>
              <p>
                By claiming your listing and putting your products on the map—from your register or spreadsheet to Google Search, Shopping, and Maps—your physical shelves become searchable on Google Maps and across the web. Local searchers see your in-stock items and drive to your store to buy.
              </p>
              <p className="vs-place-about-result">
                Result: Real customers through your front door
              </p>
            </article>
          </div>

          {/* Directory = bidirectional shelf exposure — the channel maps can't match */}
          <aside className="vs-place-about-category-note">
            <h3>
              Every shelf you belong on — not just one dot on a map
            </h3>
            <p>
              Google shows your store as a single pin under one category label. Our directory works both ways:
              your page exposes <strong>every category shelf you qualify for</strong> — and each of those shelf
              pages carries your business. A specialty grocer can surface under African Grocery, International
              Foods, and Halal all at once, with no extra work. It&apos;s presence Google structurally can&apos;t
              give you.
            </p>
          </aside>
        </div>
      </section>

      {/* ─── Connect Preview: the first 5 products ─── */}
      <section className="vs-place-about-section vs-place-about-connect bg-white dark:bg-neutral-900 border-y border-neutral-200 dark:border-neutral-800 py-16">
        <div className="max-w-5xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6">
              <h2 className="text-3xl font-bold tracking-tight mb-4">
                This is what connecting looks like.
              </h2>
              <ol className="vs-place-about-connect-progress" aria-label="Claim, connect, and live progress">
                {CONNECT_PREVIEW_STEPS.map((step) => {
                  const Icon = step.icon;
                  return (
                    <li key={step.label} aria-current={step.current ? 'step' : undefined}>
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{step.label}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed text-base mb-6">
                Connect your inventory — Clover or Square sync straight from the register, an NRS
                pricebook uploads in a click, or you add items in the dashboard: the item wizard walks
                you through name, price, variants, photos and categories, or you curate a spreadsheet
                yourself and import it when it&apos;s ready — and your first 5 products land on your page
                like the sample shelf. Pick the items customers constantly call to ask about, or the
                specialty items chain supermarkets never stock.
              </p>
              <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed text-base mb-8">
                Shoppers searching those items nearby see your real prices and an{' '}
                <strong>&quot;In-Stock at Store&quot;</strong> badge, pointing them straight to your register.
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Start before inventory:</strong> claiming lets you confirm the product lines you carry without a catalog; then connect on whichever you have — Clover, Square, NRS pricebook or manual entry (item wizard, or your own CSV) — and your first 5 slots are free.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Sample shelf above:</strong> those five items are illustrative — your catalog replaces them the moment you connect.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Direct in-store foot traffic:</strong> Shoppers see the item is nearby and come in to purchase.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Expand anytime:</strong> Ready to bring whole aisles online? the Get Seen storefront carries up to 200 products; the Get Nearby discovery index covers up to 75.
                  </span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <ShelfSlotsPreview
                framing={{ heading: 'Your page after you connect', badge: 'Sample shelf' }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* ─── Published packages ─── */}
      <section className="vs-place-about-section vs-place-about-packages max-w-5xl mx-auto px-6 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="text-3xl font-bold tracking-tight mb-3">
            Pick the package that fits
          </h2>
          <p className="text-neutral-600 dark:text-neutral-400 text-base">
            <span className="font-semibold text-neutral-900 dark:text-white">
              {CONNECT_CONNECTIVE_LINE}
            </span>{' '}
            Your claimed listing is the free gateway — connect once, then choose where your products
            show up. The rest is a step up from here, not a replacement. Every option works with the
            register you already run — Clover and Square sync your real catalog, NRS pricebooks
            upload as a CSV, and a register with neither goes in by hand — the item wizard, or a CSV
            you curate.
          </p>
        </div>

        <div className="max-w-4xl mx-auto mb-14 text-center">
          <p className="text-sm font-semibold text-neutral-900 dark:text-white mb-2">
            Add-ons that run on what you already have
          </p>
          <AddonsStrip items={PACKAGE_ADDONS} />
        </div>

        {/* Service add-ons — Launch Pack / Managed+ / Design Pack / domain
            (merchant-comm pivot D3/D9) */}
        <div className="max-w-5xl mx-auto mb-14">
          <MerchantAddOnsStrip />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {GATEWAY_PACKAGE_RUNGS.map((mode) => {
            const name = TIER_DISPLAY_NAMES[mode.key];
            return (
              <div
                key={mode.key}
                className={`bg-white dark:bg-neutral-900 p-7 border flex flex-col justify-between hover:border-violet-400 dark:hover:border-violet-600 transition-colors ${
                  mode.primary
                    ? 'border-violet-300 dark:border-violet-700 ring-1 ring-violet-200 dark:ring-violet-800'
                    : 'border-neutral-200 dark:border-neutral-800'
                }`}
              >
                <div>
                  <img
                    src={mode.image}
                    alt={`${mode.title} preview`}
                    className="w-full h-36 object-cover mb-4 border border-neutral-100 dark:border-neutral-800"
                  />
                  <div className="flex items-start justify-between gap-2 mb-4">
                    <div className="flex flex-col items-end gap-1">
                      <span className={`text-xs font-semibold px-2.5 py-1 border ${mode.badgeColor}`}>
                        {name}
                      </span>
                      {mode.primary && (
                        <span className="text-xs font-semibold text-violet-700 dark:text-violet-300">
                          Recommended
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-1">
                    {mode.title}
                  </h3>
                  <p className="text-xs font-semibold text-violet-600 dark:text-violet-300 mb-3">
                    {mode.surface}
                  </p>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed mb-4">
                    {mode.description}
                  </p>
                  <p className="text-lg font-bold text-neutral-900 dark:text-white mb-6">
                    {tierPrice(mode.key)}
                  </p>

                  <div className="space-y-2.5 mb-8">
                    {mode.features.map((feature, i) => (
                      <div key={i} className="flex items-start gap-2.5 text-xs text-neutral-700 dark:text-neutral-300">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <Link
                  href={`/auth/signup?tier=${mode.key}`}
                  onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: `choose_${mode.key}`, destination: '/auth/signup' })}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 vs-place-about-choice-button whitespace-nowrap font-semibold text-sm transition-colors"
                >
                  Choose {name} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>

        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400 mt-8 max-w-2xl mx-auto">
          Get Nearby indexes 75 products; Get Seen and above carry 200+, all on a platform
          subdomain. Coupons, funnels, social commerce, wholesale matching, and chatbot are
          add-ons on every package.
        </p>
      </section>

      {/* ─── Listing provenance and trust ─── */}
      <section id="listing-provenance" className="vs-place-about-section vs-place-about-provenance border-y-2 border-neutral-900 bg-white py-16">
        <div className="max-w-5xl mx-auto px-6">
          <div className="text-center max-w-3xl mx-auto mb-10">
            <h2 className="text-3xl font-bold tracking-tight mb-3">
              How listings stay useful and current
            </h2>
            <p className="text-neutral-600 dark:text-neutral-400 text-base leading-relaxed">
              Listings begin with public business information and improve as owners claim,
              correct, and enrich them.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 border-2 border-neutral-900 bg-neutral-50">
            <div className="border-b md:border-b-0 md:border-r border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Public record first</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                We list local businesses from public information. No signup, no data entry, no action required.
              </p>
            </div>
            <div className="p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Owner correction and enrichment</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                The platform fills gaps, assigns categories, and prepares your discovery surfaces — directory, Google, and storefront.
              </p>
            </div>
            <div className="border-t md:border-r border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Review before publication</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                If your store is missing, request a free listing. Confirm the email verification link; submissions are reviewed before being published.
              </p>
            </div>
            <div className="border-t border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Useful through maintenance</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                This is not a static list. It becomes more accurate and more useful as merchants claim listings, update details, and connect their catalogs.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ─── The Store is the Fulfillment Center (DoorDash Contrast) ─── */}
      <section className="vs-place-about-section vs-place-about-ink-band bg-slate-900 text-white py-16 border-t border-slate-800">
        <div className="max-w-5xl mx-auto px-6">
          <div className="max-w-3xl mb-12">
            <h2 className="text-3xl font-extrabold tracking-tight mt-2 mb-4">
              Your physical store is already a fulfillment center.
            </h2>
            <span className="text-xs font-bold text-violet-300">
              The Retail Advantage
            </span>
            <p className="text-slate-300 text-base leading-relaxed">
              Third-party delivery apps burn millions on gig drivers, dark stores, and refrigerated vans,
              then charge retailers 25% to 30% of their sales to pay for it. Physical retailers already have a superior model:
            </p>
          </div>

          <div className="vs-place-about-advantage-list">
            <div className="vs-place-about-advantage-row">
              <Building2 className="w-6 h-6" aria-hidden="true" />
              <div>
                <h3>No extra rent or storage</h3>
                <p>
                  You already pay rent for your storefront, electricity for your coolers, and wages for your staff.
                  Your shelves are already stocked and ready.
                </p>
              </div>
            </div>

            <div className="vs-place-about-advantage-row">
              <Users className="w-6 h-6" aria-hidden="true" />
              <div>
                <h3>The Shopper is the Delivery Driver</h3>
                <p>
                  When customers see your item online, they drive to your store, pick it up at your counter,
                  and take it home themselves, without driver delays or damaged goods.
                </p>
              </div>
            </div>

            <div className="vs-place-about-advantage-row">
              <Package className="w-6 h-6" aria-hidden="true" />
              <div>
                <h3>Basket Expansion at Counter</h3>
                <p>
                  When a customer comes through your doors to buy the specific item they found online,
                  they browse your aisles and add 2 to 3 more items to their physical basket.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── How to Claim in 60 Seconds ─── */}
      <section className="vs-place-about-section vs-place-about-claim max-w-5xl mx-auto px-6 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="text-3xl font-bold tracking-tight mb-3">
            How to claim your listing
          </h2>
          <p className="text-neutral-600 dark:text-neutral-400 text-base">
            No credit card required. Claiming is free, straightforward, and gives you control over your presence.
          </p>
        </div>

        <ol className="vs-place-about-claim-steps">
          <li>
            <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">1</span><h3>Find Your Store</h3></div>
            <p>
              Search by business name or address in the public directory to locate your pre-seeded place page.
            </p>
          </li>

          <li>
            <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">2</span><h3>Confirm Ownership</h3></div>
            <p>
              Verify with a quick phone or email code. Once approved, your verified badge appears on the listing.
            </p>
          </li>

          <li>
            <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">3</span><h3>Connect Your Inventory</h3></div>
            <p>
              Clover or Square connection, NRS pricebook upload, or items you add yourself — the item
              wizard or a CSV you build. Your first 5 products appear on your page right away.
            </p>
          </li>
        </ol>

        {/* D8 trial terms, stated where the paid choice is made */}
        <div className="mt-12">
          <TrialTermsCard />
          <p className="text-center text-sm text-neutral-500 dark:text-neutral-400 mt-4">
            Claimed and wondering what happens next?{' '}
            <Link href="/getting-started" className="text-blue-700 dark:text-blue-400 font-medium hover:underline">
              See the getting-started path
            </Link>
          </p>
        </div>
      </section>

      {/* ─── Final CTA Banner ─── */}
      <section className="vs-place-about-section vs-place-about-final border-t-2 border-neutral-900 bg-blue-700 py-16 text-white">
        <div className="max-w-4xl mx-auto px-6 text-center">
          <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight mb-4">
            Ready to bring your physical shelves online?
          </h2>
          <p className="text-violet-100 text-base sm:text-lg mb-8 max-w-2xl mx-auto leading-relaxed">
            Find your store&apos;s place page now. Claim it in a few minutes and start reaching the local customers
            already searching for what is sitting on your shelves.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <DirectoryBusinessSearch variant="hero" label="Find your store" />
            <Link
              href="/directory/add-business"
              onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: 'add_store_footer', destination: '/directory/add-business' })}
              className="vs-place-about-inverse-action"
            >
              Add My Store
            </Link>
          </div>
        </div>
      </section>

      <PoweredByFooter />
    </div>
  );
}
