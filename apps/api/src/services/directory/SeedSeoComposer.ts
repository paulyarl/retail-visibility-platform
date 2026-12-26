/**
 * SeedSeoComposer — pure, deterministic SEO packet composer for directory
 * presence seeds.
 *
 * No LLM, no network, no Prisma. Input is explicit fields only (never the
 * raw audit_data blob) so Tier C leakage requires a deliberate type violation.
 * The composer's output is written into the listing's description/keywords/
 * same_as columns and the seed's seo_enrichment JSON at seed time.
 *
 * Guardrails (spec §4.4):
 *   1. No Tier C fields in any output (enforced by input type boundary).
 *   2. No claims from category vocabulary — keywords are verbatim from
 *      profile fields only; the composer never generates new keyword strings.
 *   3. No gold-standard language or exemplar leakage.
 *   4. Mechanical prohibited-keyword filtering (case-insensitive exact match).
 *   5. Disclosure sentence retained in description for all contexts.
 *   6. Provenance per projected field (caller writes rows).
 *   7. Identity + NAP guards unchanged (caller enforces).
 *   8. One-way projection (campaign → seed only).
 */

// ─── Types ───────────────────────────────────────────────────────────────

/**
 * Subset of the campaign row needed by the composer.
 * The caller extracts these from the full Prisma row.
 */
export interface CampaignSeoFields {
  businessName: string;
  category: string;
  addressCity?: string | null;
  addressState?: string | null;
  neighborhood?: string | null;
  businessOriginCountry?: string | null;
  businessOriginRegion?: string | null;
  /** Array of { platform, url, claim_status } — only url is used */
  directoryProfiles?: Array<{ platform?: string; url?: string; claim_status?: string }> | null;
  /** Array of profile URLs or { platform, url } objects */
  socialProfiles?: Array<string | { platform?: string; url?: string }> | null;
}

/**
 * Subset of the audit_data JSON needed by the composer.
 * The caller extracts these from the raw audit_data blob — the composer
 * never receives the blob itself, preventing Tier C leakage.
 */
export interface AuditSeoFields {
  auditId: string;
  /** matched_business.store_format from audit_metadata */
  storeFormat?: string | null;
  /** platforms.google.additional_categories (fixed §2.5 bug) */
  googleAdditionalCategories?: string[] | null;
  /** Profile URLs from platforms.{google,yelp,facebook,bbb}.profile_url */
  platformProfileUrls?: Array<{ platform: string; url: string }> | null;
  /**
   * Alternate-listing URLs from platforms.*.alternate_profiles[].url — a second
   * live listing for the SAME business under a different trading name
   * (DS_DUPLICATE_LISTING). These are "same entity elsewhere" links like any
   * other profile URL, so they belong in the sameAs set — and including them
   * means a post-audit resharpen preserves a hand-added alternate URL instead
   * of silently dropping it.
   */
  alternateProfileUrls?: Array<{ platform: string; url: string }> | null;
  /** Public-safe narrative from audit_data.public_narrative (Phase 1.2) */
  publicNarrative?: string | null;
}

/**
 * Subset of the category_identification audit_data — the PARTIAL SEO lane.
 * A prospect seeded off a cat-id scan without a business_analysis audit
 * still gets analyst-derived copy: the cat-id analyst filed the business
 * onto its shelves, so its fields are the canonical cat-surface sources.
 *
 * Same caller-extraction boundary as AuditSeoFields — the composer never
 * receives the raw blob.
 */
export interface CatIdSeoFields {
  auditId: string;
  /** audit_data.public_narrative — PRIMARY narrative on cat surfaces */
  publicNarrative?: string | null;
  /** Profile URLs from nap.directory_profile_urls +
   *  digital_footprint.platforms_found + digital_footprint.social_profiles */
  platformProfileUrls?: Array<{ platform: string; url: string }> | null;
  /** candidate_categories[].category — verbatim category vocabulary the
   *  analyst emitted for this business. Keyword material only; they are
   *  NOT filed as secondary_categories (those are the operator-accepted
   *  shelf assignments on campaign.secondary_categories). */
  candidateCategories?: string[] | null;
}

/**
 * Extract the composer's cat-id fields from a raw category_identification
 * audit_data blob. Kept colocated with the composer so the field contract
 * lives next to the consumers.
 */
