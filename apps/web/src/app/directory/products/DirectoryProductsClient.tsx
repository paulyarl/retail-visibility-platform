'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, MapPin, Grid3x3, Map as MapIcon, Package, Store } from 'lucide-react';
import { directorySingletonService } from '@/services/DirectorySingletonService';
import { PoweredByFooter } from '@/components/PoweredByFooter';
import ShelfBoostRow from './ShelfBoostRow';
import type { DirectoryProductItem } from './seo';

const DirectoryMapGoogle = dynamic(() => import('@/components/directory/DirectoryMapGoogle'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[560px] bg-neutral-100 rounded-xl flex items-center justify-center text-sm text-neutral-500">
      Loading product map...
    </div>
  ),
});

interface PaginationState {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

interface DirectoryProductsClientProps {
  initialProducts: DirectoryProductItem[];
  initialPagination: PaginationState;
}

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

export default function DirectoryProductsClient({
  initialProducts,
  initialPagination,
}: DirectoryProductsClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const qParam = searchParams.get('q') || '';
  const categoryParam = searchParams.get('category') || '';
  const cityParam = searchParams.get('city') || '';
  const inStockParam = searchParams.get('inStock') === 'true';
  const sortParam = (searchParams.get('sort') as 'featured' | 'price_asc' | 'price_desc' | 'newest') || 'featured';
  const pageParam = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const viewMode = searchParams.get('view') === 'map' ? 'map' : 'grid';

  const [searchInput, setSearchInput] = useState(qParam);
  const [cityInput, setCityInput] = useState(cityParam);
  const [categoryInput, setCategoryInput] = useState(categoryParam);
  const [products, setProducts] = useState<DirectoryProductItem[]>(initialProducts);
  const [pagination, setPagination] = useState<PaginationState>(initialPagination);
  const [loading, setLoading] = useState(false);
  const queryKey = `${qParam}|${categoryParam}|${cityParam}|${inStockParam}|${sortParam}|${pageParam}`;
  const initialQueryKeyRef = useRef<string | null>(initialProducts.length > 0 ? queryKey : null);

  useEffect(() => {
    setSearchInput(qParam);
    setCityInput(cityParam);
    setCategoryInput(categoryParam);
  }, [qParam, cityParam, categoryParam]);

  useEffect(() => {
    if (initialQueryKeyRef.current === queryKey) {
      initialQueryKeyRef.current = null;
      return;
    }
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const res = await directorySingletonService.getDirectoryProducts({
          q: qParam || undefined,
          category: categoryParam || undefined,
          city: cityParam || undefined,
          inStock: inStockParam || undefined,
          sort: sortParam,
          page: pageParam,
          limit: 24,
        });
        if (!cancelled) {
          setProducts(res.products);
          setPagination(res.pagination);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [queryKey, qParam, categoryParam, cityParam, inStockParam, sortParam, pageParam]);

  const updateParams = (updates: Record<string, string | null>, resetPage = true) => {
    const sp = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) sp.set(k, v);
      else sp.delete(k);
    }
    if (resetPage && !('page' in updates)) sp.delete('page');
    const qs = sp.toString();
    router.push(qs ? `/directory/products?${qs}` : '/directory/products');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({
      q: searchInput.trim() || null,
      city: cityInput.trim() || null,
      category: categoryInput.trim() || null,
    });
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 flex flex-col">
      {/* Header */}
      <header className="bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <nav
              aria-label="Directory view"
              className="vs-directory-switcher inline-flex items-center rounded-xl border border-neutral-200 bg-neutral-100 p-1"
            >
              <Link
                href="/directory"
                className="px-4 py-1.5 rounded-lg text-neutral-600 hover:text-neutral-900 text-sm font-medium transition-colors"
              >
                Stores
              </Link>
              <span
                aria-current="page"
                className="px-4 py-1.5 rounded-lg bg-white text-neutral-900 text-sm font-semibold shadow-xs"
              >
                Products on the Map
              </span>
            </nav>
            <div className="flex items-center gap-2">
              <Link
                href="/place/about"
                className="text-sm font-medium text-blue-600 hover:underline"
              >
                Put your products on the map
              </Link>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-neutral-900">
            Local Products on the Map
          </h1>
          <p className="mt-2 text-base text-neutral-600 max-w-3xl">
            Real products stocked on independent retail shelves—synced from store POS systems and
            catalogs. Search what you need, see where it is in stock, and pick up at the counter.
          </p>

          {/* Search & Filter Bar */}
          <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search products, brands, or stores (e.g. cassava flour)..."
                aria-label="Search products"
                className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="md:col-span-3 relative">
              <MapPin className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder="City (e.g. Indianapolis)"
                aria-label="Filter by city"
                className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="md:col-span-2">
              <input
                type="text"
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                placeholder="Store category"
                aria-label="Filter by category"
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="md:col-span-2 flex gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
              >
                Search
              </button>
            </div>
          </form>

          {/* Controls row */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockParam}
                  onChange={(e) => updateParams({ inStock: e.target.checked ? 'true' : null })}
                  className="rounded border-neutral-300 text-blue-600 focus:ring-blue-500"
                />
                In stock only
              </label>

              <select
                value={sortParam}
                onChange={(e) => updateParams({ sort: e.target.value })}
                aria-label="Sort products"
                className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-sm"
              >
                <option value="featured">Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Newest</option>
              </select>

              <span className="text-sm text-neutral-500">
                {pagination.totalItems.toLocaleString()} {pagination.totalItems === 1 ? 'product' : 'products'}
              </span>
            </div>

            <div className="inline-flex rounded-lg border border-neutral-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => updateParams({ view: null }, false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <Grid3x3 className="w-4 h-4" />
                Grid
              </button>
              <button
                type="button"
                onClick={() => updateParams({ view: 'map' }, false)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                  viewMode === 'map'
                    ? 'bg-neutral-900 text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <MapIcon className="w-4 h-4" />
                Map
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <ShelfBoostRow
          category={categoryParam || undefined}
          city={cityParam || undefined}
        />
        {viewMode === 'map' ? (
          <DirectoryMapGoogle
            listings={[]}
            useMapEndpoint={true}
            shelfRef="directory/products"
            filters={{
              q: qParam || undefined,
              city: cityParam || undefined,
              category: categoryParam || undefined,
            }}
          />
        ) : loading && products.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-72 rounded-xl bg-neutral-200 animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="text-center py-16 bg-white rounded-2xl border border-neutral-200">
            <Package className="w-10 h-10 text-neutral-400 mx-auto mb-3" />
            <h2 className="text-lg font-semibold text-neutral-900">No matching products found</h2>
            <p className="text-sm text-neutral-600 mt-1">
              Try clearing a filter or searching for another item or city.
            </p>
            <button
              type="button"
              onClick={() => router.push('/directory/products')}
              className="mt-4 px-4 py-2 rounded-lg bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {products.map((product) => {
                const effectiveCents =
                  product.salePriceCents != null && product.salePriceCents > 0
                    ? product.salePriceCents
                    : product.priceCents;
                const hasSale =
                  product.salePriceCents != null &&
                  product.salePriceCents > 0 &&
                  product.salePriceCents < product.priceCents;
                const storeHref = product.storeSlug
                  ? `/directory/${product.storeSlug}`
                  : `/tenant/${product.tenantId}`;

                return (
                  <div
                    key={product.id}
                    className="bg-white rounded-xl border border-neutral-200 overflow-hidden flex flex-col hover:shadow-md transition-shadow"
                  >
                    <Link href={`/products/${product.id}`} className="block aspect-[4/3] bg-neutral-100 relative overflow-hidden">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-neutral-400">
                          <Package className="w-8 h-8" />
                        </div>
                      )}
                      {product.inStock && (
                        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-600 text-white">
                          In stock
                        </span>
                      )}
                    </Link>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        {product.brand && (
                          <p className="text-xs font-medium text-neutral-500 uppercase tracking-wide">
                            {product.brand}
                          </p>
                        )}
                        <Link
                          href={`/products/${product.id}`}
                          className="font-semibold text-neutral-900 hover:text-blue-600 line-clamp-2 mt-0.5 block"
                        >
                          {product.name}
                        </Link>
                        <div className="mt-1.5 flex items-baseline gap-2">
                          <span className="text-base font-bold text-neutral-900">
                            {formatPrice(effectiveCents, product.currency)}
                          </span>
                          {hasSale && (
                            <span className="text-xs text-neutral-400 line-through">
                              {formatPrice(product.priceCents, product.currency)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-neutral-100 text-xs text-neutral-600">
                        <Link href={storeHref} className="inline-flex items-center gap-1.5 font-medium text-neutral-800 hover:text-blue-600">
                          <Store className="w-3.5 h-3.5 text-neutral-400" />
                          <span className="truncate">{product.businessName}</span>
                        </Link>
                        {(product.city || product.state) && (
                          <p className="text-neutral-500 mt-0.5">
                            {[product.city, product.state].filter(Boolean).join(', ')}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {pagination.totalPages > 1 && (
              <div className="mt-10 flex items-center justify-center gap-3">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => updateParams({ page: String(pagination.page - 1) }, false)}
                  className="px-4 py-2 rounded-lg border border-neutral-300 bg-white text-sm font-medium disabled:opacity-40 hover:bg-neutral-50"
                >
                  Previous
                </button>
                <span className="text-sm text-neutral-600">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => updateParams({ page: String(pagination.page + 1) }, false)}
                  className="px-4 py-2 rounded-lg border border-neutral-300 bg-white text-sm font-medium disabled:opacity-40 hover:bg-neutral-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </main>

      <PoweredByFooter />
    </div>
  );
}
