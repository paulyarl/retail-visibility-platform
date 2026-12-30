/**
 * Surface section/page allowlists — API mirror of the web registry.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.5
 * The API cannot import the web registry (TSX), so keys + editable-field
 * allowlists are duplicated here. Keep in sync with
 * apps/web/src/lib/page-sections/registry.tsx
 */

export type SurfaceKey = 'storefront' | 'directory' | 'place';

export const PAGE_KEYS: Record<SurfaceKey, readonly string[]> = {
  storefront: ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
  directory: ['entry', 'about', 'photos', 'reviews'],
  place: ['entry', 'about', 'photos'],
} as const;

/** Anchor pages may not be disabled. */
export const ANCHOR_PAGES: Record<SurfaceKey, string> = {
  storefront: 'home',
  directory: 'entry',
  place: 'entry',
};

/** Section key → pages it may appear on, per surface. */
export const SECTION_PAGES: Record<SurfaceKey, Record<string, readonly string[]>> = {
  storefront: {
    hero: ['about', 'contact', 'pickup-delivery', 'shop'],
    story: ['about', 'home'],
    'category-cards': ['about', 'home', 'shop'],
    gallery: ['about', 'home', 'contact', 'shop'],
    pillars: ['about', 'home'],
    fulfillment: ['pickup-delivery', 'about', 'home', 'shop'],
    'find-us': ['about', 'contact', 'pickup-delivery', 'shop'],
    social: ['about', 'contact', 'shop'],
    hours: ['contact', 'about', 'shop'],
    map: ['contact', 'shop'],
    attributes: ['home', 'about', 'contact', 'shop'],
    // home-surface keys (P3) — order/enabled editable; no props
    'about-strip': ['home'],
    coupons: ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
    products: ['home', 'shop'],
    services: ['home'],
    digital: ['home'],
    hybrid: ['home'],
    'social-proof': ['home'],
    'store-info': ['home'],
    'catalog-sidebar': ['home'],
    faq: ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
    inquiry: ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
    reviews: ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
    'curated-reviews': ['home', 'shop', 'about', 'contact', 'pickup-delivery'],
    recommendations: ['home'],
    'last-viewed': ['home'],
    // variant-layout extras — no classic renderer; render only on
    // editorial/immersive home where they're native blocks
    flyer: ['home'],
    'featured-buckets': ['home'],
  },
  directory: {
    // entry page (P5) — order/enabled editable; no props yet
    coupons: ['entry'],
    flyer: ['entry'],
    'entry-header': ['entry', 'about', 'photos', 'reviews'],
    contact: ['entry', 'about'],
    hours: ['entry', 'about'],
    attributes: ['entry', 'about'],
    map: ['entry', 'about'],
    inquiry: ['entry', 'about'],
    'active-featured': ['entry'],
    'featured-products': ['entry'],
    description: ['entry', 'about'],
    gallery: ['entry', 'about', 'photos'],
    categories: ['entry'],
    reviews: ['entry', 'reviews'],
    faq: ['entry'],
    keywords: ['entry'],
    'qr-share': ['entry'],
    'chain-locations': ['entry'],
    'related-stores': ['entry', 'about'],
    'shelf-siblings': ['entry'],
    'last-viewed': ['entry'],
    // place-only keys (P6) — ride this same row; inert on directory pages
    // (no renderer → skipped silently) but must survive sanitation.
    'place-header': ['entry', 'about', 'photos'],
    'unclaimed-banner': ['entry'],
    'market-intel-square': ['entry'],
    provenance: ['entry', 'about'],
    'shelf-slots': ['entry', 'about'],
    'market-intel': ['entry', 'about'],
    'claim-inquiry': ['entry', 'about'],
    'gbp-reviews': ['entry'],
    'curated-reviews': ['entry'],
    'gbp-posts': ['entry'],
    'gbp-photos': ['entry', 'photos'],
    'browse-places': ['entry', 'about'],
    'suggest-add': ['entry'],
  },
  place: {
    'place-header': ['entry', 'about', 'photos'],
    coupons: ['entry'],
    flyer: ['entry'],
    'unclaimed-banner': ['entry'],
    gallery: ['entry', 'photos'],
    map: ['entry'],
    contact: ['entry', 'about'],
    'market-intel-square': ['entry'],
    hours: ['entry', 'about'],
    attributes: ['entry', 'about'],
    provenance: ['entry', 'about'],
    keywords: ['entry'],
    'shelf-slots': ['entry', 'about'],
    'market-intel': ['entry', 'about'],
    'claim-inquiry': ['entry', 'about'],
    'gbp-reviews': ['entry'],
    'curated-reviews': ['entry'],
    'gbp-posts': ['entry'],
    'gbp-photos': ['entry', 'photos'],
    'browse-places': ['entry', 'about'],
    'chain-locations': ['entry'],
    'related-stores': ['entry'],
    'shelf-siblings': ['entry'],
    'last-viewed': ['entry'],
    'suggest-add': ['entry'],
  },
};

