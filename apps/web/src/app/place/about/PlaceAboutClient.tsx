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
  Clock,
  FileText,
  Hash,
  Tag,
  ToggleRight,
} from 'lucide-react';
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';
import { ADDON_PRICING } from '@/lib/tiers/public-pricing';
import MerchantAddOnsStrip from '@/components/merchant/AddOnsStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import { trackPublicEvent } from '@/lib/analytics';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { ASSEMBLED_START_LINE, CONNECT_CONNECTIVE_LINE, PACKAGE_ADDONS } from '@/lib/package-ladder';
import AddonsStrip from '@/components/AddonsStrip';

function tierPrice(key: string): string {
  const price = TIER_PRICING[key];
  return price === 0 ? 'Free' : `$${price}/mo`;
}

// The published package ladder (merchant-communication pivot, D1 — the
// Entry Presence triad was retired; presence/commitment/ecommerce demoted).
// Names and prices come from the tier ladder; the mode framing mirrors
// GATEWAY_PACKAGE_RUNGS in DirectoryPresenceUpgradeOptionsService so a
// claimed tenant sees the same packages here as on the claim screen —
// plus the canonical Get Found (free) and Get Established (one-time)
// cards from PUBLIC_PACKAGES so this list matches /features.
const GATEWAY_PACKAGE_RUNGS = [
  {
    key: 'directory_presence',
    surface: 'Visible Shelf directory',
    image: '/assets/place/p02-google-visibility-hero.png',
    primary: false,
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    icon: MapPin,
    title: 'Your business, listed',
    description:
      'Your free listing on the map shoppers already browse — your story, photos, hours, and contact details, claimed in minutes.',
    features: [
      'Claimed directory listing',
      '5 product slots on the map',
      'Your own web address',
      'Hours & contact info',
    ],
    priceLabel: 'Free. No cost, always.',
    ctaLabel: 'Claim your free listing',
    ctaHref: '/directory',
  },
  {
    key: 'established',
    surface: 'Designed website',
    image: '/assets/place/p01-clover-storefront-hero.png',
    primary: false,
    badgeColor: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
    icon: Sparkles,
    title: 'A designed website, done',
    description:
      'We design and set up your website once — layouts, gallery, your hours and story. No catalog, no subscription.',
    features: [
      'Editorial & immersive layouts (design service)',
      'Gallery, hours & Visible Shelf address',
      'No catalog, no checkout, no subscription',
      `$${ADDON_PRICING.established_storefront_annual}/yr Site Care keeps it current`,
    ],
    priceLabel: `$${ADDON_PRICING.established_storefront} once`,
    ctaLabel: 'Get a website',
    ctaHref: '/auth/signup?package=established',
  },
  {
    key: 'discovery',
    surface: 'Google Search, Shopping, and Maps',
    image: '/assets/place/p02-google-visibility-hero.png',
    primary: false,
    badgeColor: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800',
    icon: Search,
    title: 'Put your products on Google',
    description:
      'Connect your register or spreadsheet to Google so shoppers searching for specific items like "cassava flour", "halal ribeye", or specialty imports see your in-stock products on Google Maps.',
    features: [
      'Up to 75 products on Google Search, Shopping, and Maps',
      'Item-level "In-Stock Nearby" badges',
      'Google listing sync',
      'Directions and phone call tracking',
    ],
  },
  {
    key: 'storefront',
    surface: 'Visible Shelf storefront',
    image: '/assets/place/p01-clover-storefront-hero.png',
    primary: true,
    badgeColor: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800',
    icon: ShoppingBag,
    title: 'A designed storefront that shows your work',
    description:
      'A branded, browsable storefront on your Visible Shelf address — your aisles, your prices, gallery and hours. Checkout, a custom domain, and review management are add-ons you switch on when you need them.',
    features: [
      'Mobile storefront shoppers can install',
      'Gallery, hours & browsable inventory',
      'Up to 200 products',
      'Checkout, custom domain, and review management as add-ons',
    ],
  },
  {
    key: 'deposits',
    surface: 'Storefront + deposit checkout',
    image: '/assets/place/p03-deposit-commerce-hero-v2.png',
    primary: false,
    badgeColor: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800',
    icon: TrendingUp,
    title: 'Take deposits without the full checkout',
    description:
      'Everything in Get Seen, plus deposit checkout — shoppers reserve online with a deposit and pay the rest at your counter.',
    features: [
      'Everything in Get Seen',
      'Deposit checkout (Stripe)',
      'Reserve now, pay the rest at pickup',
      'Full payments & QR ordering on Get Sales',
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
      'Your storefront plus checkout built in. Shoppers pay a deposit and pick up at your counter, or pay in full. No delivery fleet, no marketplace commission on in-store sales.',
    features: [
      'Deposit checkout and full online payment (Stripe)',
      'Branded storefront on your Visible Shelf address',
      'Up to 2,000 products',
      'Pickup at your counter built in',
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
      'Your own domain, Google review management with AI-drafted responses, social posting, and every layout and design option.',
    features: [
      'Everything in Get Sales',
      'Your own domain included',
      'Google review management + AI-drafted responses',
      'Social posting & full design flexibility',
    ],
  },
  {
    key: 'chain_directory_presence',
    surface: 'Multi-location',
    primary: false,
    badgeColor: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
    icon: MapPin,
    title: 'Every location, listed — free',
    description:
      'The free listing for every store in your chain — each location gets its own page with hours, map, and contact, under one organization. Chains are welcome to the free packages.',
    features: [
      'Up to 5 claimed locations',
      'Directory listings (classic layout)',
      'Hours, map, contact & QR sections',
      'One organization, every store page',
    ],
    priceLabel: 'Free',
    // The suggest form carries a chain's locations in ONE submission —
    // the API groups the siblings for the chain-approval gesture.
    ctaLabel: 'Suggest your chain',
    ctaHref: '/directory/suggest?source=/place/about',
  },
  {
    key: 'chain_bronze',
    displayName: 'Get Chain Bronze',
    surface: 'Multi-location',
    primary: false,
    badgeColor: 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600',
    icon: Building2,
    title: 'Every location, same facts — hours, info, catalog',
    description:
      'Set the facts once and every store carries them — your chain stays accurate without copying work location by location.',
    features: [
      'Set hours once — every store gets them (holidays & special hours too)',
      'Products & categories sync across stores',
      'One dashboard for all your locations',
      'Each location runs its own storefront',
    ],
    priceLabel: 'Per-location pricing',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact?topic=sales',
  },
  {
    key: 'chain_silver',
    displayName: 'Get Chain Silver',
    surface: 'Multi-location',
    primary: false,
    badgeColor: 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600',
    icon: Building2,
    title: 'Your catalog, brand & team — set once, everywhere',
    description:
      'Bronze plus brand, profile, and team sync — shoppers search all your stores and checkout routes to the nearest stocked one.',
    features: [
      'Everything in Bronze',
      'Brand, profile & team sync across stores',
      'Shoppers search all your stores; checkout routes to the nearest stocked one',
      'Google Business Profile sync per location',
    ],
    priceLabel: 'Per-location pricing',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact?topic=sales',
  },
  {
    key: 'chain_gold',
    displayName: 'Get Chain Gold',
    surface: 'Multi-location',
    primary: false,
    badgeColor: 'bg-neutral-100 text-neutral-700 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-600',
    icon: Building2,
    title: 'Governance-grade control for bigger chains',
    description:
      'Silver plus governance controls, advanced propagation, and dedicated account management for the whole chain.',
    features: [
      'Everything in Silver',
      'Governance controls & advanced propagation',
      'API access & dedicated account management',
      'Priority support for your whole chain',
    ],
    priceLabel: 'Per-location pricing',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact?topic=sales',
  },
  {
    key: 'franchised',
    displayName: 'Get Franchised',
    surface: 'Franchise umbrella',
    primary: false,
    badgeColor: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
    icon: Users,
    title: 'Your brand, licensed locations — the franchise umbrella',
    description:
      'Push your brand book to every licensed location and run co-marketing with your operators under a white-label portal.',
    features: [
      'Brand book pushed to every location — lock, default or suggest per channel',
      'White-label portal under your brand',
      'Co-marketing with your operators',
      'Each location runs its own storefront & checkout',
    ],
    priceLabel: 'Per-location pricing',
    ctaLabel: 'Talk to us',
    ctaHref: '/contact?topic=sales',
  },
];

const CLAIM_CONTROL_BENEFITS = [
  {
    icon: Package,
    title: 'Confirm what you carry',
    description:
      'Confirm the product lines and staples your store is known to carry, and add one when the list misses it. This helps shoppers find the right store before you connect inventory — without implying live stock.',
  },
  {
    icon: ToggleRight,
    title: 'Confirm how your store operates',
    description:
      'Confirm payment methods, accessibility, ownership, service options, and certifications — the details shoppers use to decide whether your store fits. They appear as facts you confirmed.',
  },
  {
    icon: Clock,
    title: 'Own the hours behind the answer',
    description:
      'Set your regular hours, your timezone, and special or holiday hours — the open-or-closed answer on your page follows what you set, not what a public source guessed.',
  },
  {
    icon: FileText,
    title: 'Describe your store in your words',
    description:
      'Start with the suggested description, edit it, or write your own so your public page sounds like your business.',
  },
  {
    icon: Tag,
    title: 'Choose your store categories',
    description:
      'Choose your primary category, then confirm, correct, or remove the secondary categories already assigned to your listing. The right shelves make your store easier to browse.',
  },
  {
    icon: MapPin,
    title: 'Pick your web address',
    description:
      'Choose a suggested pattern like your-store or your-store-city — or type any name you like. It becomes the public link shoppers share.',
  },
  {
    icon: Hash,
    title: 'Own the searches you appear in',
    description:
      'Your page is filed under search terms shoppers can click — your category, city, and specialties. Confirm them, remove the ones that don\'t fit, and add your own.',
  },
];

const DIRECTORY_STATUS_STATES: Array<{
  status: 'open' | 'opening-soon' | 'closing-soon' | 'closed' | 'unlisted';
  label: string;
  moment: string;
}> = [
  { status: 'open', label: 'Open now • Closes at 9:00 PM EST', moment: 'Can I go now?' },
  { status: 'opening-soon', label: 'Opening soon • Opens at 9:00 AM EST', moment: 'Should I wait, or come back shortly?' },
  { status: 'closing-soon', label: 'Closing soon • Closes at 9:00 PM EST', moment: 'Can I still make it?' },
  { status: 'closed', label: 'Closed • Opens tomorrow at 9:00 AM EST', moment: 'When can I come?' },
  { status: 'unlisted', label: 'Hours not listed yet', moment: 'Is it open? Nobody has said yet.' },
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
              Take ownership of your free listing in a few minutes and confirm the products or staples
              you carry — no inventory connection required. Your page already carries your story, photos,
              hours, and a WhatsApp button — some stores stop there, and it works as their website. When
              you are ready, approve the Clover or Square connection, send your NRS pricebook,
              or add your items by hand. Shoppers can find you now, and your products can appear on Google
              where eligible. <strong>No delivery fleet to manage and no marketplace commission.</strong>
            </p>

            <div className="vs-place-about-actions">
              <DirectoryBusinessSearch variant="hero" label="Find your store" />
              <Link
                href="/directory/add-business"
                onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: 'add_storefront_hero', destination: '/directory/add-business' })}
                className="vs-place-about-secondary-action"
              >
                Add a missing store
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
                <span>Every listing can show an open-or-closed answer — powered by the hours public sources publish</span>
              </li>
              <li>
                <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                <span>Start with five free product slots — they go on the map, and you pick your own web address</span>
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
                <span>Built for independent physical retailers</span>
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
              Only step one is required. Your page — story, photos, hours, contact buttons — is already
              a working website; inventory and everything after it are optional.
            </p>
          </div>

          <ol className="vs-place-about-steps">
            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">1</span><h3>Claim your page</h3></div>
              <p>
                Two minutes, no credit card. Take control of your hours, phone, photos, categories,
                description, and web address — plus what you carry and how your store operates — before
                you ever connect inventory.
              </p>
            </li>

            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">2</span><h3>Connect your inventory</h3></div>
              <p>
                Clover and Square sync straight from the register, NRS pricebooks upload in a click, and
                if you have neither, the item wizard walks you through name, price, variants, photos — or
                you can import a CSV you build yourself. Use whichever you have; it stocks your first 5
                products, free.
              </p>
            </li>

            <li>
              <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">3</span><h3>See it live</h3></div>
              <p>
                On your page in minutes. On our product map instantly — shoppers already browse it.
                On Google in days to weeks — Google sets that clock, not us.
              </p>
            </li>
          </ol>

          <p className="vs-place-about-system-narrative">
            <strong>Local discovery starts before you sign up.</strong>{' '}
            Visible Shelf gathers public business information into a free listing — including the hours
            public sources publish, so your page can already answer open or closed. You can take ownership,
            correct the record, and control the details shoppers rely on — categories, product lines or
            staples, store features, and the public description. When ready, connect inventory whichever
            way fits: Clover, Square, an NRS pricebook, the item wizard, or a CSV you build yourself.
            Those products can appear first on your page and instantly on the product map, then on
            Google, and on your storefront. A shopper can call, visit, ask, reserve, buy, or pick up —
            and you can review what followed.
          </p>
        </div>
      </section>

      <section className="vs-place-about-section vs-place-about-control" aria-labelledby="place-about-control-title">
        <div className="vs-place-about-container">
          <div className="vs-place-about-section-head">
            <h2 id="place-about-control-title">
              Take control before you connect inventory
            </h2>
            <p className="vs-place-about-section-fact">Included free</p>
            <p>
              Verifying ownership is not just a badge. It puts the details shoppers need in your hands —
              what you carry, how your store operates, how you describe it, and which category shelves it
              belongs on.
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
            <p className="vs-place-about-section-fact">Why it happens</p>
            <p>
              Search engines treat physical stores like static pins on a map. When customers search for specific items,
              they find big online stores or national chains, even when you have the exact item on your shelf 2 blocks away.
            </p>
          </div>

          <div className="vs-place-about-problem-table">
            <article>
              <h3>1. The generic map pin</h3>
              <p>
                Google, Yelp, and Apple Maps only know your store as a generic category label like &quot;Grocery&quot; or &quot;Convenience Store&quot;. They cannot see your unique inventory, imported goods, or fresh items.
              </p>
              <p className="vs-place-about-result">
                Result: shoppers can&apos;t search what you stock
              </p>
            </article>

            <article>
              <h3>2. The shopper goes elsewhere</h3>
              <p>
                When a local resident searches for a specialty ingredient, spice, or provision, search engines send them to Amazon or DoorDash at a 30% markup because Google can&apos;t see what you stock.
              </p>
              <p className="vs-place-about-result">
                Result: lost foot traffic and basket sales
              </p>
            </article>

            <article>
              <h3>3. The Visible Shelf</h3>
              <p>
                Take ownership of your listing and connect your products. Your shelves become searchable on Google Maps and across the web, so nearby shoppers can see what you stock and come in to buy.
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
              Google shows your store as one pin under one category. Visible Shelf lets your store appear on
              <strong>every category shelf it belongs on</strong> — and each shelf page links back to your
              business. A specialty grocer can appear under African Grocery, International Foods, and Halal
              at the same time, with no extra work.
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
                pricebook uploads in a click, or you add items in your VisibleShelf account. If you add items yourself,
                the item wizard walks you through name, price, variants, photos and categories; you can
                also build your own spreadsheet and import it when it&apos;s ready. Your first 5 products
                land on your page like the sample shelf. Pick the items customers constantly call to ask
                about, or the specialty items chain supermarkets never stock.
              </p>
              <p className="text-neutral-600 dark:text-neutral-400 leading-relaxed text-base mb-8">
                Shoppers searching those items nearby see your real prices and an{' '}
                <strong>&quot;In-Stock at Store&quot;</strong> badge, pointing them straight to your register.
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Start before inventory:</strong> verify your page first, confirm the product lines you carry, then connect on whichever you have — Clover, Square, NRS pricebook or manual entry (item wizard, or your own CSV) — and your first 5 slots are free.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Sample shelf above:</strong> those five items are illustrative — your products replace them the moment you connect.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Straight to your register:</strong> shoppers see the item is nearby and come in to buy it.
                  </span>
                </div>
                <div className="flex items-start gap-3">
                  <Check className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span className="text-sm text-neutral-700 dark:text-neutral-300">
                    <strong>Expand anytime:</strong> ready to bring whole aisles online? Get Seen includes up to 200 product slots on your storefront; Get Nearby can put up to 75 products on Google.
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
            Your free listing is the starting point — connect once, then choose where your products
            show up. {ASSEMBLED_START_LINE} Every option works with the
            register you already run — Clover and Square sync your real inventory, NRS pricebooks upload
            in a click, and if you have neither, add items yourself with the item wizard or a CSV you
            curate.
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
            const name = 'displayName' in mode && mode.displayName ? mode.displayName : TIER_DISPLAY_NAMES[mode.key];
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
                  {'image' in mode && mode.image ? (
                    <img
                      src={mode.image}
                      alt={`${mode.title} preview`}
                      className="w-full h-36 object-cover mb-4 border border-neutral-100 dark:border-neutral-800"
                    />
                  ) : null}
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
                    {'priceLabel' in mode && mode.priceLabel ? mode.priceLabel : tierPrice(mode.key)}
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
                  href={'ctaHref' in mode && mode.ctaHref ? mode.ctaHref : `/auth/signup?tier=${mode.key}`}
                  onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: `choose_${mode.key}`, destination: 'ctaHref' in mode && mode.ctaHref ? mode.ctaHref : '/auth/signup' })}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 vs-place-about-choice-button whitespace-nowrap font-semibold text-sm transition-colors"
                >
                  {'ctaLabel' in mode && mode.ctaLabel ? mode.ctaLabel : `Choose ${name}`} <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            );
          })}
        </div>

        <p className="text-center text-xs text-neutral-500 dark:text-neutral-400 mt-8 max-w-2xl mx-auto">
          Get Nearby can put up to 75 products on Google. Get Seen and above include 200+ product
          slots on your Visible Shelf address. Coupons, sales funnels, social commerce, wholesale
          matching, and chatbot are add-ons on every package.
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
              Listings begin with public business information and improve as owners verify and correct them.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 border-2 border-neutral-900 bg-neutral-50">
            <div className="border-b md:border-b-0 md:border-r border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Public information first</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                We list local businesses from public information — address, categories, and the hours that
                power the animated open-or-closed answer on every listing that has them on file.
                No signup, no data entry, no action required.
              </p>
              <div className="mt-4 flex items-center gap-2">
                <HoursStatusBadge status={{ status: 'open', label: 'Open now • Closes at 9:00 PM EST' }} size="sm" />
                <span className="text-xs text-neutral-500 dark:text-neutral-400">Illustrative — the live answer follows the hours on file.</span>
              </div>
            </div>
            <div className="p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Owner corrections and updates</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Owners can correct details, confirm categories, and add the story, photos, products, and store information shoppers need — correct the hours and the open-or-closed answer follows.
              </p>
            </div>
            <div className="border-t md:border-r border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Review before publication</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                If your store is missing, request a free listing. Click the email verification link; submissions are reviewed before publication.
              </p>
            </div>
            <div className="border-t border-neutral-300 p-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">Maintained, not static</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                This is not a static list. It becomes more accurate and useful as owners update details and connect inventory.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ─── Directory status awareness — the directory is the heavy user of store status ─── */}
      <section className="vs-place-about-section vs-place-about-status bg-neutral-50 py-16" aria-labelledby="place-about-status-title">
        <div className="max-w-5xl mx-auto px-6">
          <div className="vs-place-about-section-head">
            <h2 id="place-about-status-title">
              The directory shows the answer before anyone clicks
            </h2>
            <p className="vs-place-about-section-fact">On the card</p>
            <p>
              The directory is where neighbors already browse. One schedule you own feeds the live
              answer on supported listing cards and storefronts — open now, opening soon, closing
              soon, or closed — with special and holiday hours part of the same answer.
            </p>
          </div>

          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {DIRECTORY_STATUS_STATES.map((state) => (
              <li key={state.status} className="border-2 border-neutral-900 bg-white p-4">
                <HoursStatusBadge status={{ status: state.status, label: state.label }} size="sm" />
                <p className="mt-3 text-sm font-semibold text-neutral-900 dark:text-white">{state.moment}</p>
                <p className="mt-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-400">{state.label}</p>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-3xl text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              Illustrative states from the shared status engine. Supported surfaces show the state
              when status data is available; timing follows each surface&apos;s refresh.
            </p>
            <Link
              href="/features/hours"
              onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: 'hours_feature_link', destination: '/features/hours' })}
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-blue-700 underline-offset-4 hover:underline dark:text-blue-400"
            >
              See how hours work
            </Link>
          </div>
        </div>
      </section>

      {/* ─── The Store is the Fulfillment Center (DoorDash Contrast) ─── */}
      <section className="vs-place-about-section vs-place-about-ink-band bg-slate-900 text-white py-16 border-t border-slate-800">
        <div className="max-w-5xl mx-auto px-6">
          <div className="max-w-3xl mb-12">
            <h2 className="text-3xl font-extrabold tracking-tight mt-2 mb-4">
              Your store is already built for pickup.
            </h2>
            <span className="text-xs font-bold text-violet-300">
              Why pickup works
            </span>
            <p className="text-slate-300 text-base leading-relaxed">
              Delivery apps spend heavily on drivers, dark stores, and refrigerated vans, then charge
              retailers 25% to 30% of sales to pay for it. Your store already has what pickup needs:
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
                <h3>Pickup brings the customer in</h3>
                <p>
                  When customers see your item online, they come to your store, pick it up at your counter,
                  and take it home themselves — no driver delays or damaged goods.
                </p>
              </div>
            </div>

            <div className="vs-place-about-advantage-row">
              <Package className="w-6 h-6" aria-hidden="true" />
              <div>
                <h3>Bigger baskets at the counter</h3>
                <p>
                  When a customer comes in for the item they found online, they browse your aisles and
                  often add more to their basket.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Real-merchant proof — silent until a published merchant_proof_list
          row exists; composites fill in meanwhile (same §14.1 tail order as
          the /features pages: proof before the trial-terms block) */}
      <MerchantProofSection />

      {/* ─── How to Claim in 60 Seconds ─── */}
      <section className="vs-place-about-section vs-place-about-claim max-w-5xl mx-auto px-6 py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="text-3xl font-bold tracking-tight mb-3">
            How to claim your listing
          </h2>
          <p className="text-neutral-600 dark:text-neutral-400 text-base">
            No credit card. It is free, and it gives you control of what shoppers see.
          </p>
        </div>

        <ol className="vs-place-about-claim-steps">
          <li>
            <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">1</span><h3>Find your store</h3></div>
            <p>
              Search by business name or address in the public directory to locate your existing Visible Shelf page.
            </p>
          </li>

          <li>
            <div className="vs-place-about-step-heading"><span className="vs-place-about-step-number" aria-hidden="true">2</span><h3>Confirm ownership</h3></div>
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
            Just verified your listing?{' '}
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
            Find your store&apos;s Visible Shelf page now. Make it yours in a few minutes and start reaching
            the local customers already searching for the products on your shelves.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <DirectoryBusinessSearch variant="hero" label="Find your store" />
            <Link
              href="/directory/add-business"
              onClick={() => trackPublicEvent('cta_click', { page: '/place/about', label: 'add_store_footer', destination: '/directory/add-business' })}
              className="vs-place-about-inverse-action"
            >
              Add my store
            </Link>
          </div>
        </div>
      </section>

      <PoweredByFooter />
    </div>
  );
}
