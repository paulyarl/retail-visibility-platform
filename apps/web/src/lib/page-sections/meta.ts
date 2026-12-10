/**
 * Section metadata — client-safe (no component imports).
 * Registry renderers live in registry.tsx; this module carries only the
 * descriptors the settings editor needs.
 * Keep in sync with apps/api/src/lib/surface-section-keys.ts.
 */

import type { EditableFieldDef, PageKey, SurfaceKey } from './types';

export interface SectionMeta {
  key: string;
  surface: SurfaceKey;
  label: string;
  description: string;
  pages: PageKey[];
  editableFields?: EditableFieldDef[];
  defaultProps?: Record<string, unknown>;
}

export const STOREFRONT_SECTION_META: Record<string, SectionMeta> = {
  hero: {
    key: 'hero',
    surface: 'storefront',
    label: 'Hero Banner',
    description: 'Page heading with logo, tagline, and optional banner image.',
    pages: ['about', 'contact', 'pickup-delivery'],
    editableFields: [
      { key: 'eyebrow', label: 'Eyebrow label', type: 'text', placeholder: 'Our Story' },
      { key: 'heading', label: 'Heading', type: 'text' },
      { key: 'tagline', label: 'Tagline', type: 'text', max: 160 },
    ],
  },
  story: {
    key: 'story',
    surface: 'storefront',
    label: 'Our Story',
    description: 'Business description with a supporting photo.',
    pages: ['about', 'home'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  'category-cards': {
    key: 'category-cards',
    surface: 'storefront',
    label: 'What We Carry',
    description: 'Top product categories as cards linking into the catalog.',
    pages: ['about', 'home'],
    editableFields: [
      { key: 'heading', label: 'Heading', type: 'text' },
      { key: 'maxCards', label: 'Max cards', type: 'number', max: 8 },
    ],
    defaultProps: { maxCards: 4 },
  },
  gallery: {
    key: 'gallery',
    surface: 'storefront',
    label: 'Gallery',
    description: 'Listing photos in your chosen display mode.',
    pages: ['about', 'home', 'contact'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  pillars: {
    key: 'pillars',
    surface: 'storefront',
    label: 'Mission & Values',
    description: 'Value cards (title + text + icon) you author yourself.',
    pages: ['about', 'home'],
    editableFields: [
      { key: 'eyebrow', label: 'Eyebrow label', type: 'text', placeholder: 'Our Mission' },
      { key: 'heading', label: 'Heading', type: 'text' },
      {
        key: 'items',
        label: 'Value cards',
        type: 'items',
        max: 4,
        itemFields: [
          { key: 'icon', label: 'Icon', type: 'text', placeholder: 'heart | star | leaf | package | award | users' },
          { key: 'title', label: 'Title', type: 'text', max: 80 },
          { key: 'text', label: 'Text', type: 'textarea', max: 500 },
        ],
      },
    ],
  },
  fulfillment: {
    key: 'fulfillment',
    surface: 'storefront',
    label: 'Ordering & Delivery',
    description: 'Pickup, delivery, shipping and payment options.',
    pages: ['pickup-delivery', 'about', 'home'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  'find-us': {
    key: 'find-us',
    surface: 'storefront',
    label: 'Find Us',
    description: 'Address, phone, email, website with directions and shop CTAs.',
    pages: ['about', 'contact', 'pickup-delivery'],
    editableFields: [
      { key: 'heading', label: 'Heading', type: 'text' },
      { key: 'ctaLabel', label: 'Shop CTA label', type: 'text' },
    ],
  },
  social: {
    key: 'social',
    surface: 'storefront',
    label: 'Follow Us',
    description: 'Social media links.',
    pages: ['about', 'contact'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  hours: {
    key: 'hours',
    surface: 'storefront',
    label: 'Store Hours',
    description: 'Collapsible weekly hours grid.',
    pages: ['contact', 'about'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  map: {
    key: 'map',
    surface: 'storefront',
    label: 'Map',
    description: 'Store location map with directions.',
    pages: ['contact'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  // ---- home-surface sections (P3) — order/enabled editable, no props yet ----
  'about-strip': { key: 'about-strip', surface: 'storefront', label: 'About Strip', description: 'Logo, description and quick stats at the top of the page.', pages: ['home'] },
  coupons: { key: 'coupons', surface: 'storefront', label: 'Coupon Spotlight', description: 'Active coupon card.', pages: ['home'] },
  products: { key: 'products', surface: 'storefront', label: 'Product Catalog', description: 'Product grid, featured showcase and category navigation.', pages: ['home'] },
  services: { key: 'services', surface: 'storefront', label: 'Services', description: 'Bookable service offerings.', pages: ['home'] },
  digital: { key: 'digital', surface: 'storefront', label: 'Digital Products', description: 'Downloadable products.', pages: ['home'] },
  hybrid: { key: 'hybrid', surface: 'storefront', label: 'Hybrid Products', description: 'Physical + digital bundles.', pages: ['home'] },
  'social-proof': { key: 'social-proof', surface: 'storefront', label: 'Social Proof', description: 'Platform badges, follower counts and UGC.', pages: ['home'] },
  'store-info': { key: 'store-info', surface: 'storefront', label: 'Store Info', description: 'Consolidated location, contact and hours card.', pages: ['home'] },
  'catalog-sidebar': { key: 'catalog-sidebar', surface: 'storefront', label: 'Catalog Navigation', description: 'Collapsible category sidebar.', pages: ['home'] },
  faq: { key: 'faq', surface: 'storefront', label: 'FAQ', description: 'FAQ accordion and feedback prompt.', pages: ['home'] },
  inquiry: { key: 'inquiry', surface: 'storefront', label: 'Inquiry Form', description: 'CRM-powered contact form.', pages: ['home'] },
  reviews: { key: 'reviews', surface: 'storefront', label: 'Reviews', description: 'Store ratings and reviews.', pages: ['home'] },
  'curated-reviews': { key: 'curated-reviews', surface: 'storefront', label: 'Curated Reviews', description: 'Analyst-curated third-party reviews.', pages: ['home'] },
  recommendations: { key: 'recommendations', surface: 'storefront', label: 'Recommendations', description: 'Nearby storefront recommendations.', pages: ['home'] },
  'last-viewed': { key: 'last-viewed', surface: 'storefront', label: 'Recently Viewed', description: 'Visitor recently-viewed items.', pages: ['home'] },
};

export const SECTION_META: Record<SurfaceKey, Record<string, SectionMeta>> = {
  storefront: STOREFRONT_SECTION_META,
  directory: {},
  place: {},
};

export const STOREFRONT_EDITABLE_PAGES: { key: PageKey; label: string; anchor?: boolean }[] = [
  { key: 'home', label: 'Storefront', anchor: true },
  { key: 'about', label: 'About' },
  { key: 'contact', label: 'Contact' },
  { key: 'pickup-delivery', label: 'Pickup & Delivery' },
];
