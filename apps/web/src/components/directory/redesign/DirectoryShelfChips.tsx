/**
 * DirectoryShelfChips — market/category navigation chips for the directory
 * explorer, parity with the place shelf heroes:
 *
 *   <CategoryCityChips />   — "top cities" for the active category
 *                             (place category hero equivalent): each chip
 *                             scopes the explorer to that market, keeping
 *                             the category filter.
 *   <MarketCategoryChips /> — "top categories" for the active market
 *                             (place city hero equivalent): each chip adds
 *                             the category filter, keeping the market.
 *
 * Chips are plain next/links into /directory query params — the explorer
 * itself is the directory-side shelf, so navigation never leaves the
 * surface. Server-safe (no client state).
 */

import Link from 'next/link';

const chipBase =
  'inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-full border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 motion-safe:transition-colors';
const chipIdle =
  'border-neutral-300 dark:border-neutral-600 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800';
const chipActive =
  'border-blue-600 bg-blue-600 text-white font-medium';

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={`${chipBase} ${active ? chipActive : chipIdle}`}>
      {children}
    </Link>
  );
}

export function CategoryCityChips({
  cities,
  category,
  activeCity,
  activeState,
}: {
  cities: { city: string; state: string; count: number }[];
  category: string;
  activeCity?: string | null;
  activeState?: string | null;
}) {
  if (cities.length === 0) return null;
  const shown = cities.slice(0, 8);
  const base = `/directory?category=${encodeURIComponent(category)}`;

  return (
    <div className="flex flex-wrap gap-2" aria-label="Filter by city">
      <Chip href={base} active={!activeCity}>
        All cities
      </Chip>
      {shown.map((loc) => {
        const href = `${base}&city=${encodeURIComponent(loc.city)}&state=${encodeURIComponent(loc.state)}`;
        const active =
          !!activeCity &&
          activeCity.toLowerCase() === loc.city.toLowerCase() &&
          (!activeState || activeState.toLowerCase() === loc.state.toLowerCase());
        return (
          <Chip key={`${loc.city}|${loc.state}`} href={href} active={active}>
            <span>
              {loc.city}, {loc.state}
            </span>
            <span className={active ? 'text-blue-100' : 'text-neutral-400'}>{loc.count}</span>
          </Chip>
        );
      })}
    </div>
  );
}

export function MarketCategoryChips({
  categories,
  city,
  state,
  activeCategory,
}: {
  categories: string[];
  city: string;
  state?: string | null;
  activeCategory?: string | null;
}) {
  if (categories.length === 0) return null;
  const marketQs = `city=${encodeURIComponent(city)}${state ? `&state=${encodeURIComponent(state)}` : ''}`;

  return (
    <div className="flex flex-wrap gap-2" aria-label="Filter by category">
      {categories.slice(0, 8).map((cat) => {
        const href = `/directory?${marketQs}&category=${encodeURIComponent(cat)}`;
        const active = !!activeCategory && activeCategory.toLowerCase() === cat.toLowerCase();
        return (
          <Chip key={cat} href={href} active={active}>
            {cat}
          </Chip>
        );
      })}
    </div>
  );
}
