'use client';

import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import Link from 'next/link';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import { ADDON_PRICING } from '@/lib/tiers/public-pricing';
import { PACKAGE_ADDONS } from '@/lib/package-ladder';
import AddonsStrip from '@/components/AddonsStrip';
import { SurfacePolicyFootnote } from '@/components/policy/SurfacePolicyFootnote';
import { MapPin, Search, Store, Globe, Building2, Play, Palette, Network, HandCoins } from 'lucide-react';

// Prices are read off the tier ladder rather than hand-typed, so the
// showcase can't drift from TIER_PRICING when a price changes.
function tierPrice(id: string): string {
  const price = TIER_PRICING[id];
  return price === 0 ? 'Free' : `$${price}/mo`;
}

// Business journey stages aligned with the published package ladder
// (merchant-communication pivot, D1). `priority` drives layout: 0 = the
// free gateway — the dilemma strip above the picker AND a real card leading
// the picker grid, so the free package is a selectable rung, not a footnote.
// 1 = the published package row (five subscription rungs), 2 = the
// growth ladder above it — currently empty: organization/enterprise are
// unpublished "Talk to us" paths, not rendered cards. 3 = the published
// non-subscription packages (one-time Get Established, org-scope Get
// Franchised) rendered as a second row under the rungs.
// Package copy mirrors the claim-upgrade options payload
// (DirectoryPresenceUpgradeOptionsService GATEWAY_PACKAGE_RUNGS) so a
// claimed tenant sees the same packages here as on the claim screen.
const businessJourney = [
  {
    id: 'directory_presence',
    icon: <MapPin className="h-8 w-8" aria-hidden="true" />,
    title: 'A page that looks like a business',
    description: 'Hours, address, phone, a photo and your category — the minimum a shopper needs before deciding to walk in. Built from public information, so it may already be live. Claim it and pick your own web address — the 5 free product slots put your items on the map shoppers browse.',
    surface: 'Free directory listing',
    subtext: 'The free gateway — no account, no card, no developer.',
    gradient: 'from-teal-500 to-emerald-600',
    badge: 'Get Found',
    priority: 0,
    price: tierPrice('directory_presence'),
    cta: { href: '/directory/add-business', label: 'Claim your free listing' },
    upgradeTrigger: 'My listing is claimed — now I want shoppers to find my products when they search.',
    nextEvolution: 'Get Nearby',
  },
  {
    id: 'discovery',
    icon: <Search className="h-8 w-8" aria-hidden="true" />,
    surfaceKey: 'google',
    surface: 'Google Search, Shopping, and Maps',
    title: 'Put your products on Google',
    description: 'Connect your inventory once and your catalog goes to Search, Shopping and Maps,* so a searcher finds the product before they find a competitor.',
    subtext: 'Get Nearby — products to Google, no hosted storefront.',
    gradient: 'from-blue-500 to-indigo-600',
    badge: 'Get Nearby',
    priority: 1,
    price: tierPrice('discovery'),
    upgradeTrigger: 'People are finding my products — now I want them to find my whole store.',
  },
  {
    id: 'storefront',
    icon: <Store className="h-8 w-8" aria-hidden="true" />,
    surfaceKey: 'platform',
    surface: 'Visible Shelf storefront',
    title: 'A designed storefront that shows your work',
    description: 'A branded, browsable storefront on your Visible Shelf address — connect your inventory and shoppers can browse the whole catalog, gallery and hours.',
    subtext: 'Get Seen — hosted catalog storefront, no checkout.',
    gradient: 'from-indigo-500 to-purple-600',
    badge: 'Get Seen',
    priority: 1,
    isPrimary: true,
    price: tierPrice('storefront'),
    upgradeTrigger: 'Shoppers are browsing — now I want them to commit to buying.',
  },
  {
    id: 'deposits',
    icon: <HandCoins className="h-8 w-8" aria-hidden="true" />,
    surfaceKey: 'commerce',
    surface: 'Storefront + deposit checkout',
    title: 'Take deposits without the full checkout',
    description: 'Shoppers pay a deposit online to reserve an item, and settle the rest at your counter — real commitment without paying for the full checkout.',
    subtext: 'Get Deposits — deposit checkout, no full payments.',
    gradient: 'from-purple-500 to-pink-600',
    badge: 'Get Deposits',
    priority: 1,
    price: tierPrice('deposits'),
    upgradeTrigger: 'Deposits are working — now I want full payments, QR ordering, and delivery.',
  },
  {
    id: 'omnichannel',
    icon: <Globe className="h-8 w-8" aria-hidden="true" />,
    surfaceKey: 'commerce',
    surface: 'Storefront + checkout',
    title: 'Sell with deposit checkout and pickup',
    description: 'Shoppers choose: pay a deposit and pick up in store, or pay in full — deposits, full payments and QR ordering.',
    subtext: 'Get Sales — the full checkout surface: deposit, full payment, BOPIS.',
    gradient: 'from-rose-500 to-orange-600',
    badge: 'Get Sales',
    priority: 1,
    price: tierPrice('omnichannel'),
    upgradeTrigger: 'Shoppers are buying — now I want the same setup across locations.',
  },
  {
    id: 'professional',
    icon: <Building2 className="h-8 w-8" aria-hidden="true" />,
    surfaceKey: 'scale',
    surface: 'Everything included',
    title: 'Every tool, all included',
    description: 'Your own domain, Google review management with AI-drafted responses, social posting, and every layout and design option.',
    subtext: 'Get Scale — the full toolset, everything on.',
    gradient: 'from-orange-500 to-amber-600',
    badge: 'Get Scale',
    priority: 1,
    price: tierPrice('professional'),
    upgradeTrigger: 'My locations run on the same playbook — now I want to manage them as one.',
  },
  {
    // Not a tier — directory_presence + established_storefront BSaaS
    // design grant (D5). One-time purchase, no monthly package.
    id: 'established',
    icon: <Palette className="h-8 w-8" aria-hidden="true" />,
    surface: 'One-time setup',
    title: 'A designed website, set up once',
    description: 'We build a designed website for your business — no catalog sync and no monthly bill.',
    gradient: 'from-violet-500 to-fuchsia-600',
    badge: 'Get Established',
    priority: 3,
    price: `$${ADDON_PRICING.established_storefront} once`,
    cta: { href: '/auth/signup?package=established&utm_content=showcase', label: 'Get a website' },
    upgradeTrigger: 'My listing is claimed — now I want a website that looks like my shop, without a monthly bill.',
  },
  {
    // Free org rung — chain_directory_presence, the org-scope mirror of the
    // Get Found gateway (chain_mirrors in tier-contract.json; CHAIN_TIERS in
    // src/lib/chain-tiers.ts). Free listings for every store in the chain —
    // chains are welcome to the free packages.
    id: 'chain_found',
    icon: <Network className="h-8 w-8" aria-hidden="true" />,
    surface: 'Multi-location organization',
    title: 'Every location, listed — free',
    description: 'The free listing for every store in your chain — each location gets its own page with hours, map, and contact, under one organization. Up to 5 claimed locations.',
    gradient: 'from-teal-500 to-emerald-600',
    badge: 'Get Found Chain',
    priority: 3,
    price: 'Free',
    // The suggest form carries a chain's locations in ONE submission —
    // the API groups the siblings for the chain-approval gesture.
    cta: { href: '/directory/suggest?source=/features', label: 'Suggest your chain' },
    upgradeTrigger: 'My locations are listed for free — now I want them run as one business.',
  },
  {
    // Org-scope chain ladder (spec §2.4, realignment spec §3a) — the metals
    // (Bronze/Silver/Gold) bind to chain_* org tiers; caps are tier data,
    // never copy. Per-location pricing, sales-assisted.
    id: 'chain',
    icon: <Network className="h-8 w-8" aria-hidden="true" />,
    surface: 'Multi-location organization',
    title: 'Every location under one roof',
    description: 'Your whole chain — every location, one dashboard, one setup. Change once, every store inherits it. Three rungs: Bronze, Silver, Gold.',
    gradient: 'from-slate-600 to-neutral-800',
    badge: 'Get Chain',
    priority: 3,
    price: 'Per-location pricing',
    cta: { href: '/contact?topic=sales', label: 'Talk to us' },
    upgradeTrigger: 'My locations each run well — now I want them run as one business.',
  },
  {
    // Org-scope franchise package — the licensing umbrella (franchisor +
    // franchisees). White label, policy modes, co-marketing.
    id: 'franchised',
    icon: <Building2 className="h-8 w-8" aria-hidden="true" />,
    surface: 'Franchise organization',
    title: 'Your brand, licensed locations',
    description: 'The franchise umbrella — push your brand book to every location, white-label the portal, co-market with your operators.',
    gradient: 'from-indigo-600 to-violet-800',
    badge: 'Get Franchised',
    priority: 3,
    price: 'Per-location pricing',
    cta: { href: '/contact?topic=sales', label: 'Talk to us' },
    upgradeTrigger: 'I license my brand to operators — now I want them under one roof.',
  },
];