export function extractCatIdSeoFields(
  auditData: unknown,
  auditId: string,
): CatIdSeoFields {
  const d = (auditData ?? {}) as any;

  const urls: Array<{ platform: string; url: string }> = [];
  const pushUrl = (platform: unknown, url: unknown) => {
    if (typeof url === 'string' && isHttpOrHttps(url)) {
      urls.push({ platform: String(platform ?? 'unknown'), url });
    }
  };
  const napProfiles = d.nap?.directory_profile_urls;
  if (Array.isArray(napProfiles)) {
    for (const p of napProfiles) pushUrl(p?.platform, p?.url);
  }
  const platformsFound = d.digital_footprint?.platforms_found;
  if (Array.isArray(platformsFound)) {
    for (const p of platformsFound) pushUrl(p?.platform, p?.url);
  }
  const socialProfiles = d.digital_footprint?.social_profiles;
  if (Array.isArray(socialProfiles)) {
    for (const p of socialProfiles) pushUrl(p?.platform, p?.url);
  }

  const candidates = d.candidate_categories;
  const candidateCategories = Array.isArray(candidates)
    ? candidates
        .map((c: any) => (typeof c?.category === 'string' ? c.category.trim() : ''))
        .filter((c: string, i: number, arr: string[]) =>
          c.length > 0 && arr.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i)
        .slice(0, 10)
    : null;

  return {
    auditId,
    publicNarrative:
      typeof d.public_narrative === 'string' && d.public_narrative.trim()
        ? d.public_narrative.trim()
        : null,
    platformProfileUrls: urls.length > 0 ? urls : null,
    candidateCategories,
  };
}

/**
 * Subset of the intelligence profile configuration needed by the composer.
 * Resolved via IntelligenceProfileService.resolve() with an explicit
 * non-gold_standards focus.
 */
export interface IntelligenceProfileSeoFields {
  /** Null for campaign-synthesized packets (directory_enrichment lane) that
   *  carry profile-shaped fields without a backing profile row. */
  profileId: string | null;
  synonyms?: string[];
  subcategories?: string[];
  /** Phase 2 structured denylist — empty/absent filters nothing in v1 */
  prohibitedKeywords?: string[];
  /** Phase 2 operator-set schema.org type — null in v1 */
  schemaOrgType?: string | null;
}

/**
 * Subset of the gold standard profile needed by the composer.
 * Only expected_fields field-name vocabulary is used (Tier B).
 */
export interface GoldStandardSeoFields {
  profileId: string;
  /** Field names from expected_fields — keyword hints only */
  expectedFieldNames?: string[];
}

export interface SeedSeoInput {
  campaign: CampaignSeoFields;
  audit: AuditSeoFields | null;
  /** Partial SEO lane — the category_identification audit on this campaign
   *  or its parent. Cat-primary for narrative/keyword terms it carries;
   *  BA fields still win where both exist for non-narrative fields. */
  categoryIdAudit?: CatIdSeoFields | null;
  intelligenceProfile: IntelligenceProfileSeoFields | null;
  goldStandard: GoldStandardSeoFields | null;
}

export interface SeedSeoPacket {
  metaTitle: string;
  description: string;
  keywords: string[];
  secondaryCategories: string[];
  sameAs: string[];
  schemaTypeHint: string | null;
  inputs: {
    auditId: string | null;
    categoryIdentificationAuditId: string | null;
    intelligenceProfileId: string | null;
    goldStandardProfileId: string | null;
  };
  composerVersion: number;
}

// ─── Constants ───────────────────────────────────────────────────────────

// Provenance disclosure only. The claim call-to-action lives on the listing
// page itself — repeating it inside the description talks to the owner on the
// shopper's page, which is what made the copy read unprofessional.
export const DISCLOSURE_SENTENCE = ' Listed on VisibleShelf from public information (address, phone).';

const COMPOSER_VERSION = 1;
const META_TITLE_MAX = 70;
export const DESCRIPTION_MAX = 300;
const KEYWORDS_MAX = 15;
const SECONDARY_CATEGORIES_MAX = 6;
// Matches the 100-char cap in the owner-verification claim schema
// (directory-presence-public.ts) so composed labels always round-trip.
const CATEGORY_LABEL_MAX = 100;

