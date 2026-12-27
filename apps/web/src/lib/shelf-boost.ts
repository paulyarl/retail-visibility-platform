import type { DirectoryProductItem } from '@/app/directory/products/seo';

/**
 * Shelf Boost (docs/SHELF_BOOST_SPEC.md) — paid product projection onto the
 * public shelf surfaces. The boost lane is fetched separately from the organic
 * product feed so paid placements never alter the organic result contract; the
 * caller merges ≤ BOOST_SLOT_CAP boosted cards ahead of organic results.
 */

export const BOOST_SLOT_CAP = 2;

interface BoostedFetchParams {
  category?: string;
  city?: string;
  state?: string;
  limit?: number;
  /** Impression rollup key — the projection surface doing the render. */
  surfaceKey: string;
}

function apiBase(): string | null {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  return base ? base.replace(/\/+$/, '') : null;
}

/** Fetch active Shelf Boost placements for a surface scope. [] on failure —
 *  the shelf always degrades to its organic feed. */
export async function fetchBoostedProducts(params: BoostedFetchParams): Promise<DirectoryProductItem[]> {
  const base = apiBase();
  if (!base) return [];

  const qs = new URLSearchParams({
    limit: String(params.limit ?? BOOST_SLOT_CAP * 3),
    surface_key: params.surfaceKey,
  });
  if (params.category) qs.set('category', params.category);
  if (params.city) qs.set('city', params.city);
  if (params.state) qs.set('state', params.state);

  try {
    const res = await fetch(`${base}/api/directory/products/boosted?${qs.toString()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    const products: DirectoryProductItem[] = json?.data?.products || [];
    return products.map((p) => ({ ...p, boosted: true }));
  } catch {
    return [];
  }
}

/** Record a shopper click on a boosted card — fires from the product detail
 *  page when it lands with ?ref=boost. Best-effort: failures are swallowed. */
export function recordBoostClick(itemId: string): void {
  const base = apiBase();
  if (!base) return;
  fetch(`${base}/api/directory/products/boosted-click`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: itemId }),
    keepalive: true,
  }).catch(() => {});
}

/** Merge the boost lane ahead of organic results — boosted capped at
 *  BOOST_SLOT_CAP, deduped by id, total capped at max. Organic always fills
 *  the remainder so paid placement can never crowd out the shelf. */
export function mergeBoostedProducts(
  organic: DirectoryProductItem[],
  boosted: DirectoryProductItem[],
  max = 8,
): DirectoryProductItem[] {
  const seen = new Set<string>();
  const merged: DirectoryProductItem[] = [];

  for (const p of boosted.slice(0, BOOST_SLOT_CAP)) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    merged.push(p);
  }
  for (const p of organic) {
    if (merged.length >= max) break;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    merged.push(p);
  }
  return merged;
}
