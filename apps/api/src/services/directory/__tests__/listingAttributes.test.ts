/**
 * listingAttributes — the shared sourced-attribute extraction pipeline.
 *
 * Regression guard for the arg-order defect where extractAttributesFromAudits
 * passed (data, platform) into extractAttributesFromAuditData(origin, data) —
 * every corpus extraction returned [] and seeds were never born with chips.
 */

import { describe, it, expect } from 'vitest';
import {
  extractAttributesFromAuditData,
  extractAttributesFromAudits,
  normalizeAttributeEntry,
} from '../listingAttributes';

const GOLD_SCAN = {
  scan_metadata: { scan_date: '2026-10-01' },
  candidates: [
    {
      platform_evaluations: [
        {
          platform: 'google',
          profile_url: 'https://maps.google.com/?cid=biz',
          platform_config: {
            attributes: ['Halal certified', { key: 'women_owned', label: 'Women-owned' }],
          },
        },
      ],
    },
  ],
};

const BA_AUDIT = {
  audit_metadata: { audit_date: '2026-10-02' },
  platforms: {
    yelp: {
      profile_url: 'https://yelp.com/biz/biz',
      attributes: [{ label: 'Takes EBT', source_url: 'https://yelp.com/biz/biz' }],
    },
  },
};

describe('extractAttributesFromAuditData', () => {
  it('mines gold_standard_scan platform_config.attributes', () => {
    const out = extractAttributesFromAuditData('gold_standard_scan', GOLD_SCAN);
    expect(out.map((a) => a.key)).toEqual(['halal_certified', 'women_owned']);
    expect(out[0]).toMatchObject({
      label: 'Halal certified',
      sourcePlatform: 'google',
      sourceUrl: 'https://maps.google.com/?cid=biz',
      asOf: '2026-10-01',
    });
  });

  it('mines business_analysis platforms.<platform>.attributes', () => {
    const out = extractAttributesFromAuditData('business_analysis', BA_AUDIT);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      key: 'takes_ebt',
      sourcePlatform: 'yelp',
      sourceUrl: 'https://yelp.com/biz/biz',
    });
  });
});

describe('extractAttributesFromAudits', () => {
  it('dispatches each audit on its own platform (arg-order regression)', () => {
    const out = extractAttributesFromAudits([
      { platform: 'gold_standard_scan', audit_data: GOLD_SCAN },
      { platform: 'business_analysis', audit_data: BA_AUDIT },
    ]);
    expect(out.map((a) => a.key)).toEqual(['halal_certified', 'women_owned', 'takes_ebt']);
  });

  it('dedupes by key, first (newest) occurrence wins', () => {
    const older = {
      ...GOLD_SCAN,
      candidates: [
        {
          platform_evaluations: [
            {
              platform: 'bing',
              platform_config: { attributes: ['Halal Certified'] },
            },
          ],
        },
      ],
    };
    const out = extractAttributesFromAudits([
      { platform: 'gold_standard_scan', audit_data: GOLD_SCAN },
      { platform: 'gold_standard_scan', audit_data: older },
    ]);
    const halal = out.filter((a) => a.key === 'halal_certified');
    expect(halal).toHaveLength(1);
    expect(halal[0].sourcePlatform).toBe('google');
  });

  it('honors excludeKeys and cap', () => {
    const out = extractAttributesFromAudits(
      [{ platform: 'gold_standard_scan', audit_data: GOLD_SCAN }],
      { excludeKeys: new Set(['halal_certified']), cap: 1 },
    );
    expect(out.map((a) => a.key)).toEqual(['women_owned']);
  });
});

describe('normalizeAttributeEntry', () => {
  it('normalizes bare labels and structured entries', () => {
    expect(normalizeAttributeEntry('Free Wi-Fi', 'prospect_queue')).toMatchObject({
      key: 'free_wi_fi',
      label: 'Free Wi-Fi',
      sourcePlatform: 'prospect_queue',
    });
    expect(
      normalizeAttributeEntry(
        { key: 'Delivery', label: 'Delivery', source_url: 'https://x', as_of: '2026-01-01' },
        'queue_snapshot',
      ),
    ).toMatchObject({ key: 'delivery', sourceUrl: 'https://x', asOf: '2026-01-01' });
    expect(normalizeAttributeEntry('   ', 'prospect_queue')).toBeNull();
    expect(normalizeAttributeEntry({ nope: true }, 'prospect_queue')).toBeNull();
  });
});
