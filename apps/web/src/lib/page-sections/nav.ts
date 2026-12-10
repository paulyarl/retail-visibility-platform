/**
 * Nav builder — derives header navigation from enabled sub-pages.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import { mergeWithDefaults } from './defaults';
import type { SectionsConfig } from './types';

const STOREFRONT_SUB_PAGES: { key: string; href: string }[] = [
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