export type ShowcaseMode = 'slider' | 'hybrid' | 'tabs' | 'grid' | 'video-hero' | 'random';

interface FeaturesShowcaseProps {
  mode?: ShowcaseMode;
  className?: string;
}

export default function FeaturesShowcase({ mode = 'grid', className = '' }: FeaturesShowcaseProps) {
  const [activeMode, setActiveMode] = useState<ShowcaseMode>(mode);
  const prefersReducedMotion = useReducedMotion();

  // console.log(`activeMode:  ${activeMode}`);

  useEffect(() => {
    // Handle random mode - pick a random showcase on mount
    if (mode === 'random') {
      const modes: ShowcaseMode[] = ['slider', 'hybrid', 'tabs', 'grid'];
      const randomMode = modes[Math.floor(Math.random() * modes.length)];
      setActiveMode(randomMode);
    } else {
      setActiveMode(mode);
    }
  }, [mode]);

  // Hidden on mobile (< 768px), visible on tablet and desktop (≥ 768px)
  const showcaseContent = (() => {
    switch (activeMode) {
      case 'slider':
        return <SliderMode stages={businessJourney} prefersReducedMotion={prefersReducedMotion} className={className} />;
      case 'hybrid':
        return <HybridMode stages={businessJourney} prefersReducedMotion={prefersReducedMotion} className={className} />;
      case 'tabs':
        return <TabsMode stages={businessJourney} className={className} />;
      case 'grid':
        return <GridMode stages={businessJourney} className={className} />;
      case 'video-hero':
        return <VideoHeroMode stages={businessJourney} className={className} />;
      default:
        return <HybridMode stages={businessJourney} prefersReducedMotion={prefersReducedMotion} className={className} />;
    }
  })();

  return (
    <div className="w-full">
      {showcaseContent}
      {/* §3.3 — the discovery rung's Google-catalog claim carries the
          shared footnote for every visitor, in every layout mode. */}
      <SurfacePolicyFootnote className="mt-2 max-w-2xl mx-auto text-center text-neutral-400" />
    </div>
  );
}