/**
 * Curated word-boundary → schema.org type table.
 * Applied to campaign.category + store_format via contains-word matching.
 * Fixes the broken mapCategoryToSchemaType fallback which only matches
 * single-word lowercase keys (spec §4.3, finding B2).
 */
const SCHEMA_TYPE_TABLE: Array<{ words: string[]; type: string }> = [
  { words: ['grocery'], type: 'GroceryStore' },
  { words: ['bakery'], type: 'Bakery' },
  { words: ['butcher', 'butcher shop', 'meat'], type: 'ButcherShop' },
  { words: ['restaurant'], type: 'Restaurant' },
  { words: ['cafe', 'coffee'], type: 'CafeOrCoffeeShop' },
  { words: ['bar', 'pub'], type: 'BarOrPub' },
  { words: ['salon'], type: 'BeautySalon' },
  { words: ['spa'], type: 'DaySpa' },
  { words: ['pharmacy'], type: 'Pharmacy' },
  { words: ['clothing', 'apparel'], type: 'ClothingStore' },
  { words: ['electronics'], type: 'ElectronicsStore' },
  { words: ['furniture'], type: 'FurnitureStore' },
  { words: ['hardware'], type: 'HardwareStore' },
  { words: ['gym', 'fitness'], type: 'ExerciseGym' },
  { words: ['hotel', 'motel'], type: 'Hotel' },
  { words: ['store', 'retail', 'shop', 'market'], type: 'Store' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────

function truncateAtWordBoundary(text: string, max: number): string {
  if (text.length <= max) return text;
  const truncated = text.slice(0, max);
  const lastSpace = truncated.lastIndexOf(' ');
  if (lastSpace <= 0) return truncated.slice(0, max - 1).trimEnd() + '…';
  return truncated.slice(0, lastSpace).trimEnd() + '…';
}

function dedupeLowercase(arr: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of arr) {
    const lower = item.toLowerCase().trim();
    if (lower && !seen.has(lower)) {
      seen.add(lower);
      result.push(lower);
    }
  }
  return result;
}

function isHttpOrHttps(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Check if a text contains a word (word-boundary match, case-insensitive).
 * "African Grocery Store" contains "grocery" → true.
 * "African Grocery Store" contains "store" → true.
 */
function containsWord(text: string, word: string): boolean {
  const pattern = new RegExp(`\\b${escapeRegex(word)}\\b`, 'i');
  return pattern.test(text);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Intelligence profile subcategories carry analyst-context glosses that are
 * not part of the public label — "<name>: <description>" per the
 * establishment schema, and variants like "<name> (<qualifier>)" or
 * "<name> — <qualifier>". Extract the bare name segment, humanize
 * snake_case slugs (same treatment as store_format in resolveCategoryLabel),
 * and drop entries whose label would still exceed the downstream 100-char
 * contract.
 */
function subcategoryLabel(sub: string): string | null {
  const label = sub
    .split(':')[0]
    .replace(/(\s*\([^)]*\)\s*)+$/, '')
    .split(/\s+[—–-]\s+/)[0]
    .replace(/_/g, ' ')
    .trim();
  if (!label || label.length > CATEGORY_LABEL_MAX) return null;
  return label;
}

/**
 * Intelligence profile `synonyms` are language-ANNOTATED — the analyst tags
 * each term with the language it belongs to:
 *
 *   "African grocery store [English]"
 *   "Habesha store [endonym — Amharic/Tigrinya]"
 *   "supermarché [endonym — Francophone West African]"
 *   "smoke shoppe (English)"   ← paren form, same meaning
 *
 * The tag is provenance for the analyst and must never reach a shopper-facing
 * field. The TERM itself is kept verbatim — an endonym like "Habesha store" is
 * genuine diaspora search vocabulary, which is exactly why the profile carries
 * it — and only the trailing bracketed/parenthesized annotation is removed.
 * (Observed 2026-10-15: the tags shipped into `directory_listings_list.keywords`
 * on the Arsema seed, e.g. "african grocery store [english]"; observed
 * 2026-12-26: the paren form leaked the same way on the Kloudz smoke-shop
 * seed — the smoke-shop profile annotates with "(English)".)
 */
function stripLanguageTag(term: string): string {
  return term.replace(/(\s*(\[[^\]]*\]|\([^)]*\))\s*)+$/, '').trim();
}

