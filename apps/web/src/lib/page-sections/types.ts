/**
 * Page-section registry — shared types.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.3
 */

export type SurfaceKey = 'storefront' | 'directory' | 'place';
export type PageKey = string;

export interface SectionInstance {
  key: string;
  enabled?: boolean;
  props?: Record<string, unknown>;
}

export interface PageConfig {
  enabled?: boolean;
  label?: string;
  title?: string;
  sections?: SectionInstance[];
}

export type SectionsConfig = Partial<Record<PageKey, PageConfig | SectionInstance[]>>;

export interface SectionDataBag {
  surface: SurfaceKey;
  entity: any;
  profile: any;
  meta: any;
  displayName: string;
  slug: string;
  description: string | null;
  logoUrl: string | null;
  bannerUrl: string | null;
  category: string | null;
  contact: {
    address: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    /** E.164 digits for the WhatsApp click-to-chat — only set when the
     *  capability + merchant toggle allow it (WHATSAPP_PUBLIC_CTA_SPEC). */
    whatsapp?: string | null;
  };
  socialLinks: { platform: string; url: string }[];
  /** Directory listing attribute chips (migration 267) — owner-confirmed +
   *  reported; the `attributes` section renders them as audit-visible
   *  signal. */
  attributes?: any[];
  /** First-class column facts (delivery_offered/pickup_offered/
   *  snap_ebt_reported + provenance) — merged into the `attributes`
   *  section's partitions at render. */
  fulfillment?: import('@/lib/attribute-column-facts').ListingColumnFacts | null;
  categories?: { id: string; name: string; slug: string; productCount: number }[];
  photos: any[];
  galleryState?: {
    canUseGallery?: boolean;
    galleryDisplayMode?: string;
    defaultGalleryLimit?: number;
    canUseMagazineGallery?: boolean;
  } | null;
  reviews?: any[];
  hours?: any;
  mapLocation?: any;
  /** Resolved tenant id (bag.slug may be a slug, not an id). */
  tenantId?: string;
  /** StorefrontOptionFlags — section render gates (reviews, social, maps, …). */
  optionFlags?: any;
  faqFlags?: { enabled: boolean; feedbackEnabled: boolean } | null;
  crmFlags?: { inquiryStorefrontEnabled: boolean } | null;
  /** First page of catalog products (shop page). */
  products?: any[];
  pathFor: (p: string) => string;
  layout: string;
}

export interface EditableFieldDef {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'number' | 'items';
  itemFields?: EditableFieldDef[];
  max?: number;
  placeholder?: string;
}