// ==================== MODE 1: SLIDER ====================
function SliderMode({ stages, prefersReducedMotion, className }: any) {
  const [isPaused, setIsPaused] = useState(false);
  const gateway = stages.find((s: any) => s.priority === 0);
  const tiers = stages.filter((s: any) => s.priority !== 0);
  const duplicatedStages = [...tiers, ...tiers, ...tiers];

  return (
    <div className={`relative overflow-hidden py-8 bg-gradient-to-br from-neutral-50 via-primary-50/30 to-neutral-50 ${className}`}>
      <div className="absolute left-0 top-0 bottom-0 w-32 bg-gradient-to-r from-neutral-50 via-neutral-50/80 to-transparent z-10 pointer-events-none" />
      <div className="absolute right-0 top-0 bottom-0 w-32 bg-gradient-to-l from-neutral-50 via-neutral-50/80 to-transparent z-10 pointer-events-none" />

      <div className="text-center mb-4 sm:mb-6 px-3 sm:px-4">
        <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">
            Grow at the pace your store needs
          </h3>
          <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
            Each step builds on the last — no rebuilds and no pressure to buy more than you need.
          </p>
        </motion.div>
      </div>

      <div className="max-w-5xl mx-auto px-3 sm:px-4 md:px-6">
        <GatewayStrip stage={gateway} />
      </div>

      <div
        className="relative"
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
      >
        <motion.div
          className="flex gap-3 sm:gap-4 md:gap-6 px-2 sm:px-4"
          animate={{
            x: prefersReducedMotion || isPaused ? undefined : [0, -((tiers.length * 320) + (tiers.length * 24))],
          }}
          transition={{
            x: {
              repeat: Infinity,
              repeatType: "loop",
              duration: tiers.length * 4,
              ease: "linear",
            },
          }}
          style={{ width: 'fit-content' }}
        >
          {duplicatedStages.map((stage: any, index: number) => (
            <FeatureCard key={`${stage.id}-${index}`} feature={stage} />
          ))}
        </motion.div>
      </div>

      {isPaused && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center mt-4">
          <span className="text-xs text-neutral-500 bg-white px-3 py-1 rounded-full shadow-sm">
            Paused. Move away to continue.
          </span>
        </motion.div>
      )}

      <CTAButton />
    </div>
  );
}

