/**
 * PlaceEntryEditorialLayout — store photo gallery gate
 *
 * The seed surface renders the store's own photos (directory_photos) above
 * Location. The gate is `showsGallery`, threaded from the page as
 * `dirEntryOpts?.galleryEnabled ?? true` — the platform-controlled pre-claim
 * default, which a claimed merchant's directory-entry tier config overrides.
 *
 * The real DirectoryPhotoGalleryDisplay returns null during SSR (it loads in a
 * useEffect and bails when it has no photos), so it cannot be observed in a
 * static render. It is replaced here with a sentinel purely so the gate itself
 * is observable — this test asserts the gate, not the gallery's internals.
 */
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MantineProvider } from '@mantine/core';
import { AuthProvider } from '@/contexts/AuthContext';
import { CustomerAuthProvider } from '@/contexts/CustomerAuthContext';
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/components/directory/DirectoryPhotoGalleryDisplay', async () => {
  const React = await import('react');
  return {
    default: () => React.createElement('div', { 'data-testid': 'store-gallery' }),
  };
});

import PlaceEntryEditorialLayout, {
  type PlaceEntryEditorialLayoutProps,
} from './PlaceEntryEditorialLayout';

const baseProps = {
  tenantId: 'tid-test',
  slug: 'arsema-food-mart',
  listing: {
    businessName: 'Arsema Food Mart',
    listingOrigin: 'directory_seed',
    address: '6667 W Washington St',
  },
  businessHours: null,
  hoursStatus: null,
  tenantInfo: null,
  slugForRelated: 'arsema-food-mart',
  dirEntryOpts: null,
  showsHours: false,
  showsMap: false,
  showsLocation: false,
  showsContact: false,
  showsQr: false,
  currentUrl: 'https://example.test/place/arsema-food-mart',
  baseUrl: 'https://example.test',
  fullAddress: '6667 W Washington St, Indianapolis, IN 46241',
};

function renderWith(overrides: Partial<PlaceEntryEditorialLayoutProps>) {
  // Real providers, not mocks. The layout renders Mantine components and the
  // Market Intel / LastViewed children, which need the app's standard context
  // stack in the tree. See AGENTS.md render-test notes.
  return renderToStaticMarkup(
    createElement(
      MantineProvider,
      null,
      createElement(
        AuthProvider,
        null,
        createElement(
          CustomerAuthProvider,
          null,
          createElement(PlaceEntryEditorialLayout, {
            ...baseProps,
            showsGallery: false,
            ...overrides,
          })
        )
      )
    )
  );
}

function render(showsGallery: boolean) {
  return renderWith({ showsGallery });
}

describe('PlaceEntryEditorialLayout — store photo gallery gate', () => {
  it('renders the store gallery when the gate is on', () => {
    expect(render(true)).toContain('data-testid="store-gallery"');
  });

  it('omits the store gallery when the gate is off', () => {
    expect(render(false)).not.toContain('data-testid="store-gallery"');
  });
});

/**
 * Shelf-referrer context (?shelf=). A shopper who clicked a card on the
 * "Grocery Store" shelf sees that shelf name lead the page — the card showed
 * it — with a back link returning to the shelf; the primary category stays
 * reachable via its own browse link. Secondary categories surface as "Also
 * on" chips so every shelf the seed is filed on is visible.
 */
const seedListing = {
  businessName: 'Garaya African Market LLC',
  listingOrigin: 'directory_seed',
  primaryCategory: 'African Grocery Store',
  city: 'Indianapolis',
  state: 'IN',
};

const groceryShelfReferrer = {
  surface: 'place_category' as const,
  label: 'Grocery Store',
  href: '/place/category/grocery-store?city=Indianapolis&state=IN',
  categoryLabel: 'Grocery Store',
};

describe('PlaceEntryEditorialLayout — shelf referrer context', () => {
  it('leads with the referring shelf category and links back to the shelf', () => {
    const html = renderWith({ listing: seedListing, referrerShelf: groceryShelfReferrer });
    expect(html).toContain('Back to Grocery Store');
    expect(html).toContain('/place/category/grocery-store?city=Indianapolis&amp;state=IN');
    // The subtitle shows the shelf the shopper browsed from, not the primary.
    expect(html).toContain('Grocery Store');
    // The primary stays reachable as its own browse chip — on the /place
    // shelf graph, not the parallel /directory graph (P0-4). Browse chips
    // live in the right rail under Store Hours (explorables are secondary
    // post-content navigation, never hero material).
    expect(html).toContain('Browse');
    expect(html).toContain('/place/category/african-grocery-store');
  });

  it('falls back to the directory back link and primary subtitle without a referrer', () => {
    const html = renderWith({ listing: seedListing });
    expect(html).toContain('Back to Directory');
    expect(html).toContain('African Grocery Store');
  });

  it('keeps the primary subtitle for a non-category referrer', () => {
    const html = renderWith({
      listing: seedListing,
      referrerShelf: {
        surface: 'place_city',
        label: 'Indianapolis, IN',
        href: '/place/city/indianapolis-in',
        categoryLabel: null,
      },
    });
    expect(html).toContain('Back to Indianapolis, IN');
    expect(html).toContain('>African Grocery Store</p>');
  });

  it('renders secondary categories as "Also on" shelf chips', () => {
    const html = renderWith({
      listing: seedListing,
      secondaryShelves: [
        { label: 'Grocery Store', href: '/place/category/grocery-store?city=Indianapolis&state=IN' },
        { label: 'Halal Meat Market', href: null },
      ],
    });
    expect(html).toContain('Also on');
    expect(html).toContain('/place/category/grocery-store?city=Indianapolis&amp;state=IN');
    // A label with no live shelf renders as plain text — awareness without a
    // dead-end link.
    expect(html).toContain('Halal Meat Market');
  });
});

