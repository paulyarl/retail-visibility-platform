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
    pages: ['about', 'contact', 'pickup-delivery', 'shop'],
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
    pages: ['about', 'home', 'shop'],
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
    pages: ['about', 'home', 'contact', 'shop'],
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
    pages: ['pickup-delivery', 'about', 'home', 'shop'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  attributes: {
    key: 'attributes',
    surface: 'storefront',
    label: 'Key Facts',
    description: 'Owner-confirmed and reported store attributes from the directory listing.',
    pages: ['home', 'about', 'contact', 'shop'],
  },
  'find-us': {
    key: 'find-us',
    surface: 'storefront',
    label: 'Find Us',
    description: 'Address, phone, email, website with directions and shop CTAs.',
    pages: ['about', 'contact', 'pickup-delivery', 'shop'],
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
    pages: ['about', 'contact', 'shop'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  hours: {
    key: 'hours',
    surface: 'storefront',
    label: 'Store Hours',
    description: 'Collapsible weekly hours grid.',
    pages: ['contact', 'about', 'shop'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  map: {
    key: 'map',
    surface: 'storefront',
    label: 'Map',
    description: 'Store location map with directions.',
    pages: ['contact', 'shop'],
    editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }],
  },
  // ---- home-surface sections (P3) — order/enabled editable, no props yet ----
  'about-strip': { key: 'about-strip', surface: 'storefront', label: 'About Strip', description: 'Logo, description and quick stats at the top of the page.', pages: ['home'] },
  coupons: { key: 'coupons', surface: 'storefront', label: 'Coupon Spotlight', description: 'Active coupon card.', pages: ['home', 'shop', 'about', 'contact', 'pickup-delivery'] },
  products: { key: 'products', surface: 'storefront', label: 'Product Catalog', description: 'Product grid, featured showcase and category navigation.', pages: ['home', 'shop'] },
  services: { key: 'services', surface: 'storefront', label: 'Services', description: 'Bookable service offerings.', pages: ['home'] },
  digital: { key: 'digital', surface: 'storefront', label: 'Digital Products', description: 'Downloadable products.', pages: ['home'] },
  hybrid: { key: 'hybrid', surface: 'storefront', label: 'Hybrid Products', description: 'Physical + digital bundles.', pages: ['home'] },
  'social-proof': { key: 'social-proof', surface: 'storefront', label: 'Social Proof', description: 'Platform badges, follower counts and UGC.', pages: ['home'] },
  'store-info': { key: 'store-info', surface: 'storefront', label: 'Store Info', description: 'Consolidated location, contact and hours card.', pages: ['home'] },
  'catalog-sidebar': { key: 'catalog-sidebar', surface: 'storefront', label: 'Catalog Navigation', description: 'Collapsible category sidebar.', pages: ['home'] },
  faq: { key: 'faq', surface: 'storefront', label: 'FAQ', description: 'FAQ accordion and feedback prompt.', pages: ['home', 'shop', 'about', 'contact', 'pickup-delivery'] },
  inquiry: { key: 'inquiry', surface: 'storefront', label: 'Inquiry Form', description: 'CRM-powered contact form.', pages: ['home', 'shop', 'about', 'contact', 'pickup-delivery'] },
  reviews: { key: 'reviews', surface: 'storefront', label: 'Reviews', description: 'Store ratings and reviews.', pages: ['home', 'shop', 'about', 'contact', 'pickup-delivery'] },
  'curated-reviews': { key: 'curated-reviews', surface: 'storefront', label: 'Curated Reviews', description: 'Analyst-curated third-party reviews.', pages: ['home', 'shop', 'about', 'contact', 'pickup-delivery'] },
  recommendations: { key: 'recommendations', surface: 'storefront', label: 'Recommendations', description: 'Nearby storefront recommendations.', pages: ['home'] },
  'last-viewed': { key: 'last-viewed', surface: 'storefront', label: 'Recently Viewed', description: 'Visitor recently-viewed items.', pages: ['home'] },
  // variant-layout extras (editorial/immersive home) — no classic renderer
  flyer: { key: 'flyer', surface: 'storefront', label: 'Flyer', description: 'Time-boxed promotional flyer (editorial/immersive layouts).', pages: ['home'] },
  'featured-buckets': { key: 'featured-buckets', surface: 'storefront', label: 'Featured Buckets', description: 'Hand-picked featured selections showcase (editorial/immersive layouts).', pages: ['home'] },
};

// ---- directory-entry surface (P5) — order/enabled editable, minimal props ----
export const DIRECTORY_SECTION_META: Record<string, SectionMeta> = {
  coupons: { key: 'coupons', surface: 'directory', label: 'Coupon Spotlight', description: 'Active coupon card.', pages: ['entry'] },
  flyer: { key: 'flyer', surface: 'directory', label: 'Flyer', description: 'Promotional flyer strip.', pages: ['entry'] },
  'entry-header': { key: 'entry-header', surface: 'directory', label: 'Listing Header', description: 'Business name, logo, categories and quick actions.', pages: ['entry', 'about', 'photos', 'reviews'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  contact: { key: 'contact', surface: 'directory', label: 'Contact', description: 'NAP contact info, WhatsApp CTA and social links.', pages: ['entry', 'about'] },
  hours: { key: 'hours', surface: 'directory', label: 'Business Hours', description: 'Collapsible weekly hours.', pages: ['entry', 'about'] },
  attributes: { key: 'attributes', surface: 'directory', label: 'Key Facts', description: 'Owner-confirmed and reported attributes.', pages: ['entry', 'about'] },
  map: { key: 'map', surface: 'directory', label: 'Map', description: 'Location map embed.', pages: ['entry', 'about'] },
  inquiry: { key: 'inquiry', surface: 'directory', label: 'Inquiry Form', description: 'Shopper contact form.', pages: ['entry', 'about'] },
  'active-featured': { key: 'active-featured', surface: 'directory', label: 'Active Featured', description: 'Currently featured products carousel.', pages: ['entry'] },
  'featured-products': { key: 'featured-products', surface: 'directory', label: 'Featured Products', description: 'Featured product grid by type.', pages: ['entry'] },
  description: { key: 'description', surface: 'directory', label: 'About', description: 'Business description.', pages: ['entry', 'about'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  gallery: { key: 'gallery', surface: 'directory', label: 'Photo Gallery', description: 'Listing photos.', pages: ['entry', 'about', 'photos'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  categories: { key: 'categories', surface: 'directory', label: 'Product Categories', description: 'Collapsible product category list.', pages: ['entry'] },
  reviews: { key: 'reviews', surface: 'directory', label: 'Reviews', description: 'Store ratings and reviews.', pages: ['entry', 'reviews'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  'curated-reviews': { key: 'curated-reviews', surface: 'directory', label: 'Curated Public Reviews', description: 'Analyst-curated verbatim reviews from public sources.', pages: ['reviews'] },
  faq: { key: 'faq', surface: 'directory', label: 'FAQ', description: 'FAQ accordion.', pages: ['entry'] },
  keywords: { key: 'keywords', surface: 'directory', label: 'Keyword Tags', description: 'SEO keyword tag links.', pages: ['entry'] },
  'qr-share': { key: 'qr-share', surface: 'directory', label: 'QR Share', description: 'QR code share card and claim report CTA.', pages: ['entry'] },
  'chain-locations': { key: 'chain-locations', surface: 'directory', label: 'Other Locations', description: 'Sibling chain locations strip.', pages: ['entry'] },
  'related-stores': { key: 'related-stores', surface: 'directory', label: 'Similar Stores', description: 'Related store recommendations.', pages: ['entry', 'about'] },
  'shelf-siblings': { key: 'shelf-siblings', surface: 'directory', label: 'Shelf Siblings', description: 'Same-shelf places rail + full-shelf link.', pages: ['entry'] },
  'browse-places': { key: 'browse-places', surface: 'directory', label: 'Browse Places', description: 'Category/city/shelf browse chips.', pages: ['entry'] },
  'last-viewed': { key: 'last-viewed', surface: 'directory', label: 'Recently Viewed', description: 'Visitor recently-viewed items.', pages: ['entry'] },
};

// ---- place surface (P6) — unclaimed seeds, editorial-only; not merchant-editable ----
export const PLACE_SECTION_META: Record<string, SectionMeta> = {
  'place-header': { key: 'place-header', surface: 'place', label: 'Place Header', description: 'Business name, category, claim CTA and hours badge.', pages: ['entry', 'about', 'photos'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  coupons: { key: 'coupons', surface: 'place', label: 'Coupon Spotlight', description: 'Active coupon banner.', pages: ['entry'] },
  flyer: { key: 'flyer', surface: 'place', label: 'Flyer', description: 'Promotional flyer strip.', pages: ['entry'] },
  'unclaimed-banner': { key: 'unclaimed-banner', surface: 'place', label: 'Unclaimed Banner', description: 'Banner prompting the owner to claim the listing.', pages: ['entry'] },
  gallery: { key: 'gallery', surface: 'place', label: 'Photo Gallery', description: 'Operator-authored store photos.', pages: ['entry', 'photos'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  map: { key: 'map', surface: 'place', label: 'Map', description: 'Location map embed.', pages: ['entry'] },
  contact: { key: 'contact', surface: 'place', label: 'Contact', description: 'NAP contact info.', pages: ['entry', 'about'] },
  'market-intel-square': { key: 'market-intel-square', surface: 'place', label: 'Sponsored Slot', description: 'Square market-intel sponsored slot.', pages: ['entry'] },
  hours: { key: 'hours', surface: 'place', label: 'Business Hours', description: 'Collapsible weekly hours.', pages: ['entry', 'about'] },
  attributes: { key: 'attributes', surface: 'place', label: 'Key Facts', description: 'Reported attributes with claim correction hook.', pages: ['entry', 'about'] },
  provenance: { key: 'provenance', surface: 'place', label: 'About This Listing', description: 'Provenance callout — narrative source + disclaimer.', pages: ['entry', 'about'], editableFields: [{ key: 'heading', label: 'Heading', type: 'text' }] },
  keywords: { key: 'keywords', surface: 'place', label: 'Keyword Tags', description: 'Search keyword chips — the composed vocabulary the owner can tune after claiming.', pages: ['entry'] },
  'claim-card': { key: 'claim-card', surface: 'place', label: 'Claim Card', description: 'Owner claim CTA + offer link + share QR.', pages: ['entry', 'about'] },
  'shelf-siblings': { key: 'shelf-siblings', surface: 'place', label: 'Shelf Siblings', description: 'Same-shelf places rail + full-shelf link.', pages: ['entry'] },
  'shelf-slots': { key: 'shelf-slots', surface: 'place', label: 'Shelf Slots Teaser', description: 'Five-item product-slot claim teaser.', pages: ['entry', 'about'] },
  'market-intel': { key: 'market-intel', surface: 'place', label: 'Market Intel Panel', description: 'How-we-found market intelligence panel.', pages: ['entry', 'about'] },
  'claim-inquiry': { key: 'claim-inquiry', surface: 'place', label: 'Claim Inquiry', description: 'Anonymous claim-request form when no claim token exists.', pages: ['entry', 'about'] },
  'gbp-reviews': { key: 'gbp-reviews', surface: 'place', label: 'GBP Reviews', description: 'Google Business Profile reviews.', pages: ['entry'] },
  'curated-reviews': { key: 'curated-reviews', surface: 'place', label: 'Curated Reviews', description: 'Platform-curated public reviews.', pages: ['entry'] },
  'gbp-posts': { key: 'gbp-posts', surface: 'place', label: 'GBP Posts', description: 'Google Business Profile posts.', pages: ['entry'] },
  'gbp-photos': { key: 'gbp-photos', surface: 'place', label: 'GBP Photos', description: 'Google Business Profile photo gallery.', pages: ['entry', 'photos'] },
  'browse-places': { key: 'browse-places', surface: 'place', label: 'Browse Places', description: 'Category/city/shelf browse chips.', pages: ['entry', 'about'] },
  'chain-locations': { key: 'chain-locations', surface: 'place', label: 'Other Locations', description: 'Sibling chain locations strip.', pages: ['entry'] },
  'related-stores': { key: 'related-stores', surface: 'place', label: 'Similar Places', description: 'Related place recommendations.', pages: ['entry'] },
  'last-viewed': { key: 'last-viewed', surface: 'place', label: 'Recently Viewed', description: 'Visitor recently-viewed items.', pages: ['entry'] },
  'suggest-add': { key: 'suggest-add', surface: 'place', label: 'Add/Suggest Business', description: 'Add-a-business and suggest-a-business CTAs.', pages: ['entry'] },
};

export const SECTION_META: Record<SurfaceKey, Record<string, SectionMeta>> = {
  storefront: STOREFRONT_SECTION_META,
  directory: DIRECTORY_SECTION_META,
  place: PLACE_SECTION_META,
};

export const STOREFRONT_EDITABLE_PAGES: { key: PageKey; label: string; anchor?: boolean }[] = [
  { key: 'home', label: 'Storefront', anchor: true },
  { key: 'shop', label: 'Shop' },
  { key: 'about', label: 'About' },
  { key: 'contact', label: 'Contact' },
  { key: 'pickup-delivery', label: 'Pickup & Delivery' },
];

export const DIRECTORY_EDITABLE_PAGES: { key: PageKey; label: string; anchor?: boolean }[] = [
  { key: 'entry', label: 'Listing', anchor: true },
  { key: 'about', label: 'About' },
  { key: 'photos', label: 'Photos' },
  { key: 'reviews', label: 'Reviews' },
];