// ==================== MODE 2: HYBRID (RECOMMENDED) ====================
function HybridMode({ stages, prefersReducedMotion, className }: any) {
  const gateway = stages.find((s: any) => s.priority === 0);
  const packageRungs = stages.filter((s: any) => s.priority === 1);
  const growth = stages.filter((s: any) => s.priority === 2);
  const extras = stages.filter((s: any) => s.priority === 3);
  const [isPaused, setIsPaused] = useState(false);
  const duplicatedGrowth = [...growth, ...growth];

  return (
    <div className={`py-8 bg-gradient-to-br from-neutral-50 via-primary-50/30 to-neutral-50 ${className}`}>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center mb-6 sm:mb-8">
          <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
            <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">
              Choose the surface that fits your business
            </h3>
            <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
              Start free, connect your inventory, and add only the surfaces your store needs.
            </p>
          </motion.div>
        </div>

        {/* Free gateway — the step before any tier */}
        <GatewayStrip stage={gateway} />

        {/* Published package row — the four subscription rungs */}
        <PackageRungsSection stages={packageRungs} extras={extras} free={gateway} />

        {/* Growth ladder above the packages — empty while org/enterprise
            stay unpublished ("Talk to us"). */}
        {growth.length > 0 && (
        <div className="mb-6 sm:mb-8">
          <h4 className="text-lg sm:text-xl font-bold text-neutral-900 mb-1 text-center">
            Grow into commerce and scale
          </h4>
          <p className="text-sm text-neutral-600 mb-3 sm:mb-4 text-center">
            Commerce, fulfillment, and multi-location once a surface is working
          </p>
          <div className="relative overflow-hidden">
            <div className="absolute left-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-r from-neutral-50 to-transparent z-10 pointer-events-none" />
            <div className="absolute right-0 top-0 bottom-0 w-8 sm:w-16 bg-gradient-to-l from-neutral-50 to-transparent z-10 pointer-events-none" />
            
            <div
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onTouchStart={() => setIsPaused(true)}
              onTouchEnd={() => setIsPaused(false)}
            >
              <motion.div
                className="flex gap-3 sm:gap-4"
                animate={{
                  x: prefersReducedMotion || isPaused ? undefined : [0, -((growth.length * 280) + (growth.length * 16))],
                }}
                transition={{
                  x: {
                    repeat: Infinity,
                    repeatType: "loop",
                    duration: growth.length * 3,
                    ease: "linear",
                  },
                }}
                style={{ width: 'fit-content' }}
              >
                {duplicatedGrowth.map((stage: any, index: number) => (
                  <SmallFeatureCard key={`${stage.id}-${index}`} feature={stage} />
                ))}
              </motion.div>
            </div>
          </div>
        </div>
        )}

        <CTAButton />
      </div>
    </div>
  );
}