// ─── Field compositions ──────────────────────────────────────────────────

function composeMetaTitle(campaign: CampaignSeoFields, categoryLabel: string): string {
  const parts: string[] = [campaign.businessName];

  if (categoryLabel && categoryLabel !== 'Unknown') {
    parts.push(categoryLabel);
  }

  if (campaign.addressCity && campaign.addressState) {
    parts.push(`in ${campaign.addressCity}, ${campaign.addressState}`);
  } else if (campaign.addressCity) {
    parts.push(`in ${campaign.addressCity}`);
  }

  const title = parts.join(' — ');
  const truncated = truncateAtWordBoundary(title, META_TITLE_MAX);

  // Fallback to today's format when data is too thin
  if (!campaign.addressCity && !categoryLabel) {
    return `${campaign.businessName} - VisibleShelf Place`;
  }

  return truncated;
}

function composeDescription(
  campaign: CampaignSeoFields,
  categoryLabel: string,
  audit: AuditSeoFields | null,
  catIdAudit: CatIdSeoFields | null | undefined,
): string {
  const disclosure = DISCLOSURE_SENTENCE;
  // Truncate the body OUTSIDE the disclosure window, then append — clipping
  // the combined string can silently drop the disclosure sentence entirely
  // (observed 2026-12-07: a 441-char cat-id narrative resharpened to a
  // mid-list "—…" ending with no disclosure). The -1 keeps
  // body+'…'+disclosure ≤ DESCRIPTION_MAX.
  const bodyMax = DESCRIPTION_MAX - disclosure.length - 1;

  // Prefer the analyst-composed public narrative when present (Phase 1.2).
  // Cat surfaces get the cat-id narrative as PRIMARY — the analyst that
  // filed the business onto its shelves wrote the canonical shelf copy;
  // the business_analysis narrative is the fallback (mutual-fallback rule).
  const narrative =
    catIdAudit?.publicNarrative?.trim() || audit?.publicNarrative?.trim() || null;
  if (narrative) {
    return truncateAtWordBoundary(narrative, bodyMax) + disclosure;
  }

  // Fall back to the deterministic template
  const cityClause = campaign.addressCity
    ? ` in ${campaign.addressCity}${campaign.neighborhood ? `, ${campaign.neighborhood}` : ''}`
    : '';
  const stateClause = campaign.addressState ? `, ${campaign.addressState}` : '';

  const article = /^[aeiou]/i.test(categoryLabel.trim()) ? 'an' : 'a';
  const template = `${campaign.businessName} is ${article} ${categoryLabel}${cityClause}${stateClause}.`;

  return truncateAtWordBoundary(template, bodyMax) + disclosure;
}

function composeKeywords(
  campaign: CampaignSeoFields,
  audit: AuditSeoFields | null,
  catIdAudit: CatIdSeoFields | null | undefined,
  profile: IntelligenceProfileSeoFields | null,
  goldStandard: GoldStandardSeoFields | null,
  prohibitedKeywords: Set<string>,
): string[] {
  const ordered: string[] = [];

  // 1. campaign.category (plain term)
  if (campaign.category) ordered.push(campaign.category);

  // 2. store_format (plain term, Tier B)
  if (audit?.storeFormat && audit.storeFormat !== 'unknown') {
    ordered.push(audit.storeFormat);
  }

  // 3. city, state (plain terms), neighborhood (key:value)
  if (campaign.addressCity) ordered.push(campaign.addressCity);
  if (campaign.addressState) ordered.push(campaign.addressState);
  if (campaign.neighborhood) ordered.push(`neighborhood:${campaign.neighborhood}`);

  // 4. audit additional_categories (plain terms)
  if (audit?.googleAdditionalCategories) {
    for (const cat of audit.googleAdditionalCategories) {
      ordered.push(cat);
    }
  }

  // 4b. cat-id candidate categories (plain terms, verbatim audit vocabulary —
  //     same trust tier as google additional_categories; partial lane's
  //     category reach).
  if (catIdAudit?.candidateCategories) {
    for (const cat of catIdAudit.candidateCategories) {
      ordered.push(cat);
    }
  }

  // 5. intelligence profile synonyms + subcategories (plain terms, category-level)
  if (profile?.synonyms) {
    for (const syn of profile.synonyms) {
      const term = stripLanguageTag(syn);
      if (term) ordered.push(term);
    }
  }
  if (profile?.subcategories) {
    for (const sub of profile.subcategories) {
      const label = subcategoryLabel(sub);
      if (label) ordered.push(label);
    }
  }

  // 6. origin_country:{x} / origin_region:{x} (key:value, existing sync format)
  if (campaign.businessOriginCountry) {
    ordered.push(`origin_country:${campaign.businessOriginCountry}`);
  }
  if (campaign.businessOriginRegion) {
    ordered.push(`origin_region:${campaign.businessOriginRegion}`);
  }

  // Gold standard expected_field names as keyword hints (Tier B, lowest priority)
  if (goldStandard?.expectedFieldNames) {
    for (const field of goldStandard.expectedFieldNames) {
      ordered.push(field);
    }
  }

  // Dedupe + lowercase + cap
  const deduped = dedupeLowercase(ordered);

  // Filter prohibited keywords (case-insensitive exact match)
  const filtered = deduped.filter((kw) => {
    // Check both the full keyword and the term part of key:value keywords
    const term = kw.includes(':') ? kw.split(':').slice(1).join(':') : kw;
    return !prohibitedKeywords.has(kw) && !prohibitedKeywords.has(term);
  });

  return filtered.slice(0, KEYWORDS_MAX);
}

