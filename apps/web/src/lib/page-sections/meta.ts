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
};

export const SECTION_META: Record<SurfaceKey, Record<string, SectionMeta>> = {
  storefront: STOREFRONT_SECTION_META,
  directory: {},
  place: {},
};

export const STOREFRONT_EDITABLE_PAGES: { key: PageKey; label: string; anchor?: boolean }[] = [
  { key: 'about', label: 'About' },
  { key: 'contact', label: 'Contact' },
  { key: 'pickup-delivery', label: 'Pickup & Delivery' },
];
