'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Package, Store, Star, CreditCard, Building2, ChevronRight, X, MousePointerClick, Globe, Zap, Repeat, Gift, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { ADDON_PRICING, PACKAGE_SLOT_COUNTS } from '@/lib/tiers/public-pricing';
import { SurfacePolicyFootnote } from '@/components/policy/SurfacePolicyFootnote';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';

/**
 * ServiceLayerStrip — "what each layer does for you" cards
 * (merchant-comm pivot, Phase 1).
 *
 * Deliberately calm: this sits directly below the auto-advancing visibility
 * steps, so the cards stay still while scrolling. Nothing reacts to hover —
 * a merchant taps/clicks a card to expand it in place.
 */

interface ServiceLayerStripProps {
  className?: string;
  /** Show illustrative status chips on the Presence, Website, and Storefront layers. */
  showStatusExamples?: boolean;
}

// Copy follows MERCHANT_VOICE_GUIDE.md: "register" not "POS", "your inventory"
// / "your products", concrete register names (Clover, Square, NRS), outcome
// first. Internal words — dashboard, bridge the gap, scale your operation —
// stay out of merchant-facing detail copy.
//
// Hue: `accent` is the ONLY color knob per card. Values stay inside the
// page's own palette (theme --primary blue family in globals.css, plus its
// semantic companions) so the row reads as one system with a distinct tint
// per layer — matching the blue/green/amber pillars in PlatformSummaryBand —
// instead of off-palette teal. To retune a card, change its three classes;
// Tailwind scans this file, so full class names must stay literal.
// `pricing` marks the package's billing shape on the attribution line —
// one-time (Zap) vs monthly subscription (Repeat). Free (Gift) and
// sales-assisted (MessagesSquare) get their own glyphs so every card's
// price model is scannable at a glance.
const PRICING_ICONS = {
  free: { icon: Gift, label: 'Free' },
  once: { icon: Zap, label: 'One-time purchase' },
  subscription: { icon: Repeat, label: 'Monthly subscription' },
  assisted: { icon: MessagesSquare, label: 'Talk to us' },
} as const;

const LAYERS = [
  {
    icon: MapPin,
    layer: 'Your listing',
    does: 'A real listing shoppers can find and verify',
    at: 'Get Found',
    pricing: 'free',
    href: '/features/visibility',
    statusExample: { status: 'open' as const, label: 'Open now • Closes at 9:00 PM EST' },
    detail: `You claim your listing free and verify your hours, address, and phone. Shoppers find the right details first time: you pick your own web address, and the ${PACKAGE_SLOT_COUNTS.found} free product slots put your items on the map they browse.`,
    accent: {
      chipIdle: 'bg-blue-50 text-blue-700',
      chipActive: 'bg-blue-600 text-white',
      text: 'text-blue-700',
      border: 'border-blue-600',
      shadow: 'shadow-[6px_6px_0_0_#2563eb]',
    },
  },
  {
    icon: Globe,
    layer: 'Website',
    does: 'A designed website, set up once',
    at: 'Get Established',
    pricing: 'once',
    href: '/features/website',
    statusExample: { status: 'opening-soon' as const, label: 'Opening soon • Opens at 9:00 AM EST' },
    detail: `We design and set up your website once — your hours, photos, and story. No catalog, no subscription — optional $${ADDON_PRICING.established_storefront_annual}/yr Site Care keeps it current.`,
    accent: {
      chipIdle: 'bg-violet-50 text-violet-700',
      chipActive: 'bg-violet-600 text-white',
      text: 'text-violet-700',
      border: 'border-violet-600',
      shadow: 'shadow-[6px_6px_0_0_#7c3aed]',
    },
  },
  {
    icon: Package,
    layer: 'Your products',
    does: 'Your products synced to Google Search & Shopping*',
    at: 'Get Nearby',
    pricing: 'subscription',
    href: '/features/catalog',
    statusExample: { status: 'closed' as const, label: 'Closed • Opens tomorrow at 9:00 AM EST' },
    detail: 'Connect your register (Clover, Square, NRS) or a spreadsheet — your inventory stays in sync automatically.',
    accent: {
      chipIdle: 'bg-indigo-50 text-indigo-700',
      chipActive: 'bg-indigo-600 text-white',
      text: 'text-indigo-700',
      border: 'border-indigo-600',
      shadow: 'shadow-[6px_6px_0_0_#4f46e5]',
    },
  },
  {
    icon: Store,
    layer: 'Storefront',
    does: 'A designed storefront — layouts, gallery, hours',
    at: 'Get Seen',
    pricing: 'subscription',
    href: '/features/storefront',
    statusExample: { status: 'closing-soon' as const, label: 'Closing soon • Closes at 9:00 PM EST' },
    detail: 'Your storefront at your Visible Shelf address (you.visibleshelf.com) — your hours, photos, and products in one place.',
    accent: {
      chipIdle: 'bg-sky-50 text-sky-700',
      chipActive: 'bg-sky-600 text-white',
      text: 'text-sky-700',
      border: 'border-sky-600',
      shadow: 'shadow-[6px_6px_0_0_#0284c7]',
    },
  },
  {
    icon: Star,
    layer: 'Google reviews',
    does: 'Google review management with AI-drafted responses',
    at: 'Get Seen (add-on) · Get Scale',
    pricing: 'subscription',
    href: '/features/reputation',
    statusExample: { status: 'unlisted' as const, label: 'Hours not listed yet' },
    detail: 'We monitor your Google reviews and draft responses for you, so you reply in seconds rather than after close.',
    accent: {
      chipIdle: 'bg-amber-50 text-amber-700',
      chipActive: 'bg-amber-500 text-white',
      text: 'text-amber-700',
      border: 'border-amber-500',
      shadow: 'shadow-[6px_6px_0_0_#f59e0b]',
    },
  },
  {
    icon: CreditCard,
    layer: 'Selling',
    does: 'Deposits, full payments, QR ordering, counter pickup',
    at: 'Get Deposits · Get Sales',
    pricing: 'subscription',
    href: '/features/commerce',
    statusExample: null,
    detail: 'Take deposits or full payments online, and let shoppers order with a QR code before picking up at your counter.',
    accent: {
      chipIdle: 'bg-green-50 text-green-700',
      chipActive: 'bg-green-600 text-white',
      text: 'text-green-700',
      border: 'border-green-600',
      shadow: 'shadow-[6px_6px_0_0_#16a34a]',
    },
  },
  {
    icon: Building2,
    layer: 'Multiple locations',
    does: 'Multiple locations, one operation',
    at: 'Get Chain — talk to us',
    pricing: 'assisted',
    href: '/features/multi-location',
    statusExample: null,
    detail: 'Multiple locations, one operation — your inventory and listings for every store in one place.',
    accent: {
      chipIdle: 'bg-primary-50 text-primary-700',
      chipActive: 'bg-primary-700 text-white',
      text: 'text-primary-700',
      border: 'border-primary-700',
      shadow: 'shadow-[6px_6px_0_0_#1967d2]',
    },
  },
] as const;

