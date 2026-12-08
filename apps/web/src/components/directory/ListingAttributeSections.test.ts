import { describe, it, expect } from 'vitest';
import { partitionListingAttributes, attributeSources, platformFromUrl } from './ListingAttributeSections';

const EMPTY = { carried: [], features: [], reportedCarried: [], reportedFeatures: [] };

describe('partitionListingAttributes — owner-confirmed split', () => {
  it('splits owner-confirmed carries keys from owner-confirmed feature keys', () => {
    const { carried, features, reportedFeatures } = partitionListingAttributes([
      { key: 'carries_soursop', label: 'Soursop', ownerConfirmed: true },
      { key: 'accepts_ebt', label: 'EBT', ownerConfirmed: true },
    ]);
    expect(carried.map((a) => a.key)).toEqual(['carries_soursop']);
    expect(features.map((a) => a.key)).toEqual(['accepts_ebt']);
    expect(reportedFeatures).toEqual([]);
  });

  it('treats owner-provenance source platforms as confirmed even without the flag', () => {
    const { features } = partitionListingAttributes([
      { key: 'family_owned', label: 'Family-owned', sourcePlatform: 'owner_intake' },
      { key: 'accepts_credit_cards', label: 'Credit cards', sourcePlatform: 'owner_confirmed' },
    ]);
    expect(features.map((a) => a.key).sort()).toEqual(['accepts_credit_cards', 'family_owned']);
  });

  it('handles missing, non-array, and malformed input', () => {
    expect(partitionListingAttributes(undefined)).toEqual(EMPTY);
    expect(partitionListingAttributes(null)).toEqual(EMPTY);
    expect(partitionListingAttributes('junk')).toEqual(EMPTY);
    expect(partitionListingAttributes([{ noKey: true }, null, 42])).toEqual(EMPTY);
  });
});

describe('partitionListingAttributes — reported evidence', () => {
  it('routes externally-sourced unconfirmed evidence to reported partitions', () => {
    const { reportedCarried, reportedFeatures } = partitionListingAttributes([
      { key: 'accepts_ebt', label: 'EBT', sourcePlatform: 'snap_registry' },
      { key: 'carries_akawi', label: 'Akawi', sourcePlatform: 'review_mining' },
    ]);
    expect(reportedCarried.map((a) => a.key)).toEqual(['carries_akawi']);
    expect(reportedFeatures.map((a) => a.key)).toEqual(['accepts_ebt']);
  });

  it('never renders audit_recommendation or unknown provenance', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'halal_meat', label: 'Halal meat', sourcePlatform: 'audit_recommendation' },
      { key: 'accepts_cash', label: 'Cash', sourcePlatform: 'unknown' },
      { key: 'delivery', label: 'Delivery' },
    ]);
    expect(reportedFeatures).toEqual([]);
  });

  it('suppresses reported aliases when the owner confirmed the canonical key', () => {
    const { features, reportedFeatures } = partitionListingAttributes([
      { key: 'accepts_ebt', label: 'EBT', ownerConfirmed: true },
      { key: 'snap_ebt', label: 'SNAP/EBT accepted', sourcePlatform: 'snap_registry' },
    ]);
    expect(features.map((a) => a.key)).toEqual(['accepts_ebt']);
    expect(reportedFeatures).toEqual([]);
  });

  it('dedupes multiple reported aliases collapsing to the same canonical key', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'snap_ebt', label: 'SNAP/EBT accepted', sourcePlatform: 'snap_registry' },
      { key: 'accepts_ebt', label: 'EBT', sourcePlatform: 'google' },
    ]);
    // Both canonicalize to accepts_ebt — first occurrence wins, one chip total
    expect(reportedFeatures).toHaveLength(1);
    expect(reportedFeatures[0].key).toBe('snap_ebt');
  });

  it('excludes category echoes but keeps genuine features with category-ish suffixes', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'grocery_store', label: 'Grocery store', sourcePlatform: 'google' },
      { key: 'japanese_restaurant', label: 'Japanese restaurant', sourcePlatform: 'google' },
      { key: 'butcher_shop', label: 'Butcher shop', sourcePlatform: 'google' },
      { key: 'food_court', label: 'Food court', sourcePlatform: 'google' },
      { key: 'supermarket', label: 'Supermarket', sourcePlatform: 'google' },
      { key: 'wholesaler', label: 'Wholesaler', sourcePlatform: 'google' },
      { key: 'in_house_restaurant', label: 'Ready-to-eat meals', sourcePlatform: 'google' },
      { key: 'halal_meat', label: 'Halal meat', sourcePlatform: 'zabihah' },
    ]);
    expect(reportedFeatures.map((a) => a.key).sort()).toEqual(['halal_meat', 'in_house_restaurant']);
  });

  it('never renders internal status or platform artifacts regardless of provenance', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'unclaimed_listing', label: 'Unclaimed listing', sourcePlatform: 'google' },
      { key: 'hosted_storefront', label: 'Hosted storefront', sourcePlatform: 'website' },
      { key: 'daily_hours', label: 'Daily hours', sourcePlatform: 'website' },
      { key: 'owner_response', label: 'Owner response', sourcePlatform: 'google' },
      { key: 'whatsapp_contact', label: 'WhatsApp', sourcePlatform: 'website' },
      { key: 'delivery', label: 'Delivery', sourcePlatform: 'google' },
    ]);
    expect(reportedFeatures.map((a) => a.key)).toEqual(['delivery']);
  });

  it('collapses the halal evidence cluster to a single chip per listing', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'halal_meat', label: 'Halal meat', sourcePlatform: 'zabihah' },
      { key: 'zabiha_halal', label: 'Zabiha halal', sourcePlatform: 'website' },
      { key: 'daily_fresh_halal_meat', label: 'Fresh halal meat daily', sourcePlatform: 'own_site' },
      { key: 'halal_meat_arrivals', label: 'Halal meat arrivals', sourcePlatform: 'website' },
    ]);
    expect(reportedFeatures).toHaveLength(1);
  });

  it('collapses ebt phrasing variants to a single chip', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'snap_ebt_authorized', label: 'SNAP/EBT authorized', sourcePlatform: 'snap_registry' },
      { key: 'accepts_snap_ebt', label: 'Accepts SNAP EBT', sourcePlatform: 'google' },
      { key: 'snap_ebt', label: 'SNAP/EBT accepted', sourcePlatform: 'apple_maps' },
    ]);
    expect(reportedFeatures).toHaveLength(1);
  });

  it('collapses wheelchair parking phrasing variants to a single chip', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'wheelchair_accessible_parking_lot', label: 'Accessible parking lot', sourcePlatform: 'google' },
      { key: 'wheelchair_accessible_car_park', label: 'Accessible car park', sourcePlatform: 'apple_maps' },
    ]);
    expect(reportedFeatures).toHaveLength(1);
  });

  it('keeps unmapped genuine attributes visible in reported', () => {
    const { reportedFeatures } = partitionListingAttributes([
      { key: 'moneygram_service', label: 'MoneyGram / phone cards', sourcePlatform: 'website' },
      { key: 'same_day_delivery', label: 'Same-day delivery', sourcePlatform: 'google' },
    ]);
    expect(reportedFeatures).toHaveLength(2);
  });
});

