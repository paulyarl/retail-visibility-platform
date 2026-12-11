'use client';

/**
 * ServiceLayerStrip — "what each layer does for you" badge row
 * (merchant-comm pivot, Phase 1). Maps the platform's capability layers to
 * the package where each becomes part of the deal — merchants read it as
 * "capabilities unlock at" rather than a tier taxonomy.
 */
import { MapPin, Package, Store, Star, CreditCard, Building2 } from 'lucide-react';

interface ServiceLayerStripProps {
  className?: string;
}

const LAYERS = [
  {
    icon: MapPin,
    layer: 'Presence',
    does: 'A real listing shoppers can find and verify',
    at: 'Get Found',
  },
  {
    icon: Package,
    layer: 'Catalog',
    does: 'Your products synced to Google Search & Shopping',
    at: 'Get Nearby',
  },
  {
    icon: Store,
    layer: 'Storefront',
    does: 'A designed storefront — layouts, gallery, hours',
    at: 'Get Seen',
  },
  {
    icon: Star,
    layer: 'Reputation',
    does: 'Google review management with AI-drafted responses',
    at: 'Get Seen (add-on) · Get Scale',
  },
  {
    icon: CreditCard,
    layer: 'Commerce',
    does: 'Deposits, full payments, QR ordering, counter pickup',
    at: 'Get Sales',
  },
  {
    icon: Building2,
    layer: 'Multi-Location',
    does: 'Multiple locations, one operation',
    at: 'Get Scale — talk to us',
  },
] as const;

export default function ServiceLayerStrip({ className = '' }: ServiceLayerStripProps) {
  return (
    <section className={className} aria-label="What each layer does">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {LAYERS.map(({ icon: Icon, layer, does, at }) => (
          <div
            key={layer}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-all duration-200 hover:border-teal-400 hover:shadow-md"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">{layer}</h3>
            </div>
            <p className="mt-2 text-xs leading-snug text-slate-600">{does}</p>
            <p className="mt-2 text-xs font-semibold text-teal-700">{at}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