// ==================== MODE 3: TABS ====================
function TabsMode({ stages, className }: any) {
  const [activeTab, setActiveTab] = useState(0);
  const gateway = stages.find((s: any) => s.priority === 0);
  const tiers = stages.filter((s: any) => s.priority !== 0);

  return (
    <div className={`py-8 bg-gradient-to-br from-neutral-50 via-primary-50/30 to-neutral-50 ${className}`}>
      <div className="max-w-5xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="text-center mb-6 sm:mb-8">
          <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">
            Explore Your Growth Path
          </h3>
          <p className="text-sm sm:text-base text-neutral-600">Click each package to see the business model it supports — every paid package starts with connecting your inventory</p>
        </div>

        {/* Free gateway — the step before any tier */}
        <GatewayStrip stage={gateway} />

        {/* Tab Navigation */}
        <div className="flex flex-wrap justify-center gap-2 mb-6 sm:mb-8">
          {tiers.map((stage: any, index: number) => (
            <button
              key={stage.id}
              onClick={() => setActiveTab(index)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-11 px-3 sm:px-4 py-2 rounded-lg font-medium text-xs sm:text-sm transition-colors [&_svg]:h-4 [&_svg]:w-4 ${
                activeTab === index
                  ? 'bg-primary-600 text-white shadow-lg scale-105'
                  : 'bg-white text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {stage.icon} {stage.badge}
            </button>
          ))}
        </div>

        {/* Active Tab Content */}
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <DetailedFeatureCard feature={tiers[activeTab]} />
        </motion.div>

        <CTAButton />
      </div>
    </div>
  );
}

// ==================== MODE 4: GRID ====================
function GridMode({ stages, className }: any) {
  const gateway = stages.find((s: any) => s.priority === 0);
  const packageRungs = stages.filter((s: any) => s.priority === 1);
  const growth = stages.filter((s: any) => s.priority === 2);
  const extras = stages.filter((s: any) => s.priority === 3);

  return (
    <div className={`py-8 bg-gradient-to-br from-neutral-50 via-primary-50/30 to-neutral-50 ${className}`}>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="text-center mb-6 sm:mb-8">
          <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">
            A Tier for Every Business Reality
          </h3>
          <p className="text-sm sm:text-base text-neutral-600">Align your tier with your business model — not the other way around</p>
        </div>

        <GatewayStrip stage={gateway} />

        <PackageRungsSection stages={packageRungs} extras={extras} free={gateway} />

        {growth.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
          {growth.map((stage: any, index: number) => (
            <motion.div
              key={stage.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.4, delay: index * 0.05 }}
            >
              <GridFeatureCard feature={stage} />
            </motion.div>
          ))}
        </div>
        )}

        <CTAButton />
      </div>
    </div>
  );
}

// ==================== MODE 5: VIDEO HERO ====================
function VideoHeroMode({ stages, className }: any) {
  const heroStage = stages.find((s: any) => s.priority === 1);
  const gateway = stages.find((s: any) => s.priority === 0);
  const tiers = stages.filter((s: any) => s.priority !== 0);

  return (
    <div className={`py-8 bg-gradient-to-br from-neutral-50 via-primary-50/30 to-neutral-50 ${className}`}>
      <div className="max-w-6xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="text-center mb-6 sm:mb-8">
          <h3 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">
            See the Platform in Action
          </h3>
          <p className="text-sm sm:text-base text-neutral-600">How local retailers move from discovery to conversion</p>
        </div>

        <GatewayStrip stage={gateway} />

        {/* Video Section */}
        <div className="bg-neutral-900 rounded-xl sm:rounded-2xl overflow-hidden mb-6 sm:mb-8 aspect-video">
          <div className="w-full h-full flex items-center justify-center text-white">
            <div className="text-center">
              <div className="mb-3 sm:mb-4 flex justify-center"><Play className="h-12 w-12 sm:h-16 sm:w-16" aria-hidden="true" /></div>
              <p className="text-lg sm:text-xl font-semibold">Video Demo Coming Soon</p>
              <p className="text-xs sm:text-sm text-neutral-400 mt-2">{heroStage?.title}</p>
            </div>
          </div>
        </div>

        {/* Feature Grid Below */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {tiers.slice(0, 4).map((stage: any) => (
            <div key={stage.id} className="text-center p-3 sm:p-4 bg-white rounded-lg">
              <div className="text-2xl sm:text-3xl mb-2">{stage.icon}</div>
              <p className="text-xs sm:text-sm font-semibold text-neutral-900">{stage.badge}</p>
            </div>
          ))}
        </div>

        <CTAButton />
      </div>
    </div>
  );
}

// ==================== FEATURE CARD COMPONENTS ====================

/**
 * The free gateway — the step before any paid tier. Rendered by every mode
 * so the ladder never starts at a price, and so a business that is already
 * seeded from public information can see itself on the page.
 */
function GatewayStrip({ stage }: { stage?: any }) {
  if (!stage) return null;
  const cta = stage.cta ?? { href: '/directory/add-business', label: 'Claim your free listing' };

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay: 0.1 }}
      className="mb-8"
    >
      <div className="bg-neutral-900/5 border border-dashed border-neutral-300 rounded-2xl p-5 md:p-6 relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="absolute top-0 right-0 p-3 text-neutral-200/50 text-7xl font-serif pointer-events-none select-none z-0">
          &ldquo;
        </div>
        <div className="relative z-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
              {stage.badge}
            </span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-neutral-200 text-neutral-700 border border-neutral-300">
              Baseline — the retailer's dilemma
            </span>
          </div>
          <p className="text-sm md:text-base text-neutral-600 font-medium italic leading-relaxed">
            &ldquo;My products are sitting on the physical shelves right now, but unless someone walks through my door, nobody in my neighborhood even knows what I have in stock.&rdquo;
          </p>
          <p className="text-sm text-neutral-600 leading-relaxed mt-3">
            <span className="font-semibold text-neutral-800">{stage.icon} {stage.title}.</span> {stage.description}
          </p>
        </div>
        <div className="relative z-10 shrink-0 self-start md:self-center max-w-xs">
          <span className="text-[11px] font-bold text-neutral-600 block mb-1">
            {stage.badge} — {stage.price}
          </span>
          <Link
            href={cta.href}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1 hover:bg-emerald-100 transition-colors"
          >
            {cta.label}
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