function composeSecondaryCategories(
  campaign: CampaignSeoFields,
  audit: AuditSeoFields | null,
  profile: IntelligenceProfileSeoFields | null,
): string[] {
  const all: string[] = [];

  if (audit?.googleAdditionalCategories) {
    for (const cat of audit.googleAdditionalCategories) {
      all.push(cat);
    }
  }

  if (profile?.subcategories) {
    for (const sub of profile.subcategories) {
      const label = subcategoryLabel(sub);
      if (label) all.push(label);
    }
  }

  const primaryLower = campaign.category?.toLowerCase().trim();
  const deduped = dedupeLowercase(all).filter(
    (cat) => cat !== primaryLower,
  );

  return deduped.slice(0, SECONDARY_CATEGORIES_MAX);
}

function composeSameAs(
  campaign: CampaignSeoFields,
  audit: AuditSeoFields | null,
  catIdAudit: CatIdSeoFields | null | undefined,
): string[] {
  const urls: string[] = [];

  // Campaign directory_profiles[] — only url, claim_status stays internal
  if (campaign.directoryProfiles) {
    for (const prof of campaign.directoryProfiles) {
      if (prof.url && isHttpOrHttps(prof.url)) {
        urls.push(prof.url);
      }
    }
  }

  // Campaign social_profiles — handle both string and object forms
  if (campaign.socialProfiles) {
    for (const social of campaign.socialProfiles) {
      const url = typeof social === 'string' ? social : social?.url;
      if (url && isHttpOrHttps(url)) {
        urls.push(url);
      }
    }
  }

  // Audit platforms.*.profile_url
  if (audit?.platformProfileUrls) {
    for (const { url } of audit.platformProfileUrls) {
      if (isHttpOrHttps(url)) {
        urls.push(url);
      }
    }
  }

  // Audit platforms.*.alternate_profiles[].url — a second live listing for the
  // same business is the same entity elsewhere, so it is a sameAs link.
  if (audit?.alternateProfileUrls) {
    for (const { url } of audit.alternateProfileUrls) {
      if (isHttpOrHttps(url)) {
        urls.push(url);
      }
    }
  }

  // Cat-id nap.directory_profile_urls + digital_footprint profile/social
  // URLs (partial lane's identity graph)
  if (catIdAudit?.platformProfileUrls) {
    for (const { url } of catIdAudit.platformProfileUrls) {
      if (isHttpOrHttps(url)) {
        urls.push(url);
      }
    }
  }

  // Dedupe (case-sensitive URL dedup — URLs are case-significant in path)
  return [...new Set(urls)];
}

/**
 * Roles in discovery_provenance that point at a page about someone or
 * something OTHER than the business — person records (an accountant's
 * LinkedIn) and articles (news/press coverage). Everything else with a URL
 * is a page about the business itself: directory listings, social pages,
 * registry rows, alternate listings — legitimate sameAs links. The role
 * field is free-text, so this is a blocklist, not an allowlist.
 */
