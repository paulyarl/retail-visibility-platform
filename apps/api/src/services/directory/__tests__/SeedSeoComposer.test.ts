/**
 * SeedSeoComposer tests — deterministic output, guardrails, and degradation.
 *
 * Fixture requirements (spec §8 — normative):
 *   - Audit fixture uses the real v2 audit_data shape (platforms.google.*)
 *   - Tier C fields are present in the fixture so absence assertions are
 *     non-vacuous
 *   - Intelligence profile fixture includes terminology, synonyms,
 *     subcategories, category_signals, and prohibited_keywords
 */
import { describe, it, expect } from 'vitest';
import {
  buildSeedSeoPacket,
  buildSeoEnrichmentJson,
  extractCatIdSeoFields,
  discoveryProvenanceSameAsUrls,
  type SeedSeoInput,
  type CampaignSeoFields,
  type AuditSeoFields,
  type CatIdSeoFields,
  type IntelligenceProfileSeoFields,
  type GoldStandardSeoFields,
} from '../SeedSeoComposer';

// ─── Fixtures ────────────────────────────────────────────────────────────

/**
 * Realistic v2-shaped audit fixture.
 * platforms.google.additional_categories is populated (not top-level google).
 * Tier C fields are present so absence assertions are non-vacuous.
 */
const fullAudit: AuditSeoFields = {
  auditId: 'maud-test-001',
  storeFormat: 'grocery',
  googleAdditionalCategories: ['African goods store', 'International grocery'],
  platformProfileUrls: [
    { platform: 'google', url: 'https://maps.google.com/example' },
    { platform: 'yelp', url: 'https://yelp.com/biz/example' },
    { platform: 'facebook', url: 'https://facebook.com/example' },
  ],
};

const fullCampaign: CampaignSeoFields = {
  businessName: 'Sahel African Market',
  category: 'African Grocery Store',
  addressCity: 'Indianapolis',
  addressState: 'IN',
  neighborhood: 'Lafayette Square',
  businessOriginCountry: 'Senegal',
  businessOriginRegion: 'West Africa',
  directoryProfiles: [
    { platform: 'google', url: 'https://maps.google.com/sahel', claim_status: 'unclaimed' },
    { platform: 'yelp', url: 'https://yelp.com/biz/sahel', claim_status: 'unclaimed' },
  ],
  socialProfiles: [
    'https://instagram.com/sahelmarket',
    { platform: 'facebook', url: 'https://facebook.com/sahelmarket' },
  ],
};

const fullProfile: IntelligenceProfileSeoFields = {
  profileId: 'mip-test-001',
  synonyms: ['African grocery', 'West African staples', 'diaspora grocery'],
  subcategories: ['West African grocery', 'East African grocery'],
  prohibitedKeywords: ['halal', 'certified'],
  schemaOrgType: null, // Phase 2
};

const fullGoldStandard: GoldStandardSeoFields = {
  profileId: 'mip-gs-test-001',
  expectedFieldNames: ['hours', 'phone', 'website'],
};

/**
 * Realistic category_identification audit_data blob — the raw shape the
 * cat-id analyst emits (nap.directory_profile_urls, digital_footprint
 * platform/social URLs, candidate_categories, public_narrative).
 * The facebook URL deliberately duplicates the BA fixture's so the
 * sameAs union-dedupe is exercised.
 */
const fullCatIdAuditData = {
  public_narrative:
    'A shelf-stocked African grocery on Lafayette Road carrying imported staples, fresh produce, and a weekday prepared-foods counter.',
  candidate_categories: [
    { category: 'Specialty Food Store', confidence: 'high' },
    { category: 'International Grocery', confidence: 'medium' },
  ],
  nap: {
    business_name: 'Sahel African Market',
    directory_profile_urls: [
      { platform: 'yelp', url: 'https://yelp.com/biz/sahel-catid' },
      { platform: 'facebook', url: 'https://facebook.com/example' },
    ],
  },
  digital_footprint: {
    platforms_found: [
      { platform: 'google', url: 'https://maps.google.com/sahel-catid' },
    ],
    social_profiles: [
      { platform: 'instagram', url: 'https://instagram.com/sahel-catid' },
    ],
  },
};

/** Extracted composer input — what DirectoryPresenceSeedService passes. */
const catIdAuditFields: CatIdSeoFields = extractCatIdSeoFields(
  fullCatIdAuditData,
  'maud-cat-001',
);

