/**
 * Default page configs + config merging.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.4
 */

import type { PageConfig, SectionInstance, SectionsConfig, SurfaceKey } from './types';

export const DEFAULT_PAGE_CONFIGS: Record<SurfaceKey, Record<string, PageConfig>> = {
  storefront: {
    // Order mirrors the historical StorefrontClientWrapper render sequence so
    // home renders identically with or without a stored config.
    home: {
      enabled: true,
      label: 'Storefront',
      sections: [
        { key: 'about-strip' },
        { key: 'coupons' },
        { key: 'products' },
        { key: 'services' },
        { key: 'digital' },
        { key: 'hybrid' },
        { key: 'social-proof' },
        { key: 'store-info' },
        { key: 'catalog-sidebar' },
        { key: 'faq' },
        { key: 'inquiry' },
        { key: 'reviews' },
        { key: 'curated-reviews' },
        { key: 'recommendations' },
        { key: 'last-viewed' },
      ],
    },
    about: {
      label: 'About Us',
      sections: [
        { key: 'hero' },
        { key: 'story' },
        { key: 'category-cards' },
        { key: 'gallery' },
        { key: 'pillars' },
        { key: 'find-us' },
        { key: 'social' },
      ],
    },
    'pickup-delivery': {
      label: 'Pickup & Delivery',
      sections: [
        { key: 'hero', props: { eyebrow: 'How to Get It' } },
        { key: 'fulfillment' },
        { key: 'find-us' },
      ],
    },
    contact: {
      label: 'Contact Us',
      sections: [
        { key: 'hero', props: { eyebrow: 'Get in Touch' } },
        { key: 'find-us' },
        { key: 'hours' },
        { key: 'map' },
        { key: 'social' },
      ],
    },
  },
  directory: {
    // Order mirrors DirectoryEntryClassicLayout's historical render sequence.
    entry: {
      enabled: true,
      label: 'Listing',
      sections: [
        { key: 'coupons' },
        { key: 'flyer' },
        { key: 'entry-header' },
        { key: 'contact' },
        { key: 'hours' },
        { key: 'attributes' },
        { key: 'map' },
        { key: 'inquiry' },
        { key: 'active-featured' },
        { key: 'featured-products' },
        { key: 'description' },
        { key: 'gallery' },
        { key: 'categories' },
        { key: 'reviews' },
        { key: 'faq' },
        { key: 'keywords' },
        { key: 'qr-share' },
        { key: 'chain-locations' },
        { key: 'related-stores' },
        { key: 'last-viewed' },
      ],
    },
    about: {
      enabled: true,
      label: 'About',
      sections: [
        { key: 'entry-header' },
        { key: 'description' },
        { key: 'contact' },
        { key: 'hours' },
        { key: 'attributes' },
        { key: 'map' },
        { key: 'inquiry' },
      ],
    },
    photos: {
      enabled: true,
      label: 'Photos',
      sections: [
        { key: 'entry-header' },
        { key: 'gallery' },
      ],
    },
    reviews: {
      enabled: true,
      label: 'Reviews',
      sections: [
        { key: 'entry-header' },
        { key: 'reviews' },
      ],
    },
  },
  place: {},
};

/**
 * Merge a stored page config over defaults.
 * - absent config → defaults
 * - bare SectionInstance[] shorthand → { sections }
 * - unknown section keys are kept here and skipped at render time
 */
export function mergeWithDefaults(
  surface: SurfaceKey,
  pageKey: string,
  stored: PageConfig | SectionInstance[] | null | undefined,
): Required<Pick<PageConfig, 'enabled'>> & PageConfig {
  const defaults = DEFAULT_PAGE_CONFIGS[surface]?.[pageKey] || {};
  const normalized: PageConfig | undefined = Array.isArray(stored) ? { sections: stored } : stored ?? undefined;
  return {
    enabled: normalized?.enabled ?? defaults.enabled ?? true,
    label: normalized?.label ?? defaults.label,
    title: normalized?.title ?? defaults.title,
    sections: normalized?.sections ?? defaults.sections ?? [],
  };
}