const NON_ENTITY_PROV_ROLE =
  /identity corroboration|service history|\b(news|press|media|coverage|report|reporting|article|journal)\b/i;

// Roles arrive as free-text slugs — underscores/dashes defeat \b, so the
// blocklist test runs on a separator-normalized copy.
const normalizeProvRole = (role: unknown): string =>
  String(role ?? '').replace(/[_\-/.]+/g, ' ');

/**
 * sameAs links mined from a scan candidate's discovery_provenance — WHERE
 * the business was found. Every sourced URL is a live page about the
 * business (its directory listing, social profile, registry record), which
 * is exactly what sameAs asserts; the blocklist above drops person records
 * and articles. http/https only, deduped, our own domain excluded.
 */
export function discoveryProvenanceSameAsUrls(
  discoveryProvenance: any[] | null | undefined,
): string[] {
  if (!Array.isArray(discoveryProvenance)) return [];
  const urls: string[] = [];
  for (const p of discoveryProvenance) {
    if (!p || typeof p !== 'object') continue;
    const url = typeof p.url === 'string' ? p.url.trim() : '';
    if (!isHttpOrHttps(url) || /visibleshelf\.(com|app|dev|net)/i.test(url)) continue;
    if (NON_ENTITY_PROV_ROLE.test(normalizeProvRole(p.role))) continue;
    urls.push(url);
  }
  return [...new Set(urls)];
}

function composeSchemaTypeHint(
  campaign: CampaignSeoFields,
  audit: AuditSeoFields | null,
  profile: IntelligenceProfileSeoFields | null,
): string | null {
  // 1. Profile schema_org_type wins (Phase 2)
  if (profile?.schemaOrgType) {
    return profile.schemaOrgType;
  }

  // 2. Composer-side word-boundary inference table
  const searchText = [campaign.category, audit?.storeFormat]
    .filter(Boolean)
    .join(' ');

  if (searchText) {
    for (const entry of SCHEMA_TYPE_TABLE) {
      for (const word of entry.words) {
        if (containsWord(searchText, word)) {
          return entry.type;
        }
      }
    }
  }

  // 3. null → JSON-LD emits LocalBusiness (today's behavior)
  return null;
}

function resolveCategoryLabel(
  campaign: CampaignSeoFields,
  audit: AuditSeoFields | null,
): string {
  // Prefer the human-readable campaign category (e.g. "African Grocery Store")
  // over the machine store_format slug (e.g. "grocery_plus_prepared_foods").
  // store_format is only used as a last-resort fallback when category is empty,
  // and is humanized (underscores → spaces) so it never appears as a raw slug.
  const category = campaign.category?.trim();
  if (category) return category;

  if (audit?.storeFormat && audit.storeFormat !== 'unknown') {
    return audit.storeFormat.replace(/_/g, ' ');
  }
  return '';
}

// ─── Main export ─────────────────────────────────────────────────────────

/**
 * Build a deterministic SEO packet from explicit campaign + audit + profile
 * fields. No LLM, no network, no Prisma.
 *
 * Degrades gracefully: when audit or profile is null, the packet is built
 * from Tier A campaign facts only.
 */
export function buildSeedSeoPacket(input: SeedSeoInput): SeedSeoPacket {
  const { campaign, audit, categoryIdAudit, intelligenceProfile, goldStandard } = input;

  // Build prohibited keywords set (case-insensitive exact match)
  const prohibitedKeywords = new Set<string>();
  if (intelligenceProfile?.prohibitedKeywords) {
    for (const kw of intelligenceProfile.prohibitedKeywords) {
      prohibitedKeywords.add(kw.toLowerCase().trim());
    }
  }

  const categoryLabel = resolveCategoryLabel(campaign, audit);

  const metaTitle = composeMetaTitle(campaign, categoryLabel);
  const description = composeDescription(campaign, categoryLabel, audit, categoryIdAudit);
  const keywords = composeKeywords(
    campaign,
    audit,
    categoryIdAudit,
    intelligenceProfile,
    goldStandard,
    prohibitedKeywords,
  );
  const secondaryCategories = composeSecondaryCategories(
    campaign,
    audit,
    intelligenceProfile,
  );
  const sameAs = composeSameAs(campaign, audit, categoryIdAudit);
  const schemaTypeHint = composeSchemaTypeHint(
    campaign,
    audit,
    intelligenceProfile,
  );

  return {
    metaTitle,
    description,
    keywords,
    secondaryCategories,
    sameAs,
    schemaTypeHint,
    inputs: {
      auditId: audit?.auditId ?? null,
      categoryIdentificationAuditId: categoryIdAudit?.auditId ?? null,
      intelligenceProfileId: intelligenceProfile?.profileId ?? null,
      goldStandardProfileId: goldStandard?.profileId ?? null,
    },
    composerVersion: COMPOSER_VERSION,
  };
}