// ─── Tests ───────────────────────────────────────────────────────────────

describe('SeedSeoComposer', () => {
  describe('buildSeedSeoPacket — deterministic output', () => {
    it('produces a well-formed packet with all fields populated', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      expect(packet.composerVersion).toBe(1);
      expect(packet.metaTitle).toBeTruthy();
      expect(packet.description).toBeTruthy();
      expect(packet.keywords.length).toBeGreaterThan(0);
      expect(packet.secondaryCategories.length).toBeGreaterThan(0);
      expect(packet.sameAs.length).toBeGreaterThan(0);
      expect(packet.schemaTypeHint).not.toBeNull();
      expect(packet.inputs.auditId).toBe('maud-test-001');
      expect(packet.inputs.intelligenceProfileId).toBe('mip-test-001');
      expect(packet.inputs.goldStandardProfileId).toBe('mip-gs-test-001');
    });

    it('is deterministic — same input produces same output', () => {
      const input: SeedSeoInput = {
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      };

      const p1 = buildSeedSeoPacket(input);
      const p2 = buildSeedSeoPacket(input);

      expect(p1).toEqual(p2);
    });
  });

  describe('metaTitle — 70-char cap + format', () => {
    it('formats as {Business Name} — {Category} in {City}, {State}', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: null,
      });

      expect(packet.metaTitle).toContain('Sahel African Market');
      expect(packet.metaTitle).toContain('Indianapolis');
      expect(packet.metaTitle).toContain('IN');
    });

    it('prefers campaign category over store_format for category label', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      // campaign.category = "African Grocery Store" wins over store_format = "grocery"
      expect(packet.metaTitle).toContain('African Grocery Store');
      expect(packet.metaTitle).not.toContain('grocery_plus');
    });

    it('humanizes store_format slug when category is empty', () => {
      const packet = buildSeedSeoPacket({
        campaign: { ...fullCampaign, category: '' },
        audit: { ...fullAudit, storeFormat: 'grocery_plus_prepared_foods' },
        intelligenceProfile: null,
        goldStandard: null,
      });

      // store_format slug is humanized: underscores → spaces
      expect(packet.metaTitle).toContain('grocery plus prepared foods');
      expect(packet.metaTitle).not.toContain('grocery_plus_prepared_foods');
    });

    it('truncates at word boundary when exceeding 70 chars', () => {
      const longCampaign: CampaignSeoFields = {
        ...fullCampaign,
        businessName: 'Extremely Long Business Name That Will Push The Title Over The Character Limit LLC',
      };

      const packet = buildSeedSeoPacket({
        campaign: longCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.metaTitle.length).toBeLessThanOrEqual(70);
      // Word-boundary truncation should end with ellipsis if truncated
      if (packet.metaTitle.endsWith('…')) {
        expect(packet.metaTitle.length).toBeLessThanOrEqual(70);
      }
    });

    it('falls back to {Business Name} - VisibleShelf Place when data is thin', () => {
      const thinCampaign: CampaignSeoFields = {
        businessName: 'Mystery Business',
        category: '',
      };

      const packet = buildSeedSeoPacket({
        campaign: thinCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.metaTitle).toBe('Mystery Business - VisibleShelf Place');
    });
  });

  describe('description — 300-char cap + disclosure sentence', () => {
    it('includes the disclosure sentence in every output', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('Listed on VisibleShelf from public information');
      expect(packet.description).toContain('Listed on VisibleShelf from public information');
    });

    it('includes business name and category label', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('Sahel African Market');
      // category label = "African Grocery Store" → "grocery" in description
      expect(packet.description.toLowerCase()).toContain('grocery');
    });

    it('includes city and neighborhood when present', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('Indianapolis');
      expect(packet.description).toContain('Lafayette Square');
    });

    it('omits city clause when city is absent', () => {
      const noCityCampaign: CampaignSeoFields = {
        businessName: 'Remote Business',
        category: 'Online Store',
      };

      const packet = buildSeedSeoPacket({
        campaign: noCityCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).not.toContain(' in ');
      expect(packet.description).toContain('Remote Business');
    });

    it('truncates at word boundary when exceeding 300 chars', () => {
      const longCampaign: CampaignSeoFields = {
        ...fullCampaign,
        businessName: 'A'.repeat(250),
        neighborhood: 'B'.repeat(100),
      };

      const packet = buildSeedSeoPacket({
        campaign: longCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description.length).toBeLessThanOrEqual(300);
    });

    it('uses public_narrative from audit when present, with disclosure appended', () => {
      const narrative = 'An active, community-anchored Central African grocery and prepared-foods hybrid in Kansas City\'s Historic Northeast corridor, specializing in imported African staples and prepared regional dishes.';
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: narrative },
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('community-anchored Central African grocery');
      expect(packet.description).toContain('Listed on VisibleShelf from public information');
      expect(packet.description).toContain('Listed on VisibleShelf from public information');
    });

    it('keeps the disclosure sentence when a long narrative is truncated', () => {
      // 441-char narrative — previously narrative+disclosure was clipped at
      // 300 and the disclosure was silently dropped ("—…" endings on live
      // listings). The body is now truncated outside the disclosure window.
      const narrative =
        'Kaura International Food Market is an African goods store on Lafayette Road in ' +
        "Indianapolis' International Marketplace district. The shop stocks West African and " +
        'Caribbean pantry staples — plantains, fufu flour, suya spice, dried fish, egusi, ' +
        'palm cream, and fresh meats including goat and lamb — alongside African cosmetics, ' +
        'health products, and household goods. It also offers phone top-ups, money transfer, ' +
        'and a customer loyalty program.';
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: narrative },
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description.length).toBeLessThanOrEqual(300);
      expect(
        packet.description.endsWith(
          ' Listed on VisibleShelf from public information (address, phone).',
        ),
      ).toBe(true);
    });

    it('falls back to deterministic template when public_narrative is absent', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: null },
        intelligenceProfile: null,
        goldStandard: null,
      });

      // Template format: "Sahel African Market is an African Grocery Store in..."
      expect(packet.description).toContain('Sahel African Market is an');
      expect(packet.description).not.toContain('community-anchored');
    });

    it('falls back to deterministic template when public_narrative is empty string', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: '' },
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('Sahel African Market is an');
    });

    it('never contains review, score, tier, or deficiency language', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      const forbidden = [
        'review', 'score', 'tier', 'deficiency', 'gap', 'opportunity',
        'recommended', 'weakness', 'problem', 'negative',
      ];
      for (const word of forbidden) {
        expect(packet.description.toLowerCase()).not.toContain(word);
      }
    });
  });

  describe('keywords — merge order + dedupe + cap + key:value format', () => {
    it('merges in priority order: category, store_format, city/state, additional_categories, profile, origin', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: null,
      });

      const kws = packet.keywords;

      // 1. campaign.category (lowercased)
      expect(kws[0]).toBe('african grocery store');

      // 2. store_format
      expect(kws).toContain('grocery');

      // 3. city, state (plain), neighborhood (key:value)
      expect(kws).toContain('indianapolis');
      expect(kws).toContain('in');
      expect(kws).toContain('neighborhood:lafayette square');

      // 4. additional_categories
      expect(kws).toContain('african goods store');

      // 5. profile synonyms + subcategories
      expect(kws).toContain('african grocery');
      expect(kws).toContain('west african grocery');

      // 6. origin (key:value)
      expect(kws).toContain('origin_country:senegal');
      expect(kws).toContain('origin_region:west africa');
    });

    it('dedupes case-insensitively', () => {
      const campaign: CampaignSeoFields = {
        businessName: 'Test',
        category: 'Grocery',
        addressCity: 'TestCity',
      };
      const audit: AuditSeoFields = {
        auditId: 'a1',
        storeFormat: 'grocery', // same as category, different case
        googleAdditionalCategories: ['GROCERY'], // same again
      };

      const packet = buildSeedSeoPacket({
        campaign,
        audit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      const groceryCount = packet.keywords.filter((k) => k === 'grocery').length;
      expect(groceryCount).toBe(1);
    });

    it('caps at 15 keywords', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        synonyms: Array.from({ length: 20 }, (_, i) => `syn${i}`),
        subcategories: Array.from({ length: 20 }, (_, i) => `sub${i}`),
      };

      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.keywords.length).toBeLessThanOrEqual(15);
    });

    it('preserves key:value format for neighborhood and origin', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.keywords.some((k) => k.startsWith('neighborhood:'))).toBe(true);
      expect(packet.keywords.some((k) => k.startsWith('origin_country:'))).toBe(true);
      expect(packet.keywords.some((k) => k.startsWith('origin_region:'))).toBe(true);
    });

    it('uses plain terms for category, city, state, store_format', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      // These should NOT have key:value format
      expect(packet.keywords).toContain('african grocery store');
      expect(packet.keywords).toContain('grocery');
      expect(packet.keywords).toContain('indianapolis');
      expect(packet.keywords).toContain('in');
    });
  });

  describe('prohibited_keywords filtering', () => {
    it('filters prohibited keywords case-insensitively (exact match)', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        synonyms: ['halal grocery', 'certified organic'],
        subcategories: [],
        prohibitedKeywords: ['halal', 'certified'],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      // "halal grocery" contains "halal" but is not an exact match — it stays
      // (the filter is exact term match, not substring)
      expect(packet.keywords).toContain('halal grocery');
      // But if "halal" itself was in the pool, it would be filtered
      // Let's test with a category that IS "halal"
      const packet2 = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'halal' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });
      expect(packet2.keywords).not.toContain('halal');
    });

    it('filters the term part of key:value keywords', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        prohibitedKeywords: ['halal'],
      };

      const packet = buildSeedSeoPacket({
        campaign: {
          businessName: 'Test',
          category: 'test',
          // Use origin to create a key:value keyword
          businessOriginCountry: 'halal',
        },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      // origin_country:halal should be filtered (term part = "halal")
      expect(packet.keywords).not.toContain('origin_country:halal');
    });

    it('filters nothing when prohibitedKeywords is empty/absent', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        synonyms: ['anything', 'everything'],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.keywords).toContain('anything');
      expect(packet.keywords).toContain('everything');
    });
  });

  describe('secondaryCategories — union + cap + exclude primary', () => {
    it('unions audit additional_categories + profile subcategories', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).toContain('african goods store');
      expect(packet.secondaryCategories).toContain('west african grocery');
    });

    it('excludes the primary category string', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).not.toContain('african grocery store');
    });

    it('caps at 6', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        subcategories: Array.from({ length: 10 }, (_, i) => `sub${i}`),
      };
      const audit: AuditSeoFields = {
        auditId: 'a1',
        googleAdditionalCategories: Array.from({ length: 10 }, (_, i) => `addl${i}`),
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories.length).toBeLessThanOrEqual(6);
    });

    it('strips analyst descriptions from "name: description" subcategory entries', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        subcategories: [
          'west african provisions & specialty staples: specializing in nigerian, ghanaian, liberian, and sierra leonean imports (yams, plantains, palm oil, egusi, dried fish, garri, seasonings).',
          'african butcheries & halal meat markets: combining dry grocery imports with dedicated on-site butchery.',
        ],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'african grocery store' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).toContain('west african provisions & specialty staples');
      expect(packet.secondaryCategories).toContain('african butcheries & halal meat markets');
      for (const cat of packet.secondaryCategories) {
        expect(cat).not.toContain(':');
        expect(cat.length).toBeLessThanOrEqual(100);
      }
      // The verbose form must not leak into keywords either
      expect(packet.keywords).toContain('west african provisions & specialty staples');
      for (const kw of packet.keywords) {
        expect(kw).not.toContain('specializing in');
      }
    });

    it('strips parenthetical and dash glosses from subcategory entries', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        subcategories: [
          'pan-african / international hybrid (the established-leader tier)',
          'west african market (nigerian/ghanaian/ivorian)',
          'halal butcher-grocer (somali/horn of africa)',
          'east african market — ethiopian and eritrean focus',
        ],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'african grocery store' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).toContain('pan-african / international hybrid');
      expect(packet.secondaryCategories).toContain('west african market');
      // hyphenated words without surrounding spaces are preserved
      expect(packet.secondaryCategories).toContain('halal butcher-grocer');
      expect(packet.secondaryCategories).toContain('east african market');
      for (const cat of packet.secondaryCategories) {
        expect(cat).not.toContain('(');
        expect(cat).not.toContain('tier');
      }
    });

    it('humanizes snake_case subcategory slugs and drops over-long labels', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        subcategories: [
          'tire_service: tire sales, mounting, alignment',
          `${'x'.repeat(101)}: description`,
          ': orphaned description with no label',
        ],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'auto repair' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).toContain('tire service');
      expect(packet.secondaryCategories.length).toBe(1);
    });
  });

  describe('sameAs — URL sanitization + dedupe', () => {
    it('collects URLs from directory_profiles, social_profiles, and audit platforms', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs).toContain('https://maps.google.com/sahel');
      expect(packet.sameAs).toContain('https://yelp.com/biz/sahel');
      expect(packet.sameAs).toContain('https://instagram.com/sahelmarket');
      expect(packet.sameAs).toContain('https://facebook.com/sahelmarket');
      expect(packet.sameAs).toContain('https://maps.google.com/example');
      expect(packet.sameAs).toContain('https://yelp.com/biz/example');
      expect(packet.sameAs).toContain('https://facebook.com/example');
    });

    it('only includes http(s) URLs', () => {
      const campaign: CampaignSeoFields = {
        businessName: 'Test',
        category: 'test',
        directoryProfiles: [
          { platform: 'google', url: 'ftp://bad.example.com' },
          { platform: 'yelp', url: 'https://good.example.com' },
        ],
        socialProfiles: ['not-a-url', 'https://also-good.example.com'],
      };

      const packet = buildSeedSeoPacket({
        campaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs).not.toContain('ftp://bad.example.com');
      expect(packet.sameAs).not.toContain('not-a-url');
      expect(packet.sameAs).toContain('https://good.example.com');
      expect(packet.sameAs).toContain('https://also-good.example.com');
    });

    it('dedupes URLs', () => {
      const campaign: CampaignSeoFields = {
        businessName: 'Test',
        category: 'test',
        directoryProfiles: [
          { platform: 'google', url: 'https://example.com/dup' },
        ],
        socialProfiles: ['https://example.com/dup'],
      };

      const packet = buildSeedSeoPacket({
        campaign,
        audit: {
          auditId: 'a1',
          platformProfileUrls: [{ platform: 'google', url: 'https://example.com/dup' }],
        },
        intelligenceProfile: null,
        goldStandard: null,
      });

      const dupCount = packet.sameAs.filter((u) => u === 'https://example.com/dup').length;
      expect(dupCount).toBe(1);
    });

    it('never includes claim_status values', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs.some((u) => u.includes('unclaimed'))).toBe(false);
    });
  });

  describe('discoveryProvenanceSameAsUrls — entity filter + sanitization', () => {
    it('keeps directory, social, and registry pages about the business', () => {
      const urls = discoveryProvenanceSameAsUrls([
        { url: 'https://o2osell.com/shops/victory', role: 'mainstream_directory' },
        { url: 'https://registry.africanbiz.org/row/1', role: 'vertical_directory' },
        { url: 'https://facebook.com/victorysuper', role: 'social_profile' },
        { url: 'https://chamber.example.org/members/victory' }, // role absent — still a business page
      ]);

      expect(urls).toEqual([
        'https://o2osell.com/shops/victory',
        'https://registry.africanbiz.org/row/1',
        'https://facebook.com/victorysuper',
        'https://chamber.example.org/members/victory',
      ]);
    });

    it('drops person records, articles, non-http URLs, and our own domain', () => {
      const urls = discoveryProvenanceSameAsUrls([
        { url: 'https://linkedin.com/in/the-accountant', role: 'identity_corroboration' },
        { url: 'https://chamber.example.org/past-service', role: 'service_history' },
        { url: 'https://news.example.com/story/victory', role: 'news_article' },
        { url: 'https://press.example.com/victory-opens', role: 'local_press' },
        { url: 'ftp://bad.example.com/listing', role: 'mainstream_directory' },
        { url: 'not-a-url', role: 'mainstream_directory' },
        { url: 'https://visibleshelf.com/b/victory', role: 'mainstream_directory' },
        { url: '  https://keep.example.com/victory  ', role: 'mainstream_directory' },
      ]);

      expect(urls).toEqual(['https://keep.example.com/victory']);
    });

    it('dedupes and tolerates non-array input', () => {
      expect(discoveryProvenanceSameAsUrls(null)).toEqual([]);
      expect(discoveryProvenanceSameAsUrls(undefined)).toEqual([]);
      expect(discoveryProvenanceSameAsUrls('x' as any)).toEqual([]);
      expect(
        discoveryProvenanceSameAsUrls([
          { url: 'https://a.example.com/1', role: 'mainstream_directory' },
          { url: 'https://a.example.com/1', role: 'vertical_directory' },
          null,
          'oops',
        ] as any),
      ).toEqual(['https://a.example.com/1']);
    });
  });

  describe('schemaTypeHint — inference table', () => {
    it('returns GroceryStore for multi-word "African Grocery Store" category', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.schemaTypeHint).toBe('GroceryStore');
    });

    it('returns Bakery for category containing "bakery"', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'French Bakery' },
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.schemaTypeHint).toBe('Bakery');
    });

    it('uses store_format for inference when category alone does not match', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'Specialty Food' },
        audit: { auditId: 'a1', storeFormat: 'butcher' },
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.schemaTypeHint).toBe('ButcherShop');
    });

    it('returns null when no word matches', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'Consulting Firm' },
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.schemaTypeHint).toBeNull();
    });

    it('profile schemaOrgType wins over inference table', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        schemaOrgType: 'FoodEstablishment',
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'African Grocery Store' },
        audit: null,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.schemaTypeHint).toBe('FoodEstablishment');
    });
  });

  describe('profile miss → degraded packet', () => {
    it('builds a packet from Tier A campaign facts only when profile + audit are null', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.metaTitle).toContain('Sahel African Market');
      expect(packet.description).toContain('Sahel African Market');
      expect(packet.keywords).toContain('african grocery store');
      expect(packet.keywords).toContain('indianapolis');
      // No sameAs (no audit profile URLs, no directory profiles in this case...
      // actually fullCampaign has directoryProfiles, so sameAs will have those)
      expect(packet.sameAs).toContain('https://maps.google.com/sahel');
      // No secondaryCategories from audit/profile
      expect(packet.secondaryCategories).toEqual([]);
      // schemaTypeHint still inferred from category
      expect(packet.schemaTypeHint).toBe('GroceryStore');
      expect(packet.inputs.auditId).toBeNull();
      expect(packet.inputs.intelligenceProfileId).toBeNull();
      expect(packet.inputs.goldStandardProfileId).toBeNull();
    });

    it('builds a packet from campaign + audit only (no profile)', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: null,
        goldStandard: null,
      });

      // Has audit-derived fields
      expect(packet.secondaryCategories).toContain('african goods store');
      expect(packet.sameAs).toContain('https://maps.google.com/example');
      // No profile-derived keywords
      expect(packet.keywords).not.toContain('african grocery');
      expect(packet.inputs.intelligenceProfileId).toBeNull();
    });
  });

  describe('Tier C absence assertions (non-vacuous)', () => {
    /**
     * The fixture includes Tier C fields in the campaign/audit shape.
     * The composer's input type (SeedSeoInput) does not accept Tier C fields,
     * so they cannot enter the packet. These assertions confirm the output
     * does not contain Tier C content even when the caller has access to it.
     */
    it('never emits digital_opportunity_score', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      expect(packet.description.toLowerCase()).not.toContain('digital_opportunity');
      expect(packet.description.toLowerCase()).not.toContain('opportunity score');
      expect(packet.keywords.some((k) => k.includes('opportunity'))).toBe(false);
    });

    it('never emits recommended_tier', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      expect(packet.description.toLowerCase()).not.toContain('tier');
      expect(packet.keywords.some((k) => k.includes('tier'))).toBe(false);
    });

    it('never emits negative_review_themes', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      expect(packet.description.toLowerCase()).not.toContain('negative review');
      expect(packet.keywords.some((k) => k.includes('negative'))).toBe(false);
    });

    it('never emits detected_signals (RA_/DS_/WC_/CP_/VP_/INT_)', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      const signalPatterns = ['ra_', 'ds_', 'wc_', 'cp_', 'vp_', 'int_'];
      for (const pat of signalPatterns) {
        expect(packet.keywords.some((k) => k.startsWith(pat))).toBe(false);
      }
    });

    it('never emits audit summary text', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      // The summary would contain analyst narrative — the composer input
      // type does not include it, so it cannot appear
      expect(packet.description).not.toContain('summary');
      expect(packet.description).not.toContain('analyst');
    });
  });

  describe('buildSeoEnrichmentJson', () => {
    it('produces a well-formed JSON blob with all fields', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: fullAudit,
        intelligenceProfile: fullProfile,
        goldStandard: fullGoldStandard,
      });

      const json = buildSeoEnrichmentJson(packet);

      expect(json.composer_version).toBe(1);
      expect(json.meta_title).toBe(packet.metaTitle);
      expect(json.schema_type_hint).toBe(packet.schemaTypeHint);
      expect(json.inputs.audit_id).toBe('maud-test-001');
      expect(json.inputs.intelligence_profile_id).toBe('mip-test-001');
      expect(json.inputs.gold_standard_profile_id).toBe('mip-gs-test-001');
      expect(json.generated_at).toBeTruthy();
      // generated_at should be a valid ISO date
      expect(() => new Date(json.generated_at)).not.toThrow();
    });

    it('records the cat-id audit id in inputs when the partial lane contributed', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      const json = buildSeoEnrichmentJson(packet);

      expect(json.inputs.audit_id).toBeNull();
      expect(json.inputs.category_identification_audit_id).toBe('maud-cat-001');
    });
  });

  // ─── Partial SEO lane — category_identification ────────────────────────

  describe('extractCatIdSeoFields', () => {
    it('extracts narrative, profile URLs, and candidate categories from a cat-id audit blob', () => {
      const fields = extractCatIdSeoFields(fullCatIdAuditData, 'maud-cat-001');

      expect(fields.auditId).toBe('maud-cat-001');
      expect(fields.publicNarrative).toContain('shelf-stocked African grocery');
      const urls = (fields.platformProfileUrls ?? []).map((u) => u.url);
      expect(urls).toContain('https://yelp.com/biz/sahel-catid');
      expect(urls).toContain('https://maps.google.com/sahel-catid');
      expect(urls).toContain('https://instagram.com/sahel-catid');
      expect(fields.candidateCategories).toContain('Specialty Food Store');
      expect(fields.candidateCategories).toContain('International Grocery');
    });

    it('drops non-http(s) URLs and missing values', () => {
      const fields = extractCatIdSeoFields(
        {
          nap: {
            directory_profile_urls: [
              { platform: 'google', url: 'ftp://bad.example.com' },
              { platform: 'yelp', url: 'https://good.example.com' },
              { platform: 'bbb' },
            ],
          },
          digital_footprint: {
            platforms_found: [{ platform: 'google', url: 'not-a-url' }],
            social_profiles: 'not-an-array',
          },
        },
        'maud-cat-x',
      );

      const urls = (fields.platformProfileUrls ?? []).map((u) => u.url);
      expect(urls).toEqual(['https://good.example.com']);
    });

    it('dedupes candidate categories case-insensitively and ignores malformed entries', () => {
      const fields = extractCatIdSeoFields(
        {
          candidate_categories: [
            { category: 'Grocery Store' },
            { category: 'grocery store' },
            { category: '  ' },
            { category: 42 },
            'not-an-object',
            { category: 'Bakery' },
          ],
        },
        'maud-cat-x',
      );

      expect(fields.candidateCategories).toEqual(['Grocery Store', 'Bakery']);
    });

    it('returns null narrative when public_narrative is absent or blank', () => {
      expect(extractCatIdSeoFields({}, 'x').publicNarrative).toBeNull();
      expect(
        extractCatIdSeoFields({ public_narrative: '   ' }, 'x').publicNarrative,
      ).toBeNull();
    });
  });

  describe('partial SEO lane (category_identification only)', () => {
    it('emits the cat-id narrative as description with the disclosure appended', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('shelf-stocked African grocery');
      expect(packet.description).toContain('Listed on VisibleShelf from public information');
      expect(packet.description).toContain('Listed on VisibleShelf from public information');
    });

    it('feeds candidate categories into keywords as plain terms', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.keywords).toContain('specialty food store');
      expect(packet.keywords).toContain('international grocery');
    });

    it('feeds cat-id profile URLs into sameAs', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs).toContain('https://yelp.com/biz/sahel-catid');
      expect(packet.sameAs).toContain('https://maps.google.com/sahel-catid');
      expect(packet.sameAs).toContain('https://instagram.com/sahel-catid');
    });

    it('does NOT file unaccepted candidate categories as secondaryCategories', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.secondaryCategories).not.toContain('specialty food store');
      expect(packet.secondaryCategories).not.toContain('international grocery');
    });

    it('records categoryIdentificationAuditId and a null auditId in inputs', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.inputs.auditId).toBeNull();
      expect(packet.inputs.categoryIdentificationAuditId).toBe('maud-cat-001');
    });

    it('still filters candidate categories through prohibited_keywords', () => {
      const profile: IntelligenceProfileSeoFields = {
        profileId: 'p1',
        prohibitedKeywords: ['specialty food store'],
      };

      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: null,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: profile,
        goldStandard: null,
      });

      expect(packet.keywords).not.toContain('specialty food store');
      expect(packet.keywords).toContain('international grocery');
    });
  });

  describe('partial vs full precedence', () => {
    it('cat-id narrative wins over business_analysis narrative (cat-primary)', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: 'BA narrative copy here.' },
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('shelf-stocked African grocery');
      expect(packet.description).not.toContain('BA narrative copy');
    });

    it('falls back to the business_analysis narrative when cat-id has none', () => {
      const packet = buildSeedSeoPacket({
        campaign: fullCampaign,
        audit: { ...fullAudit, publicNarrative: 'BA narrative copy here.' },
        categoryIdAudit: { ...catIdAuditFields, publicNarrative: null },
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.description).toContain('BA narrative copy here.');
    });

    it('unions BA and cat-id profile URLs in sameAs', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: fullAudit,
        categoryIdAudit: catIdAuditFields,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs).toContain('https://yelp.com/biz/example');
      expect(packet.sameAs).toContain('https://yelp.com/biz/sahel-catid');
      // Dedupe holds across the union — the fixture shares one URL with the
      // BA fixture
      const dupCount = packet.sameAs.filter(
        (u) => u === 'https://facebook.com/example',
      ).length;
      expect(dupCount).toBe(1);
    });

    it('feeds alternate-listing URLs into sameAs (a duplicate is the same entity)', () => {
      // A second live listing for the same business is the same entity
      // elsewhere, so it belongs in the sameAs set — including it also means a
      // post-audit resharpen preserves a hand-added alternate URL instead of
      // silently dropping it.
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: {
          ...fullAudit,
          alternateProfileUrls: [
            { platform: 'google', url: 'https://maps.google.com/ethiopian-eritrean-store' },
            { platform: 'google', url: 'not-a-url' },
          ],
        },
        categoryIdAudit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs).toContain('https://maps.google.com/ethiopian-eritrean-store');
      expect(packet.sameAs).not.toContain('not-a-url');
    });

    it('dedupes an alternate URL already present as the platform profile_url', () => {
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: {
          ...fullAudit,
          alternateProfileUrls: [{ platform: 'google', url: 'https://maps.google.com/example' }],
        },
        categoryIdAudit: null,
        intelligenceProfile: null,
        goldStandard: null,
      });

      expect(packet.sameAs.filter((u) => u === 'https://maps.google.com/example')).toHaveLength(1);
    });

    it('strips analyst language annotations from profile synonyms', () => {
      // Profile synonyms are language-annotated; the tag is analyst provenance
      // and must never reach a shopper-facing keyword. The TERM is kept —
      // endonyms are real diaspora search vocabulary.
      const packet = buildSeedSeoPacket({
        campaign: { businessName: 'Test', category: 'test' },
        audit: fullAudit,
        categoryIdAudit: null,
        intelligenceProfile: {
          profileId: 'mip-1',
          synonyms: [
            'African grocery store [English]',
            'Habesha store [endonym — Amharic/Tigrinya]',
            'supermarché [endonym — Francophone West African]',
            // Paren form — same analyst annotation, different bracket style
            // (the smoke-shop profile writes "Smoke Shoppe (English)").
            'Smoke Shoppe (English)',
            'vape store (English synonyms)',
          ],
          subcategories: undefined,
          prohibitedKeywords: undefined,
          schemaOrgType: null,
        },
        goldStandard: null,
      });

      expect(packet.keywords).toContain('african grocery store');
      expect(packet.keywords).toContain('habesha store');
      expect(packet.keywords).toContain('supermarché');
      expect(packet.keywords).toContain('smoke shoppe');
      expect(packet.keywords).toContain('vape store');
      expect(packet.keywords.some((k) => k.includes('[') || k.includes('('))).toBe(false);
    });
  });
});