function FeatureCard({ feature }: any) {
  return (
    <motion.div
      className="relative flex-shrink-0 w-64 sm:w-72 md:w-80 h-40 sm:h-44 md:h-48 rounded-xl sm:rounded-2xl overflow-hidden shadow-lg hover:shadow-2xl transition-shadow duration-300"
      whileHover={{ scale: 1.05, zIndex: 20 }}
      transition={{ type: "spring", stiffness: 300 }}
    >
      <div className={`absolute inset-0 bg-gradient-to-br ${feature.gradient}`} />
      <div className="relative h-full p-4 sm:p-5 md:p-6 flex flex-col justify-between text-white">
        <div className="flex justify-between items-start">
          <motion.div
            className="text-3xl sm:text-4xl md:text-5xl"
            whileHover={{ scale: 1.2, rotate: 10 }}
            transition={{ type: "spring", stiffness: 400 }}
          >
            {feature.icon}
          </motion.div>
          <span className="bg-white/20 px-2 sm:px-3 py-1 rounded-full text-xs font-bold">
            {feature.badge}
          </span>
        </div>
        <div>
          <h4 className="text-base sm:text-lg md:text-xl font-bold mb-1 sm:mb-2">{feature.title}</h4>
          <p className="text-xs sm:text-sm text-white/90">{feature.description}</p>
          {feature.price && (
            <p className="text-xs text-white/90 mt-1 font-semibold">{feature.price}</p>
          )}
        </div>
        <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16" />
        <div className="absolute bottom-0 left-0 w-24 h-24 bg-white/10 rounded-full -ml-12 -mb-12" />
      </div>
    </motion.div>
  );
}

/**
 * The published package row — the four subscription rungs rendered as a
 * picker (merchant-communication pivot: the Entry Presence triad was
 * retired). Copy mirrors the claim-upgrade options payload
 * (`GATEWAY_PACKAGE_RUNGS` in DirectoryPresenceUpgradeOptionsService): surface
 * key, tagline, and which package is primary.
 */
