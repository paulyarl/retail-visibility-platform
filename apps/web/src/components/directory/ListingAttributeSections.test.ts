import { describe, it, expect } from 'vitest';
import { partitionListingAttributes } from './ListingAttributeSections';

describe('partitionListingAttributes', () => {
  it('splits owner-confirmed carries keys from owner-confirmed feature keys', () => {
    const { carried, features, reported } = partitionListingAttributes([
      { key: 'carries_soursop', label: 'Soursop', ownerConfirmed: true },
      { key: 'accepts_ebt', label: 'EBT', ownerConfirmed: true },
    ]);
    expect(carried.map((a) => a.key)).toEqual(['carries_soursop']);
    expect(features.map((a) => a.key)).toEqual(['accepts_ebt']);
    expect(reported).toEqual([]);
  });

  it('treats owner-provenance source platforms as confirmed even without the flag', () => {
    const { features } = partitionListingAttributes([
      { key: 'family_owned', label: 'Family-owned', sourcePlatform: 'owner_intake' },
      { key: 'accepts_credit_cards', label: 'Credit cards', sourcePlatform: 'owner_confirmed' },
    ]);
    expect(features.map((a) => a.key).sort()).toEqual(['accepts_credit_cards', 'family_owned']);
  });

  it('routes analyst-sourced unconfirmed evidence to reported', () => {
    const { carried, features, reported } = partitionListingAttributes([
      { key: 'accepts_ebt', label: 'EBT', sourcePlatform: 'google', asOf: '2026-01-01' },
      { key: 'carries_akawi', label: 'Akawi', sourcePlatform: 'review_mining' },
    ]);
    expect(carried).toEqual([]);
    expect(features).toEqual([]);
    expect(reported.map((a) => a.key).sort()).toEqual(['accepts_ebt', 'carries_akawi']);
  });

  it('never double-counts an attribute across partitions', () => {
    const attrs = [
      { key: 'accepts_ebt', label: 'EBT', ownerConfirmed: true, sourcePlatform: 'google' },
    ];
    const { features, reported } = partitionListingAttributes(attrs);
    expect(features).toHaveLength(1);
    expect(reported).toHaveLength(0);
  });

  it('handles missing, non-array, and malformed input', () => {
    expect(partitionListingAttributes(undefined)).toEqual({ carried: [], features: [], reported: [] });
    expect(partitionListingAttributes(null)).toEqual({ carried: [], features: [], reported: [] });
    expect(partitionListingAttributes('junk')).toEqual({ carried: [], features: [], reported: [] });
    expect(partitionListingAttributes([{ noKey: true }, null, 42])).toEqual({ carried: [], features: [], reported: [] });
  });
});
