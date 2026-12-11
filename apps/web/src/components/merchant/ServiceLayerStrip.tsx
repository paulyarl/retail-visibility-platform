'use client';

import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Package, Store, Star, CreditCard, Building2, ChevronRight, X } from 'lucide-react';
import Link from 'next/link';

/**
 * ServiceLayerStrip — "what each layer does for you" spotlight cards
 * (merchant-comm pivot, Phase 1). Updated with spotlight hover and
 * click-to-expand details.
 */

interface ServiceLayerStripProps {
  className?: string;
}

// Copy follows MERCHANT_VOICE_GUIDE.md: "register" not "POS", "your inventory"
// / "your products", concrete register names (Clover, Square, NRS), outcome
// first. Internal words — dashboard, bridge the gap, scale your operation —
// stay out of merchant-facing detail copy.
const LAYERS = [
  {
    icon: MapPin,
    layer: 'Presence',
    does: 'A real listing shoppers can find and verify',
    at: 'Get Found',
    href: '/features/visibility',
    detail: 'You claim your listing free and verify your hours, address, and phone. Shoppers find the right details first time.',
  },
  {
    icon: Package,
    layer: 'Catalog',
    does: 'Your products synced to Google Search & Shopping',
    at: 'Get Nearby',
    href: '/features/catalog',
    detail: 'Connect your register (Clover, Square, NRS) or a spreadsheet — your inventory stays in sync automatically.',
  },
  {
    icon: Store,
    layer: 'Storefront',
    does: 'A designed storefront — layouts, gallery, hours',
    at: 'Get Seen',
    href: '/features/storefront',
    detail: 'Your storefront at your Visible Shelf address (you.visibleshelf.com) — your hours, photos, and products in one place.',
  },
  {
    icon: Star,
    layer: 'Reputation',
    does: 'Google review management with AI-drafted responses',
    at: 'Get Seen (add-on) · Get Scale',
    href: '/features#pricing',
    detail: 'We monitor your Google reviews and draft responses for you, so you reply in seconds rather than after close.',
  },
  {
    icon: CreditCard,
    layer: 'Commerce',
    does: 'Deposits, full payments, QR ordering, counter pickup',
    at: 'Get Sales',
    href: '/features/commerce',
    detail: 'Take deposits or full payments online, and let shoppers order with a QR code before picking up at your counter.',
  },
  {
    icon: Building2,
    layer: 'Multi-Location',
    does: 'Multiple locations, one operation',
    at: 'Get Scale — talk to us',
    href: '/features/multi-location',
    detail: 'Multiple locations, one operation — your inventory and listings for every store in one place.',
  },
] as const;

export default function ServiceLayerStrip({ className = '' }: ServiceLayerStripProps) {
  const [hoveredLayer, setHoveredLayer] = useState<string | null>(null);
  const [expandedLayer, setExpandedLayer] = useState<string | null>(null);

  const handleCardClick = (layer: string) => {
    setExpandedLayer(expandedLayer === layer ? null : layer);
  };

  return (
    <section
      className={className}
      aria-labelledby="capability-layers-title"
    >
      {/* Visible heading + context (guide §6: outcome first, what happens
          next). Cards ask for hover/click, so the hint says so up front
          instead of letting the spotlight read as page breakage. */}
      <div className="mb-6">
        <h2
          id="capability-layers-title"
          className="text-2xl sm:text-3xl md:text-4xl font-bold text-slate-900 leading-tight mb-3"
        >
          What you get, layer by layer
        </h2>
        <p className="max-w-2xl text-base sm:text-lg leading-relaxed text-slate-600">
          Each layer is a package above. Click any card to see what it does
          for your shop — hover to compare.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 relative">
        {LAYERS.map(({ icon: Icon, layer, does, at, detail, href }) => {
          const isHovered = hoveredLayer === layer;
          const isOtherHovered = hoveredLayer !== null && hoveredLayer !== layer;
          const isExpanded = expandedLayer === layer;

          return (
            <motion.div
              key={layer}
              layout
              onMouseEnter={() => setHoveredLayer(layer)}
              onMouseLeave={() => setHoveredLayer(null)}
              onClick={() => handleCardClick(layer)}
              className={`relative flex flex-col rounded-xl border-2 cursor-pointer transition-all duration-300 h-full ${
                isExpanded
                  ? 'border-teal-500 shadow-lg ring-1 ring-teal-500/20 z-20'
                  : isHovered
                    ? 'border-teal-400 shadow-md translate-y-[-2px] z-10'
                    : 'border-slate-200 bg-white'
              } ${isOtherHovered && !isExpanded ? 'opacity-40 grayscale-[0.5] scale-[0.98]' : 'opacity-100'}`}
            >
              <div className="p-4 flex flex-col h-full">
                <div className="flex items-center gap-2 mb-3">
                  <span className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors duration-300 ${
                    isHovered || isExpanded ? 'bg-teal-500 text-white' : 'bg-teal-100 text-teal-700'
                  }`}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">{layer}</h3>
                </div>

                <p className="text-xs leading-snug text-slate-600 font-medium">{does}</p>

                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-4 pt-4 border-t border-slate-100 overflow-hidden"
                    >
                      <p className="text-xs leading-relaxed text-slate-500 mb-4 italic">
                        {detail}
                      </p>
                      <Link
                        href={href}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-900 group"
                      >
                        Explore details
                        <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mt-auto pt-3 flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-teal-600">{at}</p>
                  {!isExpanded && (
                    <ChevronRight className={`h-3 w-3 text-slate-300 transition-all duration-300 ${isHovered ? 'text-teal-400 translate-x-0.5' : ''}`} />
                  )}
                  {isExpanded && (
                    <X className="h-3 w-3 text-slate-400 hover:text-slate-600" />
                  )}
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}