function PackageRungsSection({ stages, extras, free }: { stages: any[]; extras?: any[]; free?: any }) {
  if (!stages.length) return null;

  return (
    <div className="mb-8">
      <div className="text-center mb-4 sm:mb-6">
        <h4 className="text-lg sm:text-xl md:text-2xl font-bold text-neutral-900 mb-2">
          Pick the package that fits
        </h4>
        <p className="text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
          <span className="font-semibold text-neutral-900">Every paid package starts with connecting your
          inventory.</span>{' '}
          Choose where your customers already look — the rest is a step up from here, not a
          replacement.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {free && <PackageRungCard feature={free} />}
        {stages.map((stage: any) => (
          <PackageRungCard key={stage.id} feature={stage} />
        ))}
      </div>
      {extras && extras.length > 0 && (
        <div className="mt-6">
          <p className="text-center text-sm font-semibold text-neutral-900 mb-3">
            Beyond the monthly packages
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 max-w-3xl mx-auto">
            {extras.map((stage: any) => (
              <PackageRungCard key={stage.id} feature={stage} />
            ))}
          </div>
        </div>
      )}
      <div className="text-center mt-6">
        <p className="text-sm font-semibold text-neutral-900 mb-2">
          Add-ons that run on what you already have
        </p>
        <AddonsStrip items={PACKAGE_ADDONS} className="max-w-4xl mx-auto" />
      </div>
    </div>
  );
}

function PackageRungCard({ feature }: any) {
  return (
    <div className={`relative rounded-2xl overflow-hidden shadow-lg bg-gradient-to-br ${feature.gradient} p-5 sm:p-6 flex flex-col`}>
      <div className="relative z-10 text-white flex flex-col h-full">
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="text-4xl sm:text-5xl">{feature.icon}</div>
          <div className="flex flex-col items-end gap-1">
            <span className="bg-white/20 px-2 sm:px-3 py-1 rounded-full text-xs font-bold">
              {feature.badge}
            </span>
            {feature.isPrimary && (
              <span className="text-[11px] font-semibold text-white/80">
                Recommended
              </span>
            )}
          </div>
        </div>
        {feature.surface && (
          <p className="text-[11px] font-semibold text-white/60 mb-1">
            {feature.surface}
          </p>
        )}
        <h4 className="text-lg sm:text-xl font-bold mb-2">{feature.title}</h4>
        <p className="text-xs sm:text-sm text-white/90 mb-3">{feature.description}</p>
        {feature.upgradeTrigger && (
          <div className="mb-4 p-3 rounded-lg bg-white/10 border border-white/20">
            <p className="text-[11px] font-semibold text-white/50 mb-1">Retailer Growth Mindset</p>
            <p className="text-xs text-white font-medium italic leading-relaxed">&ldquo;{feature.upgradeTrigger}&rdquo;</p>
          </div>
        )}
        <div className="mt-auto">
          <p className="text-sm font-semibold text-white mb-2">{feature.price}</p>
          <Link href={feature.cta?.href ?? `/auth/signup?tier=${feature.id}&utm_content=showcase`}>
            <Button size="md" variant="secondary" className="bg-white text-neutral-900 hover:bg-neutral-100 w-full">
              {feature.cta?.label ?? `Choose ${feature.badge}`}
            </Button>
          </Link>
        </div>
      </div>
      <div className="absolute top-0 right-0 w-40 h-40 bg-white/10 rounded-full -mr-20 -mt-20" />
    </div>
  );
}

function SmallFeatureCard({ feature }: any) {
  return (
    <div className={`relative flex-shrink-0 w-56 sm:w-64 md:w-72 h-36 sm:h-40 rounded-lg sm:rounded-xl overflow-hidden shadow-md bg-gradient-to-br ${feature.gradient} p-3 sm:p-4`}>
      <div className="relative z-10 text-white h-full flex flex-col justify-between">
        <div className="flex items-start justify-between">
          <div className="text-2xl sm:text-3xl">{feature.icon}</div>
          <span className="bg-white/20 px-2 py-0.5 sm:py-1 rounded-full text-xs font-bold">
            {feature.badge}
          </span>
        </div>
        <div>
          <h5 className="text-base sm:text-lg font-bold mb-1">{feature.title}</h5>
          <p className="text-xs text-white/90 line-clamp-2">{feature.description}</p>
        </div>
      </div>
    </div>
  );
}

