import type { Metadata } from 'next';
import DirectoryProductsClient from './DirectoryProductsClient';
import {
  buildDirectoryProductsSeo,
  buildProductsItemListJsonLd,
  type DirectoryProductItem,
  type DirectoryProductsFilterParams,
} from './seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<DirectoryProductsFilterParams>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const { title, description, canonicalUrl } = buildDirectoryProductsSeo(sp);

  return {
    title,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title,
      description,
      type: 'website',
      url: canonicalUrl,
    },
  };
}

async function fetchInitialProducts(sp: DirectoryProductsFilterParams): Promise<{
  products: DirectoryProductItem[];
  pagination: { page: number; limit: number; totalItems: number; totalPages: number };
}> {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  if (!base) {
    return { products: [], pagination: { page: 1, limit: 24, totalItems: 0, totalPages: 1 } };
  }

  const qs = new URLSearchParams();
  if (sp.q) qs.set('q', sp.q);
  if (sp.category) qs.set('category', sp.category);
  if (sp.city) qs.set('city', sp.city);
  if (sp.state) qs.set('state', sp.state);
  if (sp.inStock) qs.set('inStock', sp.inStock);
  if (sp.sort) qs.set('sort', sp.sort);
  if (sp.page) qs.set('page', sp.page);
  qs.set('limit', '24');

  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/directory/products?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      return { products: [], pagination: { page: 1, limit: 24, totalItems: 0, totalPages: 1 } };
    }
    const json = await res.json();
    return {
      products: json?.data?.products || [],
      pagination: json?.data?.pagination || { page: 1, limit: 24, totalItems: 0, totalPages: 1 },
    };
  } catch {
    return { products: [], pagination: { page: 1, limit: 24, totalItems: 0, totalPages: 1 } };
  }
}

export default async function DirectoryProductsPage({
  searchParams,
}: {
  searchParams: Promise<DirectoryProductsFilterParams>;
}) {
  const sp = await searchParams;
  const initialData = await fetchInitialProducts(sp);
  const jsonLd = buildProductsItemListJsonLd(initialData.products);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <DirectoryProductsClient
        initialProducts={initialData.products}
        initialPagination={initialData.pagination}
      />
    </>
  );
}