/** Section key → editable prop field names + per-field string limits. */
const TEXT_LIMITS = { title: 80, heading: 80, eyebrow: 40, tagline: 160, ctaLabel: 40, text: 500, icon: 20 } as const;

export const SECTION_PROP_FIELDS: Record<SurfaceKey, Record<string, readonly string[]>> = {
  storefront: {
    hero: ['eyebrow', 'heading', 'tagline'],
    story: ['heading'],
    'category-cards': ['heading', 'maxCards'],
    gallery: ['heading'],
    pillars: ['eyebrow', 'heading', 'items'],
    fulfillment: ['heading'],
    'find-us': ['heading', 'ctaLabel'],
    social: ['heading'],
    hours: ['heading'],
    map: ['heading'],
  },
  directory: {
    description: ['heading'],
    gallery: ['heading'],
    reviews: ['heading'],
    'entry-header': ['heading'],
    'place-header': ['heading'],
    provenance: ['heading'],
  },
  place: {
    'place-header': ['heading'],
    gallery: ['heading'],
    provenance: ['heading'],
  },
};

interface SectionInstance {
  key: string;
  enabled?: boolean;
  props?: Record<string, unknown>;
}

function clampString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.slice(0, max);
}

function sanitizeProps(surface: SurfaceKey, key: string, props: Record<string, unknown>): Record<string, unknown> {
  const allowed = SECTION_PROP_FIELDS[surface]?.[key] || [];
  const out: Record<string, unknown> = {};
  for (const field of allowed) {
    if (!(field in props)) continue;
    const v = props[field];
    if (field === 'items' && Array.isArray(v)) {
      out.items = v.slice(0, 4).map((item: any) => ({
        icon: clampString(item?.icon, TEXT_LIMITS.icon),
        title: clampString(item?.title, TEXT_LIMITS.title),
        text: clampString(item?.text, TEXT_LIMITS.text),
      })).filter((i) => i.title);
    } else if (field === 'maxCards' && typeof v === 'number') {
      out.maxCards = Math.min(Math.max(Math.floor(v), 1), 8);
    } else if (typeof v === 'string') {
      const limit = (TEXT_LIMITS as Record<string, number>)[field] || 160;
      out[field] = clampString(v, limit);
    }
  }
  return out;
}

/**
 * Validate + sanitize a SectionsConfig payload for a surface.
 * Returns sanitized config or an error string.
 */
export function sanitizeSectionsConfig(
  surface: SurfaceKey,
  raw: unknown,
): { ok: true; config: Record<string, { enabled?: boolean; label?: string; title?: string; sections?: SectionInstance[] }> } | { ok: false; error: string } {
  if (raw === null || raw === undefined) return { ok: true, config: {} };
  if (typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'sections must be an object keyed by page' };

  const pageKeys = PAGE_KEYS[surface] || [];
  const sectionPages = SECTION_PAGES[surface] || {};
  const anchor = ANCHOR_PAGES[surface];
  const out: Record<string, any> = {};

  for (const [pageKey, pageVal] of Object.entries(raw as Record<string, unknown>)) {
    if (!pageKeys.includes(pageKey)) {
      return { ok: false, error: `unknown page '${pageKey}' for surface '${surface}'` };
    }
    // bare array shorthand → { sections }
    const page: any = Array.isArray(pageVal) ? { sections: pageVal } : pageVal;
    if (page === null || typeof page !== 'object') {
      return { ok: false, error: `page '${pageKey}' must be an object or array` };
    }
    if (pageKey === anchor && page.enabled === false) {
      return { ok: false, error: `anchor page '${anchor}' cannot be disabled` };
    }

    const cleaned: any = {};
    if (typeof page.enabled === 'boolean') cleaned.enabled = page.enabled;
    if (typeof page.label === 'string') cleaned.label = page.label.slice(0, 24);
    if (typeof page.title === 'string') cleaned.title = page.title.slice(0, 80);

    if (page.sections !== undefined) {
      if (!Array.isArray(page.sections) || page.sections.length > 24) {
        return { ok: false, error: `page '${pageKey}' sections must be an array (max 24)` };
      }
      const cleanedSections: SectionInstance[] = [];
      for (const [i, inst] of page.sections.entries()) {
        if (!inst || typeof inst !== 'object' || typeof inst.key !== 'string') {
          return { ok: false, error: `section ${i} on '${pageKey}' missing key` };
        }
        const key = inst.key.slice(0, 60);
        if (!(key in sectionPages)) {
          return { ok: false, error: `unknown section '${key}' for surface '${surface}'` };
        }
        if (!sectionPages[key].includes(pageKey)) {
          return { ok: false, error: `section '${key}' is not allowed on page '${pageKey}'` };
        }
        const entry: SectionInstance = { key };
        if (typeof inst.enabled === 'boolean') entry.enabled = inst.enabled;
        if (inst.props && typeof inst.props === 'object') {
          entry.props = sanitizeProps(surface, key, inst.props);
        }
        cleanedSections.push(entry);
      }
      cleaned.sections = cleanedSections;
    }
    out[pageKey] = cleaned;
  }

  return { ok: true, config: out };
}
