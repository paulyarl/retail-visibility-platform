import { describe, it, expect } from 'vitest';
import {
  fulfillmentFromListing,
  hasColumnFacts,
  mergeColumnFacts,
} from './attribute-column-facts';
import { partitionListingAttributes } from '@/components/directory/ListingAttributeSections';

describe('fulfillmentFromListing', () => {
  it('normalizes a consolidated listing payload', () => {
    const f = fulfillmentFromListing({
      deliveryOffered: true,
      pickupOffered: false,
      fulfillmentAsOf: '2026-01-15T10:00:00Z',
      fulfillmentSource: 'audit_channel_scan',
      fulfillmentSourceName: 'owned_site',
      snapEbtReported: true,
      snapEbtSource: 'snap_retailer_list',
    });
    expect(f.deliveryOffered).toBe(true);
    expect(f.pickupOffered).toBe(false);
    expect(f.snapEbtReported).toBe(true);
    expect(f.fulfillmentSourceName).toBe('owned_site');
  });

  it('collapses non-true column values to false and tolerates junk input', () => {
    expect(fulfillmentFromListing(null)).toEqual({});
    const f = fulfillmentFromListing({ deliveryOffered: null, snapEbtReported: 'yes' });
    expect(f.deliveryOffered).toBe(false);
    expect(f.snapEbtReported).toBe(false);
  });
});

describe('hasColumnFacts', () => {
  it('is true only when a positive determination exists', () => {
    expect(hasColumnFacts(undefined)).toBe(false);
    expect(hasColumnFacts({})).toBe(false);
    expect(hasColumnFacts({ deliveryOffered: false, pickupOffered: false })).toBe(false);
    expect(hasColumnFacts({ deliveryOffered: true })).toBe(true);
    expect(hasColumnFacts({ snapEbtReported: true })).toBe(true);
  });
});

describe('mergeColumnFacts — synthesis', () => {
  const AUDIT = {
    deliveryOffered: true,
    pickupOffered: true,
    fulfillmentAsOf: '2026-01-15T10:00:00Z',
    fulfillmentSource: 'audit_channel_scan',
    fulfillmentSourceName: 'owned_site',
  };

  it('synthesizes entries for positive columns and leaves the input untouched', () => {
    const input: any[] = [];
    const out = mergeColumnFacts(input, { ...AUDIT, snapEbtReported: true, snapEbtSource: 'snap_retailer_list' });
    expect(input).toHaveLength(0);
    expect(out.map((a) => a.key).sort()).toEqual(['accepts_ebt', 'offers_delivery', 'offers_pickup']);
  });

  it('returns the array unchanged when facts are null or all negative', () => {
    const attrs = [{ key: 'accepts_cash', label: 'Cash', ownerConfirmed: true }];
    expect(mergeColumnFacts(attrs, null)).toEqual(attrs);
    expect(mergeColumnFacts(attrs, { deliveryOffered: false, pickupOffered: false, snapEbtReported: false })).toEqual(attrs);
  });

  it('truncates ISO timestamps to a date for the evidence tooltip', () => {
    const out = mergeColumnFacts([], AUDIT);
    expect(out.find((a) => a.key === 'offers_delivery')?.asOf).toBe('2026-01-15');
  });
});

describe('mergeColumnFacts — lane placement through the partition', () => {
  it('audit-sourced facts land in reported features with the observed surface as provenance', () => {
    const merged = mergeColumnFacts([], {
      deliveryOffered: true,
      fulfillmentSource: 'audit_channel_scan',
      fulfillmentSourceName: 'owned_site',
    });
    const { features, reportedFeatures } = partitionListingAttributes(merged);
    expect(features).toEqual([]);
    expect(reportedFeatures).toHaveLength(1);
    expect(reportedFeatures[0].sourcePlatform).toBe('owned_site');
    expect(reportedFeatures[0].label).toBe('Delivery');
  });

  it('owner-confirmed facts land in the owner features lane', () => {
    const merged = mergeColumnFacts([], {
      deliveryOffered: true,
      fulfillmentSource: 'owner_confirmed',
      snapEbtReported: true,
      snapEbtSource: 'owner_confirmed',
    });
    const { features, reportedFeatures } = partitionListingAttributes(merged);
    expect(features.map((a) => a.key).sort()).toEqual(['accepts_ebt', 'offers_delivery']);
    expect(reportedFeatures).toEqual([]);
  });

  it('ops_review reads as reported, not owner voice', () => {
    const merged = mergeColumnFacts([], {
      pickupOffered: true,
      fulfillmentSource: 'ops_review',
      fulfillmentSourceName: null,
    });
    const { reportedFeatures } = partitionListingAttributes(merged);
    expect(reportedFeatures[0].sourcePlatform).toBe('ops_review');
  });
});

describe('mergeColumnFacts — dedupe vs existing chips', () => {
  it('a stored chip covering the fact suppresses the synthesized entry', () => {
    const merged = mergeColumnFacts(
      [{ key: 'accepts_ebt', label: 'EBT', ownerConfirmed: true }],
      { snapEbtReported: true, snapEbtSource: 'snap_retailer_list' },
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].key).toBe('accepts_ebt');
  });

  it('family spellings dedupe — a curbside chip covers the pickup column', () => {
    const merged = mergeColumnFacts(
      [{ key: 'curbside_pickup', label: 'Curbside pickup', sourcePlatform: 'google' }],
      { pickupOffered: true, fulfillmentSource: 'audit_channel_scan', fulfillmentSourceName: 'owned_site' },
    );
    expect(merged).toHaveLength(1);
    const { reportedFeatures } = partitionListingAttributes(merged);
    expect(reportedFeatures).toHaveLength(1);
    expect(reportedFeatures[0].key).toBe('curbside_pickup');
  });

  it('label-only collisions dedupe — an existing "Delivery" chip covers the column', () => {
    const merged = mergeColumnFacts(
      [{ key: 'x_store_feat_9', label: 'Delivery', sourcePlatform: 'yelp' }],
      { deliveryOffered: true, fulfillmentSource: 'audit_channel_scan' },
    );
    expect(merged).toHaveLength(1);
  });

  it('non-covering attributes do not suppress synthesis', () => {
    const merged = mergeColumnFacts(
      [{ key: 'accepts_credit_cards', label: 'Credit cards', ownerConfirmed: true }],
      { deliveryOffered: true, fulfillmentSource: 'audit_channel_scan' },
    );
    expect(merged).toHaveLength(2);
  });
});