/**
 * Build the seo_enrichment JSON blob for storage on the seed row.
 * Includes the meta_title, schema_type_hint, composer inputs, and timestamp.
 */
export function buildSeoEnrichmentJson(packet: SeedSeoPacket): {
  composer_version: number;
  meta_title: string;
  schema_type_hint: string | null;
  inputs: {
    audit_id: string | null;
    category_identification_audit_id: string | null;
    intelligence_profile_id: string | null;
    gold_standard_profile_id: string | null;
  };
  generated_at: string;
} {
  return {
    composer_version: packet.composerVersion,
    meta_title: packet.metaTitle,
    schema_type_hint: packet.schemaTypeHint,
    inputs: {
      audit_id: packet.inputs.auditId,
      category_identification_audit_id: packet.inputs.categoryIdentificationAuditId,
      intelligence_profile_id: packet.inputs.intelligenceProfileId,
      gold_standard_profile_id: packet.inputs.goldStandardProfileId,
    },
    generated_at: new Date().toISOString(),
  };
}

// ─── Category-level packet ─────────────────────────────────────────────────

export interface CategorySeoPacket {
  metaTitle: string;
  description: string;
  keywords: string[];
  secondaryCategories: string[];
  schemaTypeHint: string | null;
  inputs: { intelligenceProfileId: string | null; goldStandardProfileId: string | null };
  composerVersion: number;
}

function composeCategoryMetaTitle(categoryName: string, city: string, state: string): string {
  const title = `${categoryName} in ${city}, ${state} — VisibleShelf Places`;
  return truncateAtWordBoundary(title, META_TITLE_MAX);
}

function composeCategoryDescription(
  categoryName: string,
  city: string,
  state: string,
  filteredSynonyms: string[],
): string {
  const base = `Browse ${categoryName} businesses in ${city}, ${state}, listed on VisibleShelf from public information.`;
  const related = filteredSynonyms.slice(0, 3).filter((s) => s.length <= 60);
  let text = base;
  if (related.length > 0) {
    text += ` Related: ${related.join(', ')}.`;
  }
  return truncateAtWordBoundary(text, DESCRIPTION_MAX);
}

function filterProhibitedSynonyms(
  synonyms: string[] | undefined,
  prohibitedKeywords: Set<string>,
): string[] {
  if (!synonyms) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const syn of synonyms) {
    const lower = syn.toLowerCase().trim();
    if (!lower || prohibitedKeywords.has(lower) || seen.has(lower)) continue;
    seen.add(lower);
    result.push(syn);
  }
  return result;
}

export function buildCategorySeoPacket(input: {
  categoryKey: string;
  categoryName: string;
  city: string;
  state: string | null;
  intelligenceProfile: IntelligenceProfileSeoFields | null;
  goldStandard: GoldStandardSeoFields | null;
}): CategorySeoPacket {
  const { categoryName, city, state, intelligenceProfile, goldStandard } = input;
  const effectiveState = state ?? '';

  const prohibitedKeywords = new Set<string>();
  if (intelligenceProfile?.prohibitedKeywords) {
    for (const kw of intelligenceProfile.prohibitedKeywords) {
      prohibitedKeywords.add(kw.toLowerCase().trim());
    }
  }

  const filteredSynonyms = filterProhibitedSynonyms(
    intelligenceProfile?.synonyms,
    prohibitedKeywords,
  );

  const metaTitle = composeCategoryMetaTitle(categoryName, city, effectiveState);
  const description = composeCategoryDescription(
    categoryName,
    city,
    effectiveState,
    filteredSynonyms,
  );

  const syntheticCampaign: CampaignSeoFields = {
    businessName: categoryName,
    category: categoryName,
    addressCity: city,
    addressState: effectiveState,
  };

  const keywords = composeKeywords(syntheticCampaign, null, null, intelligenceProfile, goldStandard, prohibitedKeywords);
  const secondaryCategories = composeSecondaryCategories(syntheticCampaign, null, intelligenceProfile);
  const schemaTypeHint = composeSchemaTypeHint(syntheticCampaign, null, intelligenceProfile);

  return {
    metaTitle,
    description,
    keywords,
    secondaryCategories,
    schemaTypeHint,
    inputs: {
      intelligenceProfileId: intelligenceProfile?.profileId ?? null,
      goldStandardProfileId: goldStandard?.profileId ?? null,
    },
    composerVersion: COMPOSER_VERSION,
  };
}