/**
 * Shelf-siblings rail (SHELF_TRAFFIC_GROWTH_SPEC P1). Same-shelf seeds render
 * as onward links before the owner-facing funnel; links keep the shopper's
 * `?shelf=` context and mark `source=related` so the rail is measurable as its
 * own entry source.
 */
const siblingPlaces = {
  shelfSlug: 'african-grocery-store',
  shelfLabel: 'African Grocery Store',
  cityScoped: true,
  places: [
    {
      id: 'listing-9',
      slug: 'garaya-african-market',
      tenantId: 'tid-9',
      businessName: 'Garaya African Market',
      address: '123 Main St',
      city: 'Indianapolis',
      state: 'IN',
      zipCode: null,
      phone: '317-555-0100',
      latitude: null,
      longitude: null,
      logoUrl: null,
      description: null,
      snapEbtReported: false,
      snapEbtSource: null,
      deliveryOffered: false,
      pickupOffered: false,
      publicDisclaimer: null,
      category: 'African Grocery Store',
      categorySlug: 'african-grocery-store',
      iconEmoji: null,
      claimToken: null,
    },
  ],
};

describe('PlaceEntryEditorialLayout — shelf siblings rail', () => {
  it('renders same-shelf seeds ahead of the owner funnel with attributed links', () => {
    const html = renderWith({ listing: seedListing, shelfSiblings: siblingPlaces });
    // Pluralized shelf label per copy row C-20.
    expect(html).toContain('More African Grocery Stores in Indianapolis');
    expect(html).toContain('Garaya African Market');
    expect(html).toContain('/place/garaya-african-market?shelf=place%2Fcategory%2Fafrican-grocery-store&amp;source=related');
    expect(html).toContain('/place/category/african-grocery-store?city=Indianapolis&amp;state=IN');
    // The rail precedes the consolidated owner block (P1-4 ordering); the
    // separate full-width 5-slot band is folded into the owner block as a
    // collapsed example, so its old band heading no longer renders.
    expect(html.indexOf('More African Grocery Stores')).toBeLessThan(
      html.indexOf('Own this business?'),
    );
    expect(html).not.toContain('Add your five most-requested items');
  });

  it('renders nothing without sibling data', () => {
    const html = renderWith({ listing: seedListing });
    expect(html).not.toContain('full shelf');
  });
});

describe('PlaceEntryEditorialLayout — carried-product attribution', () => {
  it('renders owner-confirmed attributes as confirmed and sourced evidence as reported', () => {
    const html = renderWith({
      listing: {
        ...seedListing,
        attributes: [
          { key: 'carries_dried_fish_seafood', label: 'Dried fish & seafood', ownerConfirmed: true },
          { key: 'carries_huel', label: 'Huel', sourcePlatform: 'owner_intake' },
          { key: 'carries_stonewall_kitchen', label: 'Stonewall Kitchen products', sourcePlatform: 'google' },
          { key: 'accepts_cash', label: 'Cash', ownerConfirmed: true },
        ],
      },
    });
    expect(html).toContain('Known to carry');
    expect(html).toContain('not live inventory or stock status');
    expect(html).toContain('Dried fish &amp; seafood');
    expect(html).toContain('Huel');
    // Non-product owner-confirmed attributes render in their own group.
    expect(html).toContain('Store features');
    expect(html).toContain('>Cash</span>');
    // Sourced-but-unconfirmed evidence is no longer hidden — it renders in the
    // weaker reported sections with honest framing, never under owner voice.
    expect(html).toContain('Reported to carry');
    expect(html).toContain('Stonewall Kitchen products');
    expect(html).toContain('not yet confirmed by the owner');
    // The reported section closes with the claim-and-correct hook.
    expect(html).toContain('Confirm or correct what');
  });
});

/**
 * Store Status fallback — a seed with no hours anywhere (tenant record,
 * listing blob, profile) keeps the sidebar slot instead of dropping it, and
 * the slot carries the same "unlisted" state the cards show plus the claim
 * hook: claiming is how the owner turns this panel on.
 */
describe('PlaceEntryEditorialLayout — store status fallback', () => {
  it('renders the unlisted state and claim hook when hours are missing', () => {
    const html = renderWith({ listing: seedListing, showsHours: true, businessHours: null });
    // One heading per copy row C-7 — no separate "Store Status" plaque.
    expect(html).toContain('Store Hours');
    expect(html).not.toContain('Store Status');
    expect(html).toContain('Hours not listed yet');
    // One consistent claim label across the page's inline hooks (P0-3) —
    // pinned on the hours-specific hook text so the owner block's own CTA
    // can't satisfy the assertion.
    expect(html).toContain('Claim your free listing');
    expect(html).toContain('to add your hours');
    expect(html).toContain('#claim-inquiry');
  });

  it('renders the weekly grid instead when hours exist', () => {
    const html = renderWith({
      listing: seedListing,
      showsHours: true,
      businessHours: { periods: [{ day: 'MONDAY', open: '09:00', close: '17:00' }] },
    });
    expect(html).toContain('Store Hours');
    // No hours hook when the weekly grid renders (the owner block's own CTA
    // still appears — pin the hook-specific text instead).
    expect(html).not.toContain('to add your hours');
  });

  it('omits the slot entirely when the hours flag is off', () => {
    const html = renderWith({ listing: seedListing, showsHours: false, businessHours: null });
    expect(html).not.toContain('Store Status');
  });
});
