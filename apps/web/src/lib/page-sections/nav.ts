/**
 * Nav builder — derives header navigation from enabled sub-pages.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import { mergeWithDefaults } from './defaults';
import type { SectionsConfig } from './types';

const STOREFRONT_SUB_PAGES: { key: string; href: string }[] = [
  { key: 'shop', href: '/shop' },
  { key: 'about', href: '/about' },
  { key: 'pickup-delivery', href: '/pickup-delivery' },
  { key: 'contact', href: '/contact' },
];

export function buildStorefrontNav(
  stored: SectionsConfig | null | undefined,
  pathFor: (p: string) => string,
): { label: string; href: string }[] {
  const items = [{ label: 'Home', href: pathFor('/') }];
  for (const page of STOREFRONT_SUB_PAGES) {
    const cfg = mergeWithDefaults('storefront', page.key, stored?.[page.key]);
    if (cfg.enabled) {
      items.push({ label: cfg.label || page.key, href: pathFor(page.href) });
    }
  }
  return items;
}

const DIRECTORY_SUB_PAGES: { key: string; suffix: string }[] = [
  { key: 'about', suffix: '/about' },
  { key: 'photos', suffix: '/photos' },
  { key: 'reviews', suffix: '/reviews' },
];

/**
 * Directory-entry nav — slug-relative paths under /directory/{slug}.
 * `entry` is the anchor and always leads.
 */
export function buildDirectoryNav(
  stored: SectionsConfig | null | undefined,
  slug: string,
): { label: string; href: string }[] {
  const entryCfg = mergeWithDefaults('directory', 'entry', stored?.entry);
  const items = [{ label: entryCfg.label || 'Listing', href: `/directory/${slug}` }];
  for (const page of DIRECTORY_SUB_PAGES) {
    const cfg = mergeWithDefaults('directory', page.key, stored?.[page.key]);
    if (cfg.enabled) {
      items.push({ label: cfg.label || page.key, href: `/directory/${slug}${page.suffix}` });
    }
  }
  return items;
}

const PLACE_SUB_PAGES: { key: string; suffix: string }[] = [
  { key: 'about', suffix: '/about' },
  { key: 'photos', suffix: '/photos' },
];

/**
 * Place nav — slug-relative paths under /place/{slug}. Place piggybacks the
 * directory-entry sections row but has no reviews page.
 */
export function buildPlaceNav(
  stored: SectionsConfig | null | undefined,
  slug: string,
): { label: string; href: string }[] {
  const entryCfg = mergeWithDefaults('place', 'entry', stored?.entry);
  const items = [{ label: entryCfg.label || 'Listing', href: `/place/${slug}` }];
  for (const page of PLACE_SUB_PAGES) {
    const cfg = mergeWithDefaults('place', page.key, stored?.[page.key]);
    if (cfg.enabled) {
      items.push({ label: cfg.label || page.key, href: `/place/${slug}${page.suffix}` });
    }
  }
  return items;
}
