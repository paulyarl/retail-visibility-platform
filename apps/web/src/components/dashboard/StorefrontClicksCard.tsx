'use client';

import { useEffect, useState } from 'react';
import { MousePointerClick } from 'lucide-react';
import storefrontAnalyticsService, { type StorefrontClickLane } from '@/services/StorefrontAnalyticsService';

interface StorefrontClicksCardProps {
  tenantId: string;
}

const TARGET_LABELS: Record<string, string> = {
  product: 'Products',
  category: 'Category filters',
  featured: 'Featured collections',
  phone: 'Phone calls',
  email: 'Email',
  website: 'Website',
  whatsapp: 'WhatsApp',
  booking: 'Booking links',
  facebook: 'Facebook',
  instagram: 'Instagram',
  twitter: 'Twitter / X',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  directory_pill: 'Directory page',
  shops_pill: 'Shops page',
};

function targetLabel(target: string) {
  return TARGET_LABELS[target] || target.replace(/_/g, ' ');
}

/**
 * Storefront click lane — exits and interactions on the tenant's /tenant/:slug
 * storefront (product cards, contact links, socials, WhatsApp, categories).
 * Renders nothing until data loads and nothing at all when there's no traffic.
 */
export default function StorefrontClicksCard({ tenantId }: StorefrontClicksCardProps) {
  const [data, setData] = useState<StorefrontClickLane | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await storefrontAnalyticsService.getStorefrontClicks(tenantId, 'month');
        if (!cancelled) setData(result);
      } catch {
        // Card renders nothing on failure — dashboard must not break for a stat.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tenantId]);

  if (!loaded || !data) return null;
  const { totals, byTarget, topProducts } = data;
  if (totals.clicks === 0 && totals.views === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
      <div className="flex items-center gap-2 mb-1">
        <span className="p-1.5 rounded-lg bg-blue-50 text-blue-600">
          <MousePointerClick className="w-4 h-4" />
        </span>
        <h3 className="font-semibold text-gray-900">Storefront Traffic</h3>
        <span className="ml-auto text-[10px] uppercase tracking-wide text-gray-400">
          last {data.windowDays}d
        </span>
      </div>

      <div className="flex items-baseline gap-4 mb-3">
        <div>
          <p className="text-xl font-bold text-gray-900">{totals.views}</p>
          <p className="text-[11px] text-gray-500">views</p>
        </div>
        <div>
          <p className="text-xl font-bold text-gray-900">{totals.clicks}</p>
          <p className="text-[11px] text-gray-500">clicks</p>
        </div>
        {totals.clickThroughPct !== null && (
          <div>
            <p className="text-xl font-bold text-blue-600">{totals.clickThroughPct}%</p>
            <p className="text-[11px] text-gray-500">click-through</p>
          </div>
        )}
      </div>

      {byTarget.length > 0 && (
        <div className="space-y-1.5 mb-3">
          {byTarget.slice(0, 5).map((row) => (
            <div key={row.target} className="flex items-center justify-between text-xs">
              <span className="text-gray-600">{targetLabel(row.target)}</span>
              <span className="font-medium text-gray-900">{row.clicks}</span>
            </div>
          ))}
        </div>
      )}

      {topProducts.length > 0 && (
        <div className="pt-2 border-t border-gray-100">
          <p className="text-[11px] font-medium text-gray-500 mb-1.5">Top products</p>
          <div className="space-y-1">
            {topProducts.slice(0, 3).map((p) => (
              <div key={p.productId} className="flex items-center justify-between text-xs">
                <span className="text-gray-600 truncate mr-2">{p.name || p.productId}</span>
                <span className="font-medium text-gray-900 flex-shrink-0">{p.clicks}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