describe('attributeSources', () => {
  it('humanizes and dedupes provenance in order of first appearance', () => {
    const out = attributeSources([
      { key: 'a', sourcePlatform: 'snap_registry' },
      { key: 'b', sourcePlatform: 'google' },
      { key: 'c', sourcePlatform: 'snap_registry' },
    ]);
    expect(out).toBe('snap registry, google');
  });

  it('excludes non-evidence provenance and caps with a remainder count', () => {
    const out = attributeSources([
      { key: 'a', sourcePlatform: 'audit_recommendation' },
      { key: 'b', sourcePlatform: 'google' },
      { key: 'c', sourcePlatform: 'apple_maps' },
      { key: 'd', sourcePlatform: 'website' },
      { key: 'e', sourcePlatform: 'zabihah' },
      { key: 'f', sourcePlatform: 'wheree' },
    ]);
    expect(out).toBe('google, apple maps, website, zabihah +1 more');
  });

  it('returns empty string when nothing attributable', () => {
    expect(attributeSources([{ key: 'a' }])).toBe('');
    expect(attributeSources([])).toBe('');
  });
});

describe('internal pipeline provenance', () => {
  it('relabels prospect_queue evidence from its source URL domain', () => {
    const result = partitionListingAttributes([
      { key: 'nigerian_ghanaian_items', label: 'Nigerian and Ghanaian items', sourcePlatform: 'prospect_queue', sourceUrl: 'https://kb-international-inc.wheree.com/' },
    ]);
    expect(result.reportedFeatures).toHaveLength(1);
    expect(result.reportedFeatures[0].sourcePlatform).toBe('wheree');
  });

  it('hides prospect_queue entries with no checkable URL', () => {
    const result = partitionListingAttributes([
      { key: 'accepts_ebt', label: 'EBT', sourcePlatform: 'prospect_queue' },
      { key: 'halal_meat', label: 'Halal meat', sourcePlatform: 'queue_snapshot', sourceUrl: null },
    ]);
    expect(result.reportedFeatures).toHaveLength(0);
  });

  it('derives registrable domain through subdomains', () => {
    expect(platformFromUrl('https://maps.google.com/x')).toBe('google');
    expect(platformFromUrl('https://www.facebook.com/p')).toBe('facebook');
    expect(platformFromUrl('not-a-url')).toBeNull();
  });

  it('sources line narrates the derived platform, not the pipeline artifact', () => {
    const sources = attributeSources([
      { sourcePlatform: 'wheree' },
    ]);
    expect(sources).toBe('wheree');
    expect(sources).not.toContain('prospect');
  });
});