// ─── Location-level packet ────────────────────────────────────────────────

export interface LocationSeoPacket {
  metaTitle: string;
  description: string;
  keywords: string[];
  secondaryCategories: string[];
  schemaTypeHint: string | null;
  inputs: { intelligenceProfileId: string | null; goldStandardProfileId: string | null };
  composerVersion: number;
}

export interface LocationEnrichmentInput {
  categoryName: string;
  keywords: string[];
  synonyms?: string[];
}

// Stored copy deliberately carries NO business count: the packet is written
// once and outlives the aggregate it was composed from, so a baked count goes
// stale ("0 Businesses in Kansas City" on a city with listings). The live
// count renders on the page itself. Mirrors the AI template's title pattern.
function composeLocationMetaTitle(locationName: string): string {
  const title = `Local Businesses in ${locationName} — VisibleShelf Directory`;
  return truncateAtWordBoundary(title, META_TITLE_MAX);
}

function composeLocationDescription(
  locationName: string,
  topCategories: string[],
  categorySynonyms: string[],
): string {
  const base = `Discover local businesses in ${locationName}, listed on VisibleShelf from public information.`;
  const parts: string[] = [base];

  const categories = topCategories.slice(0, 5).filter((c) => c.length <= 40);
  if (categories.length > 0) {
    parts.push(` Browse top categories: ${categories.join(', ')}.`);
  }

  const related = categorySynonyms.slice(0, 5).filter((s) => s.length <= 60);
  if (related.length > 0) {
    parts.push(` Find ${related.join(', ')} and more.`);
  }

  return truncateAtWordBoundary(parts.join(''), DESCRIPTION_MAX);
}

export function buildLocationSeoPacket(input: {
  city: string;
  state: string | null;
  locationName: string;
  categoryEnrichments: LocationEnrichmentInput[];
}): LocationSeoPacket {
  const { city, state, locationName, categoryEnrichments } = input;
  const effectiveState = state ?? '';

  const topCategories: string[] = [];
  const categorySynonyms: string[] = [];
  const keywordSource: string[] = [];

  for (const enrichment of categoryEnrichments) {
    if (enrichment.categoryName) {
      topCategories.push(enrichment.categoryName);
      keywordSource.push(enrichment.categoryName);
    }
    for (const kw of enrichment.keywords || []) {
      keywordSource.push(kw);
    }
    for (const syn of enrichment.synonyms || []) {
      const term = stripLanguageTag(syn);
      if (!term) continue;
      categorySynonyms.push(term);
      keywordSource.push(term);
    }
  }

  keywordSource.unshift(locationName, city);
  if (effectiveState) keywordSource.push(effectiveState);

  const keywords = dedupeLowercase(keywordSource).slice(0, KEYWORDS_MAX);
  const secondaryCategories = dedupeLowercase(topCategories).slice(0, SECONDARY_CATEGORIES_MAX);

  const metaTitle = composeLocationMetaTitle(locationName);
  const description = composeLocationDescription(
    locationName,
    dedupeLowercase(topCategories),
    dedupeLowercase(categorySynonyms),
  );

  return {
    metaTitle,
    description,
    keywords,
    secondaryCategories,
    schemaTypeHint: 'WebPage',
    inputs: { intelligenceProfileId: null, goldStandardProfileId: null },
    composerVersion: COMPOSER_VERSION,
  };
}
