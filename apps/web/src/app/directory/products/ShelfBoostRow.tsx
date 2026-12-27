'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Package, Store } from 'lucide-react';
import type { DirectoryProductItem } from './seo';
import { directorySingletonService } from '@/services/DirectorySingletonService';

function formatPrice(cents: number, currency = 'USD'): string {
  const amount = (cents || 0) / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.trim() || 'USD',
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

interface ShelfBoostRowProps {
  category?: string;
  city?: string;
  state?: string;
}

/**
 * "Promoted on the shelves" rail — active Shelf Boost placements for the
 * current browse scope, rendered above the organic grid. Renders nothing when
 * the lane is empty so the page degrades to its organic feed unchanged.
 */
export default function ShelfBoostRow({ category, city, state }: ShelfBoostRowProps) {
  const [products, setProducts] = useState<DirectoryProductItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    directorySingletonService
      .getBoostedProducts({ category, city, state, limit: 6, surfaceKey: 'directory_products' })
      .then((items: DirectoryProductItem[]) => {
        if (cancelled) return;
        setProducts(items.map((p) => ({ ...p, boosted: true })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [category, city, state]);

  if (products.length === 0) return null;

  return (
    <section className="mb-8" aria-label="Promoted products">
      <div className="flex items-center gap-2 mb-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-neutral-500">
          Promoted on the shelves
        </h2>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {products.map((product) => {
          const effectiveCents =
            product.salePriceCents != null && product.salePriceCents > 0
              ? product.salePriceCents
              : product.priceCents;
          const storeHref = product.storeSlug
            ? `/directory/${product.storeSlug}`
            : `/tenant/${product.tenantId}`;
          return (
            <div
              key={product.id}
              className="bg-white rounded-xl border border-violet-200 overflow-hidden hover:shadow-md transition-shadow"
            >
              <Link
                href={`/products/${product.id}?ref=boost`}
                className="block aspect-[4/3] bg-neutral-100 relative overflow-hidden"
              >
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-neutral-400">
                    <Package className="w-7 h-7" />
                  </div>
                )}
                {product.inStock && (
                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-600 text-white">
                    In stock
                  </span>
                )}
                <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/90 text-white">
                  Promoted
                </span>
              </Link>
              <div className="p-3">
                <Link
                  href={`/products/${product.id}?ref=boost`}
                  className="text-sm font-semibold text-neutral-900 hover:text-violet-600 line-clamp-2 block"
                >
                  {product.name}
                </Link>
                <p className="text-sm font-bold text-neutral-900 mt-1">
                  {formatPrice(effectiveCents, product.currency)}
                </p>
                <Link
                  href={storeHref}
                  className="text-xs text-neutral-500 mt-1.5 flex items-center gap-1 hover:text-violet-600"
                >
                  <Store className="w-3 h-3 flex-shrink-0" />
                  <span className="truncate">{product.businessName}</span>
                </Link>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
