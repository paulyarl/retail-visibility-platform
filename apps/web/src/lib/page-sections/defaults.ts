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
        { key: 'attributes' },
        { key: 'catalog-sidebar' },
        { key: 'faq' },
        { key: 'inquiry' },
        { key: 'reviews' },
        { key: 'curated-reviews' },
        { key: 'recommendations' },
        { key: 'last-viewed' },
      ],
    },
    shop: {
      label: 'Shop',
      sections: [
        { key: 'hero', props: { eyebrow: 'Shop', heading: 'Shop' } },
        { key: 'category-cards' },
        { key: 'products' },
        { key: 'coupons' },
        { key: 'fulfillment' },
        { key: 'find-us' },
      ],
    },
    about: {
      label: 'About Us',
      sections: [
        { key: 'hero', props: { eyebrow: 'Our Story', heading: 'About Us' } },
        { key: 'story' },
        { key: 'category-cards' },
        { key: 'gallery' },
        { key: 'pillars' },
        { key: 'attributes' },
        { key: 'find-us' },
        { key: 'social' },
      ],
    },
    'pickup-delivery': {
      label: 'Pickup & Delivery',
      sections: [
        { key: 'hero', props: { eyebrow: 'How to Get It', heading: 'Pickup & Delivery' } },
        { key: 'fulfillment' },
        { key: 'find-us' },
      ],
    },
    contact: {
      label: 'Contact Us',
      sections: [
        { key: 'hero', props: { eyebrow: 'Get in Touch', heading: 'Contact Us' } },
        { key: 'find-us' },
        { key: 'hours' },
        { key: 'attributes' },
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
        { key: 'shelf-siblings' },
        { key: 'browse-places' },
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
        { key: 'curated-reviews' },
      ],
    },
  },

  // Place surface — unclaimed directory seeds (`/place/{slug}`), editorial-only.
  // Piggybacks the directory-entry `sections` row; seeds always read defaults.
  place: {
    entry: {
      enabled: true,
      label: 'Listing',
      sections: [
        { key: 'place-header' },
        { key: 'coupons' },
        { key: 'flyer' },
        { key: 'unclaimed-banner' },
        { key: 'gallery' },
        { key: 'map' },
        { key: 'contact' },
        { key: 'market-intel-square' },
        { key: 'hours' },
        { key: 'attributes' },
        { key: 'provenance' },
        { key: 'keywords' },
        { key: 'shelf-siblings' },
        { key: 'browse-places' },
        { key: 'claim-card' },
        { key: 'shelf-slots' },
        { key: 'market-intel' },
        { key: 'claim-inquiry' },
        { key: 'gbp-reviews' },
        { key: 'curated-reviews' },
        { key: 'gbp-posts' },
        { key: 'gbp-photos' },
        { key: 'chain-locations' },
        { key: 'last-viewed' },
        { key: 'suggest-add' },
      ],
    },
    about: {
      enabled: true,
      label: 'About',
      sections: [
        { key: 'place-header' },
        { key: 'provenance' },
        { key: 'claim-card' },
        { key: 'shelf-slots' },
        { key: 'market-intel' },
        { key: 'claim-inquiry' },
        { key: 'browse-places' },
      ],
    },
    photos: {
      enabled: true,
      label: 'Photos',
      sections: [
        { key: 'place-header' },
        { key: 'gallery' },
        { key: 'gbp-photos' },
      ],
    },
  },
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
