/**
 * Section registry — surface → section key → entry.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.3
 */

import type { ComponentType } from 'react';
import type { SectionDataBag, EditableFieldDef, PageKey, SurfaceKey } from './types';
import { HeroSection } from '@/components/storefront/sections/about/HeroSection';
import { StorySection } from '@/components/storefront/sections/about/StorySection';
import { CategoryCardsSection } from '@/components/storefront/sections/about/CategoryCardsSection';
import { GallerySection } from '@/components/storefront/sections/about/GallerySection';
import { PillarsSection } from '@/components/storefront/sections/about/PillarsSection';
import { FulfillmentSection } from '@/components/storefront/sections/about/FulfillmentSection';
import { FindUsSection } from '@/components/storefront/sections/about/FindUsSection';
import { SocialSection } from '@/components/storefront/sections/about/SocialSection';
import { HoursSection } from '@/components/storefront/sections/contact/HoursSection';
import { MapSection } from '@/components/storefront/sections/contact/MapSection';

export type SectionRendererFC = ComponentType<{ data: SectionDataBag; props: Record<string, unknown> }>;

export interface SectionMeta {
  key: string;
  surface: SurfaceKey;
  label: string;
  description: string;
  pages: PageKey[];
  editableFields?: EditableFieldDef[];
  defaultProps?: Record<string, unknown>;
}

export interface SectionEntry {
  meta: SectionMeta;
  renderers: Record<string, SectionRendererFC> & { classic: SectionRendererFC };
}

const STOREFRONT_SECTIONS: Record<string, SectionEntry> = {
  hero: {
    meta: {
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
    renderers: { classic: HeroSection },
  },
  story: {
    meta: {
      key: 'story',
      surface: 'storefront',
      label: 'Our Story',
      description: 'Business description with a supporting photo.',
      pages: ['about', 'home'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: StorySection },
  },
  'category-cards': {
    meta: {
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
    renderers: { classic: CategoryCardsSection },
  },
  gallery: {
    meta: {
      key: 'gallery',
      surface: 'storefront',
      label: 'Gallery',
      description: 'Listing photos in the merchant\u2019s chosen display mode.',
      pages: ['about', 'home', 'contact'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: GallerySection },
  },
  pillars: {
    meta: {
      key: 'pillars',
      surface: 'storefront',
      label: 'Mission & Values',
      description: 'Merchant-authored value cards (title + text + icon).',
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
    renderers: { classic: PillarsSection },
  },
  fulfillment: {
    meta: {
      key: 'fulfillment',
      surface: 'storefront',
      label: 'Ordering & Delivery',
      description: 'Pickup, delivery, shipping and payment options.',
      pages: ['pickup-delivery', 'about', 'home'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: FulfillmentSection },
  },
  'find-us': {
    meta: {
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
    renderers: { classic: FindUsSection },
  },
  social: {
    meta: {
      key: 'social',
      surface: 'storefront',
      label: 'Follow Us',
      description: 'Social media links.',
      pages: ['about', 'contact'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: SocialSection },
  },
  hours: {
    meta: {
      key: 'hours',
      surface: 'storefront',
      label: 'Store Hours',
      description: 'Collapsible weekly hours grid.',
      pages: ['contact', 'about'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: HoursSection },
  },
  map: {
    meta: {
      key: 'map',
      surface: 'storefront',
      label: 'Map',
      description: 'Store location map with directions.',
      pages: ['contact'],
      editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
    },
    renderers: { classic: MapSection },
  },
};

export const SECTION_REGISTRY: Record<SurfaceKey, Record<string, SectionEntry>> = {
  storefront: STOREFRONT_SECTIONS,
  directory: {},
  place: {},
};

export function resolveSectionRenderer(
  surface: SurfaceKey,
  key: string,
  layout: string,
): SectionRendererFC | null {
  const entry = SECTION_REGISTRY[surface]?.[key];
  if (!entry) return null;
  return entry.renderers[layout] ?? entry.renderers.classic;
}