function DetailedFeatureCard({ feature }: any) {
  return (
    <div className={`relative rounded-xl sm:rounded-2xl overflow-hidden shadow-xl bg-gradient-to-br ${feature.gradient} p-6 sm:p-8`}>
      <div className="relative z-10 text-white">
        <div className="flex items-center justify-between gap-4 sm:gap-6 mb-4 sm:mb-6">
          <div className="flex items-center gap-4 sm:gap-6">
            <div className="text-4xl sm:text-5xl md:text-6xl">{feature.icon}</div>
            <div>
              <span className="bg-white/20 px-2 sm:px-3 py-1 rounded-full text-xs font-bold mb-2 inline-block">
                {feature.badge}
              </span>
              {feature.surface && (
                <p className="text-[11px] font-semibold text-white/60 mb-1">
                  {feature.surface}
                </p>
              )}
              <h4 className="text-2xl sm:text-3xl font-bold">{feature.title}</h4>
            </div>
          </div>
          {feature.nextEvolution && (
            <span className="bg-white/10 px-2 py-1 rounded-lg text-[11px] sm:text-xs font-semibold text-white/90 border border-white/15">
              Next Evolution: {feature.nextEvolution}
            </span>
          )}
        </div>
        <p className="text-base sm:text-lg md:text-xl mb-2 sm:mb-3">{feature.description}</p>
        <p className="text-sm sm:text-base md:text-lg text-white/80 mb-2 sm:mb-3">{feature.price}</p>
        {feature.upgradeTrigger && (
          <div className="mt-4 mb-6 p-4 rounded-xl bg-white/10 border border-white/20 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-1 h-full bg-white/60" />
            <p className="text-xs font-semibold text-white/50 mb-1">Retailer Growth Mindset</p>
            <p className="text-sm md:text-base text-white font-medium italic relative z-10 leading-relaxed">
              &ldquo;{feature.upgradeTrigger}&rdquo;
            </p>
            <div className="absolute -right-4 -bottom-4 text-white/5 text-6xl font-serif pointer-events-none select-none">
              &rdquo;
            </div>
          </div>
        )}
        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
          <Link href={feature.cta?.href ?? `/auth/signup?tier=${feature.id}&utm_content=showcase`} className="w-full sm:w-auto">
            <Button size="lg" variant="secondary" className="bg-white text-neutral-900 hover:bg-neutral-100 w-full sm:w-auto">
              {feature.cta?.label ?? `Start with ${feature.badge}`}
            </Button>
          </Link>
          <Link href="/features#pricing" className="w-full sm:w-auto">
            <Button size="lg" variant="ghost" className="text-white border-white hover:bg-white/10 w-full sm:w-auto">
              Compare Packages
            </Button>
          </Link>
        </div>
      </div>
      <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32" />
      <div className="absolute bottom-0 left-0 w-48 h-48 bg-white/10 rounded-full -ml-24 -mb-24" />
    </div>
  );
}

function GridFeatureCard({ feature }: any) {
  return (
    <div className="bg-white rounded-lg sm:rounded-xl p-4 sm:p-5 md:p-6 shadow-md hover:shadow-xl transition-shadow">
      <div className="text-3xl sm:text-4xl mb-2 sm:mb-3">{feature.icon}</div>
      <span className="bg-primary-100 text-primary-700 px-2 py-1 rounded text-xs font-bold mb-2 inline-block">
        {feature.badge}
      </span>
      <h4 className="text-base sm:text-lg font-bold text-neutral-900 mb-1 sm:mb-2">{feature.title}</h4>
      <p className="text-xs sm:text-sm text-neutral-600 mb-1 sm:mb-2">{feature.description}</p>
      <p className="text-xs text-neutral-500">{feature.price}</p>
      {feature.upgradeTrigger && (
        <div className="mt-4 p-3 rounded-lg bg-gray-50 border-l-2 border-primary-500 relative overflow-hidden">
          <p className="text-[11px] font-bold text-gray-400 mb-0.5">Mindset Shift</p>
          <p className="text-xs text-gray-600 font-medium italic leading-normal select-none">
            &ldquo;{feature.upgradeTrigger}&rdquo;
          </p>
        </div>
      )}
    </div>
  );
}

function CTAButton() {
  return (
    <motion.div
      className="text-center mt-8"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.5, duration: 0.6 }}
    >
      <a href="/features">
        <Button size="lg" className="shadow-lg hover:shadow-xl transition-colors duration-300 transform hover:scale-105">
          <span>Explore All Packages</span>
          <svg aria-hidden="true" className="w-5 h-5 ml-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
          </svg>
        </Button>
      </a>
    </motion.div>
  );
}