export default function ServiceLayerStrip({ className = '', showStatusExamples = false }: ServiceLayerStripProps) {
  const [expandedLayer, setExpandedLayer] = useState<string | null>(null);

  const handleCardClick = (layer: string) => {
    setExpandedLayer(expandedLayer === layer ? null : layer);
  };

  return (
    <section
      className={`flex flex-col ${className}`}
      aria-labelledby="capability-layers-title"
    >
      {/* Visible heading + context (guide §6: outcome first, what happens
          next). The hint matches the interaction: click/tap only — hover
          does nothing, on purpose (see file header). */}
      <div className="mb-10">
        <h2
          id="capability-layers-title"
          className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 leading-tight mb-3"
        >
          What you get, piece by piece
        </h2>
        <p className="max-w-2xl text-base sm:text-lg leading-relaxed text-slate-600 mb-4">
          Each piece is part of a package.
        </p>
        {/* Engagement prompt, styled as a cue — not body copy. Bold,
            accent-colored, with a click affordance so the cards read as
            tappable at a glance. Hue = page primary (see LAYERS note). */}
        <p className="flex items-center gap-2 text-sm sm:text-base font-bold text-primary-700">
          <MousePointerClick className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="underline decoration-primary-300 decoration-2 underline-offset-4">
            Click any card to see what it does for your shop
          </span>
        </p>
      </div>
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 relative">
        {LAYERS.map(({ icon: Icon, layer, does, at, pricing, detail, href, accent, statusExample }) => {
          const isExpanded = expandedLayer === layer;

          return (
            <div
              key={layer}
              role="button"
              tabIndex={0}
              aria-expanded={isExpanded}
              aria-label={`${layer}: ${does}. ${isExpanded ? 'Show less' : 'Show more'}`}
              onClick={() => handleCardClick(layer)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleCardClick(layer);
                }
              }}
              // Boxy on purpose: square corners + 2px black border + hard
              // offset shadow, matching the steps rail and pillar cards.
              // Expanded state swaps the neutral shadow for the card's hue.
              className={`relative flex flex-col rounded-none border-2 cursor-pointer transition-shadow duration-200 h-full bg-white ${
                isExpanded
                  ? `${accent.border} ${accent.shadow} z-20`
                  : 'border-neutral-900 shadow-[4px_4px_0_0_#e5e5e5]'
              }`}
            >
              <div className="p-4 flex flex-col h-full">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-none transition-colors duration-200 ${
                    isExpanded ? accent.chipActive : accent.chipIdle
                  }`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{layer}</h3>
                </div>

                <p className="text-xs leading-snug text-slate-600 font-medium">{does}</p>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="mt-4 pt-4 border-t border-neutral-200 overflow-hidden"
                    >
                      <p className="text-xs leading-relaxed text-slate-500 mb-4 italic">
                        {detail}
                      </p>
                      <Link
                        href={href}
                        onClick={(e) => e.stopPropagation()}
                        className={`inline-flex items-center gap-1 text-xs font-bold ${accent.text} group`}
                      >
                        Explore details
                        <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mt-auto pt-3 flex items-center justify-between">
                  <p className={`flex items-start gap-1 text-[11px] font-semibold ${accent.text}`}>
                    {(() => {
                      const PricingIcon = PRICING_ICONS[pricing].icon;
                      return (
                        <PricingIcon
                          className="mt-0.5 h-3 w-3 shrink-0"
                          aria-label={PRICING_ICONS[pricing].label}
                          role="img"
                        />
                      );
                    })()}
                    <span className="flex flex-col gap-0.5">
                      {at.split(' · ').map((part) => (
                        <span key={part}>{part}</span>
                      ))}
                    </span>
                    {showStatusExamples && statusExample && (
                      <HoursStatusBadge status={statusExample} showLabel={false} size="xs" />
                    )}
                  </p>
                  <div className="flex items-center gap-1">
                    {isExpanded ? (
                      <X className="h-3 w-3 text-slate-400" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3 w-3 text-slate-300" aria-hidden="true" />
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {showStatusExamples && (
        <p className="mt-4 text-xs text-slate-500">Status chips are illustrative examples.</p>
      )}
      {/* §3.3 — the Catalog card's Google-sync claim carries the shared
          footnote for every visitor. */}
      <SurfacePolicyFootnote className="mt-6 text-slate-400" />
    </section>
  );
}
