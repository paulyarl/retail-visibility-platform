/**
 * Section registry — surface → section key → entry.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.3
 * Meta lives in meta.ts (client-safe); this file only binds renderers.
 */

import type { ComponentType } from 'react';
import type { SectionDataBag, SurfaceKey } from './types';
import { SECTION_META, type SectionMeta } from './meta';
import { HeroSection, HeroEditorialSection, HeroImmersiveSection } from '@/components/storefront/sections/about/HeroSection';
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

export type { SectionMeta };

export interface SectionEntry {
  meta: SectionMeta;
  renderers: Record<string, SectionRendererFC> & { classic: SectionRendererFC };
}

const sf = (key: keyof typeof SECTION_META.storefront) => SECTION_META.storefront[key];

const STOREFRONT_SECTIONS: Record<string, SectionEntry> = {
  hero: { meta: sf('hero'), renderers: { classic: HeroSection, editorial: HeroEditorialSection, immersive: HeroImmersiveSection } },
  story: { meta: sf('story'), renderers: { classic: StorySection } },
  'category-cards': { meta: sf('category-cards'), renderers: { classic: CategoryCardsSection } },
  gallery: { meta: sf('gallery'), renderers: { classic: GallerySection } },
  pillars: { meta: sf('pillars'), renderers: { classic: PillarsSection } },
  fulfillment: { meta: sf('fulfillment'), renderers: { classic: FulfillmentSection } },
  'find-us': { meta: sf('find-us'), renderers: { classic: FindUsSection } },
  social: { meta: sf('social'), renderers: { classic: SocialSection } },
  hours: { meta: sf('hours'), renderers: { classic: HoursSection } },
  map: { meta: sf('map'), renderers: { classic: MapSection } },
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
