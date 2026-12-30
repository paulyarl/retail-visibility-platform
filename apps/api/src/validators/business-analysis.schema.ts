/**
 * Business Analysis Output Schema (Sprint 4)
 *
 * Single source of truth for the shape of the production `seek` prompt's
 * `business_analysis` output — a single-business deep-dive audit with
 * identity verification, per-platform review metrics, website assessment,
 * NAP consistency, digital opportunity score, high-attention flag,
 * recommended tier + fee, data quality block, and structured sources.
 *
 * Imported by:
 *   - The render/copy/download flow (to append the expected shape to the
 *     prompt text sent to external agents).
 *   - The external-import endpoint (to validate pasted JSON before storing
 *     an execution + audit).
 *
 * Audit creation is keyed off `template.output_schema->>'name' === 'business_analysis'`,
 * NOT `prompt_type` (which encodes pipeline stage: seek/fulfill/filter/retainer,
 * not output shape).
 *
 * The schema is intentionally permissive about extra object properties
 * (`.passthrough()`) so minor additions in agent output do not cause false
 * validation failures, while still enforcing the required structure, enums,
 * and numeric coercions documented in the prompt.
 */

import { z } from 'zod';
import { normalizeSignalPlatformKey } from '../services/intelligence/IntelligenceProfileService';

/**
 * Strip a trailing `%` and coerce to number.
 * Accepts "85%", "85", 85, "4.2", 4.2 — all become numbers.
 */
const percentOrNumber = z.preprocess((val) => {
  if (typeof val === 'string') {
    const trimmed = val.trim().replace(/%$/, '');
    const n = Number(trimmed);
    return Number.isNaN(n) ? val : n;
  }
  return val;
}, z.number());

/** Coerce string-or-number values to number. */
const coercedNumber = z.coerce.number();
const coercedNumberNullable = z.union([z.coerce.number(), z.null()]);

/**
 * Coerce common truthy/falsy string forms to boolean.
 * Accepts true/false, "yes"/"no", "true"/"false", "1"/"0" (case-insensitive).
 * Real booleans pass through. Anything else falls back to the original value
 * so Zod's boolean check reports a clear error for genuinely bad input.
 */
const coercedBoolean = z.preprocess((val) => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'yes' || s === 'true' || s === '1') return true;
    if (s === 'no' || s === 'false' || s === '0') return false;
  }
  return val;
}, z.boolean());

const coercedBooleanNullable = z.union([coercedBoolean, z.null()]);

/**
 * Like `coercedBooleanNullable`, but also accepts the sentinel strings agents
 * commonly emit for the tri-state website assessment fields:
 *   - "verified" / "present" / "yes" / "true" / "1" / "working"  -> true
 *   - "not_verified" / "absent" / "missing" / "no" / "false" / "0" / "broken" -> false
 *   - "unable_to_verify" / "unverified" / "unknown" / "n/a" / "na" -> null
 *
 * The schema stores unable-to-verify as null. Some prompt templates and
 * agents emit "verified" (meaning "confirmed present") or "unable_to_verify"
 * for these boolean fields instead of true/false/null; this preprocessor
 * accepts all three forms so validation does not fail on otherwise-correct
 * audits.
 *
 * Agents also frequently reuse the `website.status` enum values
 * ("working"/"broken") for these sub-fields because the prompt's Website
 * Assessment section documents those values first and then lists the
 * sub-fields to "Evaluate" without restating their enum. We accept those as
 * synonyms ("working" -> true, "broken" -> false) so a structurally-correct
 * audit is not rejected solely for this vocabulary drift.
 *
 * Agents also emit "partial" for fields like call_to_action_present /
 * service_information_present when something is present but incomplete (e.g.
 * a CTA exists only on some pages). We treat "partial" as true — the thing IS
 * present, at least partially — so a structurally-correct audit is not
 * rejected solely because the agent qualified its yes. Downstream consumers
 * (e.g. signal-extractor's WC_MISSING_CTA) treat true as "present", which is
 * the correct semantic for a partial CTA.
 */
const coercedBooleanNullableTolerant = z.preprocess((val) => {
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'verified' || s === 'present' || s === 'yes' || s === 'true' || s === '1' || s === 'working' || s === 'partial') return true;
    if (s === 'not_verified' || s === 'not present' || s === 'absent' || s === 'missing' || s === 'no' || s === 'false' || s === '0' || s === 'broken') return false;
    if (s === 'unable_to_verify' || s === 'unverified' || s === 'unknown' || s === 'n/a' || s === 'na') return null;
  }
  return val;
}, coercedBooleanNullable);

/**
 * Coerce a string-or-number to a string (e.g. Facebook rating emitted as 4.8
 * instead of "4.8"). Booleans/objects are left alone so Zod reports them.
 */
const coercedString = z.preprocess((val) => {
  if (typeof val === 'number') return String(val);
  return val;
}, z.string());

const coercedStringNullable = z.union([coercedString, z.null()]);

// ---- Shared enums (kept in sync with the prompt's enum values) ----

const identityStatusEnum = z.enum(['confirmed', 'ambiguous', 'mismatched']);
const identityConfidenceEnum = z.enum(['high', 'medium', 'low']);
const profileStatusEnum = z.enum([
  'claimed',
  'likely_claimed',
  'unclaimed',
  'likely_unclaimed',
  'unable_to_verify',
]);
const websiteStatusEnum = z.enum([
  'working',
  'broken',
  'none_found',
  'social_media_only',
  // 'hijacked' — the URL resolves to content that is not the business's:
  // expired-domain takeover, foreign-language spam, gambling/pharma/SEO
  // doorway pages. The site loads, so it is not 'broken'; it is not the
  // business's site, so it is not 'working'. Emitted with WC_DOMAIN_HIJACKED.
  'hijacked',
  'unable_to_verify',
]);
const mobileFriendlyEnum = z.enum(['yes', 'likely', 'no', 'unable_to_verify']);
/**
 * Normalize `website.mobile_friendly` synonyms agents commonly emit. The
 * prompt documents `yes|likely|no|unable_to_verify`, but some agents emit the
 * same "verified"/"unable_to_verify" sentinel strings they use for the
 * tri-state boolean website fields. Without this preprocessor those audits
 * fail validation on `mobile_friendly` alone, even though the boolean fields
 * (https, contact_information_visible, ...) already tolerate "verified" via
 * `coercedBooleanNullableTolerant`.
 *
 * Agents also frequently reuse the `website.status` enum values
 * ("working"/"broken") for `mobile_friendly` because the prompt's Website
 * Assessment section documents those values first and then lists the
 * sub-fields to "Evaluate" without restating their enum. We accept those as
 * synonyms so a structurally-correct audit is not rejected solely for this
 * vocabulary drift.
 *
 *   - "verified" / "present" / "confirmed" / "true" / "1" / "working" -> "yes"
 *   - "not_verified" / "not present" / "absent" / "missing" / "false" / "0" / "broken" -> "no"
 *   - "unverified" / "unknown" / "n/a" / "na" -> "unable_to_verify"
 *
 * Real booleans are also accepted: true -> "yes", false -> "no" — agents
 * occasionally treat the field as a plain boolean when the neighboring
 * website fields (`https`, `click_to_call_available`, ...) are booleans.
 *
 * "yes", "likely", "no", and "unable_to_verify" pass through unchanged.
 * Unknown strings fall through to the enum check so genuine typos still
 * surface as validation errors.
 */
const mobileFriendlyCoerced = z.preprocess((val) => {
  if (typeof val === 'boolean') return val ? 'yes' : 'no';
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'verified' || s === 'present' || s === 'confirmed' || s === 'true' || s === '1' || s === 'working') return 'yes';
    if (s === 'not_verified' || s === 'not present' || s === 'absent' || s === 'missing' || s === 'false' || s === '0' || s === 'broken') return 'no';
    if (s === 'unverified' || s === 'unknown' || s === 'n/a' || s === 'na') return 'unable_to_verify';
  }
  return val;
}, mobileFriendlyEnum);
const napStatusEnum = z.enum([
  'consistent',
  'minor_variations',
  'major_inconsistencies',
  'unable_to_verify',
]);
const tierEnum = z.enum(['tier_1', 'tier_2', 'tier_3']);
const confidenceEnum = z.enum(['high', 'medium', 'low']);
// 'restricted' — the profile exists but the public cannot see it (private/
// unpublished page, login-gated basic listing data, search-suppressed).
// Existence is verified; the pain is visibility. Distinct from
// 'unavailable' (verified absent) and 'unable_to_verify' (existence
// indeterminate). Emitted with DS_PROFILE_NOT_PUBLIC.
const dataStatusEnum = z.enum(['complete', 'partial', 'unavailable', 'unable_to_verify', 'restricted']);

// ---- Category-integrated enums (template v2 Category-Integrated Variant) ----

const storeFormatEnum = z.enum([
  'grocery',
  'grocery_plus_prepared_foods',
  'bakery',
  'butcher',
  'restaurant',
  'caterer',
  'wholesaler',
  'beauty_retailer',
  'online_seller',
  'service',
  'unknown',
]);
const actionClassificationEnum = z.enum([
  'ADMIN_NEGLECT',
  'CORPORATE_SHIELD',
  'CRITICAL_DISTRESS',
  'BALANCED_HEALTHY',
]);
const leadDispositionEnum = z.enum([
  'HIGH_PRIORITY_OUTREACH',
  'DISCARD',
  'REHABILITATION_OUTREACH',
  'STANDARD_OUTREACH',
]);
const operationalStatusEnum = z.enum([
  'active',
  'likely_active',
  'inactive',
  'unable_to_verify',
]);
const productBreadthEnum = z.enum(['narrow', 'moderate', 'broad']);
const deliveryModelEnum = z.enum(['none', 'marketplace', 'direct', 'both', 'unknown']);

/**
 * Normalize `data_status` synonyms agents commonly emit. "verified" and
 * "confirmed" map to "complete"; unknown strings fall through to the enum
 * check so genuine typos still surface as validation errors.
 */
const dataStatusCoerced = z.preprocess((val) => {
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'verified' || s === 'confirmed') return 'complete';
  }
  return val;
}, dataStatusEnum);

// ---- Nested object schemas ----

const requestedBusinessSchema = z.object({
  business_name: z.string(),
  city: z.string(),
  state: z.string(),
  category: z.string(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
}).passthrough();

const matchedBusinessSchema = z.object({
  business_name: z.string(),
  category: z.string().nullable().optional(),
  store_format: storeFormatEnum.nullable().optional(),
  hybrid_role: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
}).passthrough();

/**
 * Element schema for `audit_metadata.identity_corroboration_sources`.
 *
 * The prompt documents this as `["<string>", ...]`, but some agents (e.g.
 * GPT-5.6 Luna) emit richer objects like
 * `{ source, matched_identifiers, url }`. The field is persisted as part of
 * the `audit_data` JSON blob and not consumed by downstream code, so we accept
 * both shapes via a union — preserving the richer object representation when
 * the agent provides it. The object variant uses `.passthrough()` to tolerate
 * varying key names across agents.
 */
const corroborationSourceElement = z.union([
  z.string(),
  z.object({
    source: z.string().nullable().optional(),
    matched_identifiers: z.string().nullable().optional(),
    url: z.string().nullable().optional(),
  }).passthrough(),
]);

const auditMetadataSchema = z.object({
  audit_date: z.string(),
  requested_business: requestedBusinessSchema,
  matched_business: matchedBusinessSchema.nullable().optional(),
  identity_status: identityStatusEnum,
  identity_confidence: identityConfidenceEnum,
  identity_corroboration_sources: z.array(corroborationSourceElement).optional(),
  limitations: z.array(z.string()).optional(),
}).passthrough();

/**
 * Sourced attribute entry — a single attribute chip the business's public
 * profile on a platform actually displays (payments accepted, accessibility,
 * ownership, service options, certifications). Each entry carries its own
 * evidence (source_url + as_of). Never inferred from category labels.
 * Analysts may emit a bare string (label only) or the structured object.
 */
const platformAttributeEntrySchema = z.union([
  z.string(),
  z.object({
    key: z.string().nullable().optional(),
    label: z.string().nullable().optional(),
    source_url: z.string().nullable().optional(),
    as_of: z.string().nullable().optional(),
  }).passthrough(),
]);

/**
 * Recommended attribute entry — an advisory suggestion for an attribute chip
 * the owner could enable on a platform profile. NOT sourced evidence: basis
 * may be the gold-standard benchmark's expected attributes, the category
 * intelligence attribute lists, or verified audit evidence. current_state
 * records whether the chip's absence was observed on a rendered profile
 * (not_observed), could not be checked (unverifiable), or depends on an
 * owner-confirmable fact (verify_with_owner).
 */
const recommendedAttributeEntrySchema = z.object({
  key: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
  platform: z.string().nullable().optional(),
  basis: z.string().nullable().optional(),
  rationale: z.string().nullable().optional(),
  current_state: z.string().nullable().optional(),
}).passthrough();

const alternateProfileEntrySchema = z.object({
  // The name the alternate listing renders.
  name: z.string(),
  // The live profile URL, when observed.
  url: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  rating: coercedNumberNullable.optional(),
  review_count: coercedNumberNullable.optional(),
  // Free-text age signal ("2 years", "since 2023") — the audit cannot read a
  // creation date, so this is whatever the profile evidences.
  first_seen: z.string().nullable().optional(),
  plus_code: z.string().nullable().optional(),
}).passthrough();

const platformSchema = z.object({
  profile_status: profileStatusEnum,
  rating: coercedNumberNullable,
  total_reviews: coercedNumberNullable,
  reviews_with_observable_response: coercedNumberNullable,
  observable_unanswered_reviews: coercedNumberNullable,
  observable_unanswered_negative_reviews: coercedNumberNullable,
  observable_unanswered_positive_reviews: coercedNumberNullable,
  observable_response_rate_percent: percentOrNumber.nullable(),
  oldest_observable_unanswered_review: z.string().nullable().optional(),
  newest_observable_unanswered_review: z.string().nullable().optional(),
  data_status: dataStatusCoerced.optional(),
  // Gold Standard System — Sprint 0: live profile URL on the platform.
  // Captured so the audit can reference the exact profile being evaluated
  // and so the gold-standard benchmark comparison has a concrete destination.
  profile_url: z.string().nullable().optional(),
  // Sourced attribute chips the profile actually displays (payments accepted,
  // accessibility, ownership, service options). Each entry carries its own
  // evidence — never inferred from category labels. SNAP/EBT stays in its
  // dedicated fields (migration 207), never here.
  attributes: z.array(platformAttributeEntrySchema).nullable().optional(),
  // Alternate listings observed for the SAME business on this platform — a
  // duplicate/second profile under a different trading name, sharing the
  // address and phone (DS_DUPLICATE_LISTING). Carries the structured facts the
  // A8 presence plan and keyword surface plan need (name, review count, rating,
  // age) that `name_variations` (bare strings) and `same_as` (bare URLs) cannot.
  alternate_profiles: z.array(alternateProfileEntrySchema).nullable().optional(),
}).passthrough();

const googlePlatformSchema = platformSchema.extend({
  primary_category: z.string().nullable().optional(),
  additional_categories: z.array(z.string()).optional(),
  category_fit_assessment: z.string().nullable().optional(),
  displayed_name: z.string().nullable().optional(),
  displayed_address: z.string().nullable().optional(),
  displayed_phone: z.string().nullable().optional(),
  displayed_website: z.string().nullable().optional(),
  profile_issues: z.array(z.string()).optional(),
  // Product-visibility fields (Sprint 1 — Universal Recalibration)
  photo_count: coercedNumberNullable.optional(),
  photo_types: z.array(z.string()).optional(),
  special_hours_present: coercedBooleanNullableTolerant.optional(),
}).passthrough();

const platformsSchema = z.object({
  google: googlePlatformSchema.nullable().optional(),
  yelp: platformSchema.nullable().optional(),
  facebook: z.object({
    profile_status: profileStatusEnum,
    rating_or_recommendation: coercedStringNullable.optional(),
    rating: coercedNumberNullable.optional(),
    total_reviews: coercedNumberNullable.optional(),
    reviews_with_observable_response: coercedNumberNullable.optional(),
    observable_unanswered_reviews: coercedNumberNullable.optional(),
    observable_unanswered_negative_reviews: coercedNumberNullable.optional(),
    observable_unanswered_positive_reviews: coercedNumberNullable.optional(),
    observable_response_rate_percent: percentOrNumber.nullable().optional(),
    oldest_observable_unanswered_review: z.string().nullable().optional(),
    newest_observable_unanswered_review: z.string().nullable().optional(),
    data_status: dataStatusCoerced.optional(),
  }).nullable().optional(),
}).passthrough();

const combinedReviewMetricsSchema = z.object({
  observable_total_reviews: coercedNumberNullable,
  observable_reviews_with_response: coercedNumberNullable.optional(),
  observable_unanswered_reviews: coercedNumberNullable,
  observable_unanswered_negative_reviews: coercedNumberNullable,
  observable_unanswered_positive_reviews: coercedNumberNullable,
  observable_response_rate_percent: percentOrNumber.nullable().optional(),
  observable_unanswered_rate_percent: percentOrNumber.nullable().optional(),
  oldest_unanswered_review: z.string().nullable().optional(),
  newest_unanswered_review: z.string().nullable().optional(),
  counts_complete: z.boolean().optional(),
}).passthrough();

/**
 * Agents sometimes treat `website.issues` as a structured accessibility
 * report and emit objects like
 * `{ initial_url, final_url, content_loaded, access_barrier, errors }`.
 * The persisted field is a string array (downstream joins it with "; "), so
 * flatten each object into one `key=value; ...` string before validation.
 */
function stringifyIssueValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function serializeWebsiteIssue(issue: unknown): unknown {
  if (!issue || typeof issue !== 'object' || Array.isArray(issue)) return issue;
  const entries = Object.entries(issue as Record<string, unknown>);
  return entries.length === 0
    ? JSON.stringify(issue)
    : entries.map(([key, value]) => `${key}=${stringifyIssueValue(value)}`).join('; ');
}

/**
 * Normalize a parsed business_analysis payload before validation and
 * persistence. The import paths persist the raw parsed JSON rather than the
 * Zod output, so this must run on the payload itself.
 */
export function normalizeBusinessAnalysisPayload(parsed: any): any {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return parsed;
  const website = parsed.website;
  if (!website || typeof website !== 'object' || Array.isArray(website) || !Array.isArray(website.issues)) {
    return parsed;
  }

  const issues = website.issues.map(serializeWebsiteIssue);
  if (issues.every((issue: unknown, i: number) => issue === website.issues[i])) return parsed;
  return { ...parsed, website: { ...website, issues } };
}

const websiteSchema = z.object({
  url: z.string().nullable().optional(),
  status: websiteStatusEnum,
  mobile_friendly: mobileFriendlyCoerced.nullable().optional(),
  https: coercedBooleanNullableTolerant.optional(),
  contact_information_visible: coercedBooleanNullableTolerant.optional(),
  click_to_call_available: coercedBooleanNullableTolerant.optional(),
  call_to_action_present: coercedBooleanNullableTolerant.optional(),
  service_information_present: coercedBooleanNullableTolerant.optional(),
  location_information_present: coercedBooleanNullableTolerant.optional(),
  issues: z.array(z.string()).optional(),
  conversion_opportunities: z.array(z.string()).optional(),
  // Product-visibility fields (Sprint 1 — Universal Recalibration)
  has_product_browsing: coercedBooleanNullableTolerant.optional(),
  has_availability_inquiry: coercedBooleanNullableTolerant.optional(),
  has_pickup_ordering: coercedBooleanNullableTolerant.optional(),
  has_delivery_option: coercedBooleanNullableTolerant.optional(),
  // Paid online purchase on ANY verified surface — own-site checkout,
  // hosted store (Shopify/Square Online/...), order-ahead with online
  // payment, marketplace storefront. Subsumes pickup ordering.
  has_online_store: coercedBooleanNullableTolerant.optional(),
  // Provenance companions (Audit Channel Scan & Opportunity Collection spec
  // §A) — the fields stay namespaced under website.* for schema stability,
  // but evidence scope is any verified public surface; the companion names
  // the channel the determination came from (owned_site, instagram,
  // marketplace, ...). Free string, not enum — the channel vocabulary is
  // open-ended ("other" covers the tail) and a novel surface name must not
  // fail the import.
  has_product_browsing_observed_on: z.string().nullable().optional(),
  has_availability_inquiry_observed_on: z.string().nullable().optional(),
  has_pickup_ordering_observed_on: z.string().nullable().optional(),
  has_delivery_option_observed_on: z.string().nullable().optional(),
  has_online_store_observed_on: z.string().nullable().optional(),
  product_categories_visible: z.array(z.string()).optional(),
  // Category-integrated fields (template v2 Category-Integrated Variant)
  category_specific_content_present: coercedBooleanNullableTolerant.optional(),
  ordering_or_pickup_info_present: coercedBooleanNullableTolerant.optional(),
}).passthrough();

const napConsistencySchema = z.object({
  overall_status: napStatusEnum,
  canonical_name: z.string().nullable().optional(),
  canonical_address: z.string().nullable().optional(),
  // Structured canonical components — consumed by lib/canonical-nap for NAP
  // resolution. Declared (not just passthrough-tolerated) so the contract is
  // explicit; analysts may emit either the combined canonical_address or
  // these components, and the resolver handles both.
  canonical_city: z.string().nullable().optional(),
  canonical_state: z.string().nullable().optional(),
  canonical_zip: z.string().nullable().optional(),
  canonical_phone: z.string().nullable().optional(),
  // The business's published contact email (site contact page, GBP/profile
  // email field, footer) — observed evidence like canonical_phone, never
  // guessed. Feeds the seed's bound owner contact + the listing's public
  // email at seed birth and audit-sync.
  canonical_email: z.string().nullable().optional(),
  name_variations: z.array(z.string()).optional(),
  address_variations: z.array(z.string()).optional(),
  phone_variations: z.array(z.string()).optional(),
  material_issues: z.array(z.string()).optional(),
}).passthrough();

// Opening hours — canonical day-grid shape shared with
// directory_listings_list.business_hours and mkt_campaigns_list.business_hours
// (migration 296; apps/web/src/lib/business-hours.ts parses it). Emitted ONLY
// when a rendered public surface displays the business's hours — flows onto
// the seed listing via createFromCampaign (audit_data.business_hours).
const auditDayHoursSchema = z.object({
  open: z.string(),
  close: z.string(),
  closed: z.boolean().optional(),
}).passthrough();

const auditBusinessHoursSchema = z.object({
  monday: auditDayHoursSchema.nullable().optional(),
  tuesday: auditDayHoursSchema.nullable().optional(),
  wednesday: auditDayHoursSchema.nullable().optional(),
  thursday: auditDayHoursSchema.nullable().optional(),
  friday: auditDayHoursSchema.nullable().optional(),
  saturday: auditDayHoursSchema.nullable().optional(),
  sunday: auditDayHoursSchema.nullable().optional(),
  timezone: z.string().nullable().optional(),
}).passthrough();

const reviewExampleSchema = z.object({
  platform: z.string(),
  rating: coercedNumberNullable,
  date: z.string().nullable().optional(),
  complaint_summary: z.string(),
  response_status: z.string().nullable().optional(),
  verification_status: z.string().nullable().optional(),
}).passthrough();

const reviewThemeSchema = z.object({
  theme: z.string(),
  observed_frequency: z.string().nullable().optional(),
  supporting_review_count: coercedNumberNullable.optional(),
  summary: z.string().nullable().optional(),
}).passthrough();

const digitalOpportunityScoreSchema = z.object({
  score: coercedNumber,
  classification: z.string().optional(),
  components: z.object({
    google_profile_maintenance: coercedNumberNullable.optional(),
    review_response_opportunity: coercedNumberNullable.optional(),
    unanswered_negative_reviews: coercedNumberNullable.optional(),
    website_opportunity: coercedNumberNullable.optional(),
    nap_consistency: coercedNumberNullable.optional(),
  }).passthrough().optional(),
  rationale: z.string().nullable().optional(),
}).passthrough();

const estimatedFeeSchema = z.object({
  minimum: coercedNumberNullable,
  maximum: coercedNumberNullable,
  currency: z.string().optional(),
}).passthrough();

const dataQualitySchema = z.object({
  confidence: confidenceEnum,
  verified_fields: z.array(z.string()).optional(),
  unavailable_fields: z.array(z.string()).optional(),
  conflicts: z.array(z.string()).optional(),
  limitations: z.array(z.string()).optional(),
}).passthrough();

const sourceSchema = z.object({
  platform: z.string(),
  source_type: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  accessed_date: z.string().nullable().optional(),
}).passthrough();

// ---- Category-integrated nested schemas (template v2 Category-Integrated Variant) ----

const specializedSourceSchema = z.object({
  source: z.string(),
  tier: coercedNumberNullable.optional(),
  source_type: z.string().nullable().optional(),
  consulted: coercedBooleanNullable.optional(),
  findings: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  accessed_date: z.string().nullable().optional(),
}).passthrough();

const alignmentScoringSchema = z.object({
  misalignment_index: coercedNumberNullable.optional(),
  // Nullable so the audit can distinguish "not computed" (no rating data on any
  // platform) from "computed as BALANCED_HEALTHY". See
  // AUDIT_PLATFORM_AVAILABILITY_CONTROL_SPEC §6.3 (B3).
  action_classification: actionClassificationEnum.nullable().optional(),
  // Nullable for the same "not computable" case as action_classification —
  // when no platform rating could be verified there is no index to derive a
  // disposition from, so null is the honest emission.
  lead_disposition: leadDispositionEnum.nullable().optional(),
  primary_outreach_hook: z.string().nullable().optional(),
  alignment_breakdown: z.object({
    admin_score: coercedNumberNullable.optional(),
    public_sentiment_score: coercedNumberNullable.optional(),
    delta: coercedNumberNullable.optional(),
  }).passthrough().optional(),
}).passthrough();

const operationalStatusSchema = z.object({
  status: operationalStatusEnum.optional(),
  last_activity_evidence: z.string().nullable().optional(),
  last_activity_date: z.string().nullable().optional(),
  evidence_sources: z.array(z.string()).optional(),
}).passthrough();

const competitiveBenchmarkSchema = z.object({
  business_name: z.string(),
  store_format: z.string().nullable().optional(),
  geographic_reach: z.string().nullable().optional(),
  product_breadth: productBreadthEnum.nullable().optional(),
  prepared_food_component: coercedBooleanNullable.optional(),
  delivery_model: deliveryModelEnum.nullable().optional(),
  regional_specialization: z.string().nullable().optional(),
  google_rating: coercedNumberNullable.optional(),
  google_review_count: coercedNumberNullable.optional(),
  yelp_rating: coercedNumberNullable.optional(),
  yelp_review_count: coercedNumberNullable.optional(),
  profile_completeness_score: coercedNumberNullable.optional(),
  format_context_note: z.string().nullable().optional(),
  specialization_evidence_direct: coercedBooleanNullable.optional(),
}).passthrough();

// ---- Gold Standard gap analysis + quality gate results (Sprint 0) ----

/**
 * Gap analysis entry — a single field where the business's actual value
 * differs from the gold-standard expected value. Produced by the audit
 * prompt when a gold-standard benchmark is injected.
 */
const gapAnalysisEntrySchema = z.object({
  platform: z.string().optional(),
  field: z.string(),
  // `expected`/`actual` may be a string (e.g. "African grocery store"), a
  // boolean (presence fields like hours_present/website_present), a number
  // (count fields like photo_count), an array of strings/numbers/booleans
  // (multi-value fields like additional_categories), or null when not
  // verifiable.
  expected: z.union([z.string(), z.boolean(), z.number(), z.array(z.union([z.string(), z.boolean(), z.number()]))]).nullable().optional(),
  actual: z.union([z.string(), z.boolean(), z.number(), z.array(z.union([z.string(), z.boolean(), z.number()]))]).nullable().optional(),
  gap_description: z.string().nullable().optional(),
  severity: z.enum(['non_negotiable', 'recommended']).optional(),
}).passthrough();

const gapAnalysisSchema = z.object({
  gaps: z.array(gapAnalysisEntrySchema).optional(),
  summary: z.string().nullable().optional(),
}).passthrough();

/**
 * Quality gate result — whether a specific gold-standard quality gate
 * passed or failed for this business. Produced by the audit prompt when
 * a gold-standard benchmark is injected.
 */
const qualityGateResultSchema = z.object({
  platform: z.string().optional(),
  gate: z.string(),
  passed: z.boolean().nullable().optional(),
  severity: z.enum(['non_negotiable', 'recommended']).optional(),
  notes: z.string().nullable().optional(),
}).passthrough();

const qualityGateResultsSchema = z.object({
  results: z.array(qualityGateResultSchema).optional(),
  summary: z.string().nullable().optional(),
}).passthrough();

// ---- Platform Availability Verification (render controls) ----

/**
 * Render control entry — records the outcome of attempting to load a
 * business's profile on a platform relative to a gold-standard control
 * business on the same platform. Produced by the audit prompt when the
 * Platform Availability Verification directive is present.
 *
 * `determination` is the render-level outcome (attributable to the
 * business vs. the platform/analyst). `data_status` on the platform
 * object reflects what content was observed; `determination` reflects
 * whether the render failure is attributable. See the spec's
 * determination ↔ data_status mapping rule (§5).
 */
const renderControlDeterminationEnum = z.enum([
  'business_specific_failure',
  'platform_available',
  // 'restricted' — existence verified, public render denied (private/
  // unpublished, login-gated basic data, search-suppressed). Maps to
  // platform data_status 'restricted' + DS_PROFILE_NOT_PUBLIC.
  'restricted',
  'unable_to_verify',
]);

const renderControlAccessBarrierEnum = z.enum([
  'none',
  'js_required',
  'bot_defense',
  'captcha',
  'login_wall',
  'rate_limit',
  'timeout',
  'not_attempted',
]);

const renderControlSchema = z.object({
  platform: z.string(),
  business_profile_url: z.string().nullable().optional(),
  business_rendered: z.boolean().nullable().optional(),
  control_business: z.string().nullable().optional(),
  control_url: z.string().nullable().optional(),
  control_rendered: z.boolean().nullable().optional(),
  access_barrier: renderControlAccessBarrierEnum.nullable().optional(),
  determination: renderControlDeterminationEnum,
}).passthrough();

// ---- Channel & Offer Scan + Observed Assets ----
// (docs/AUDIT_CHANNEL_SCAN_AND_OPPORTUNITY_COLLECTION_SPEC.md §B/§C)
// channels_scanned is the per-surface evidence ledger; observed_assets is
// the deduplicated cross-surface roll-up of what the business already does
// well. Both optional on this SHARED schema — REQUIRED at prompt level
// (emit [] when nothing qualifies) on templates carrying the blocks.

const evidenceConfidenceEnum = z.enum([
  'verified_on_surface',
  'inferred',
  'verify_with_owner',
]);

const channelScanEntrySchema = z.object({
  // Free string — the prompt documents the channel vocabulary (instagram,
  // marketplace, locator, registry, ...) but "other" covers an open tail.
  channel: z.string(),
  url: z.string().nullable().optional(),
  rendered: z.boolean().nullable().optional(),
  access_barrier: renderControlAccessBarrierEnum.nullable().optional(),
  offers_observed: z.array(z.string()).optional(),
  notable_activity: z.array(z.string()).optional(),
  fulfillment_modes: z.array(z.string()).optional(),
  payment_modes: z.array(z.string()).optional(),
  availability_channel: z.string().nullable().optional(),
  last_activity: z.string().nullable().optional(),
  confidence: evidenceConfidenceEnum.nullable().optional(),
}).passthrough();

// Opportunity Sentiment (spec §F) — reviews as a context source, not an
// audience metric. `class` is the opportunity taxonomy; `observation` is the
// operational fact the reviews establish. Evidence, not impression.
const sentimentContextEntrySchema = z.object({
  class: z.enum(['logistics', 'demand', 'gaps', 'infrastructure']),
  observation: z.string(),
  evidence: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  confidence: evidenceConfidenceEnum.nullable().optional(),
}).passthrough();

const observedAssetEntrySchema = z.object({
  asset: z.string(),
  evidence: z.string().nullable().optional(),
  source_url: z.string().nullable().optional(),
  observed_on: z.string().nullable().optional(),
  also_seen_on: z.array(z.string()).optional(),
  confidence: evidenceConfidenceEnum.nullable().optional(),
  underexposed: z.boolean().nullable().optional(),
  underexposure_note: z.string().nullable().optional(),
}).passthrough();

// ---- Market intel sidebar fields (Seed Market Intel Sidebar — Phase 0) ----

/**
 * A single business-specific growth opportunity synthesized by the audit
 * from `gap_analysis`, relevant `market_gaps`, and
 * `website.conversion_opportunities`. Ranked by impact (HIGH first).
 *
 * Optional — only present when the audit prompt's market-context binding
 * ran (category + location intelligence injected). Pre-change audits do
 * not have it; the sidebar falls back to `gap_analysis.gaps.length`
 * (§8.5.4) until re-audits land.
 */
const marketOpportunityEntrySchema = z.object({
  title: z.string(),
  description: z.string().nullable().optional(),
  impact: z.enum(['HIGH', 'MEDIUM', 'LOW']),
}).passthrough();

/**
 * One entry per `category_signals` item, evaluated by the audit for THIS
 * business. `met` is the audit's verdict against observed evidence; the
 * frontend never joins signals to evidence itself.
 *
 * Optional — only present when the audit prompt's category-context binding
 * ran. Absent → the "How It Stacks Up" card renders `available: false`
 * (teaser copy: "Category signal evaluation pending").
 */
const signalChecklistEntrySchema = z.object({
  signal: z.string(),
  met: z.boolean().nullable().optional(),
  evidence: z.string().nullable().optional(),
}).passthrough();

/**
 * One problem → solution pair the operator can deploy verbatim in outreach
 * (Triage & Repair Outreach Problems spec). `problem` is the consequence-first
 * statement; `regular`/`hook` are the two spoken lines; `solution` is a
 * high-level fix summary (not a named package); `evidence` is the audit
 * observation grounding the pair; `outreach_use` is the deployment guidance.
 *
 * Optional — business_analysis is a SHARED schema (audit templates,
 * mpt-seed-seek-001, the review-response template). Only templates whose body
 * carries an "Operator Outreach Problems & Solutions" directive emit it.
 * .min(1) applies when present — emit the field or omit it entirely; an empty
 * array is invalid (matches market_opportunities / signal_checklist).
 */
const outreachProblemEntrySchema = z.object({
  problem: z.string(),
  regular: z.string(),
  hook: z.string(),
  solution: z.string(),
  evidence: z.string(),
  outreach_use: z.string(),
}).passthrough();

// ---- Top-level schema ----

/**
 * Signal-capture contract upgrade (migration 384 / SIGNAL_CAPTURE_INVENTORY
 * sprint). Entries may be bare code strings (legacy / minimal compliance) or
 * objects carrying the model-authored narrative, the actual URL that
 * triggered the signal, an evidence citation, and the remediation
 * opportunity. Bare strings remain valid — an ungrounded signal is more
 * valuable than a missing one — but capture marks them context_quality 'bare'.
 */
export const detectedSignalEntrySchema = z.object({
  code: z.string().min(1),
  narrative: z.string().min(1),
  subject_url: z.string().nullable().optional(),
  evidence: z.string().nullable().optional(),
  opportunity: z.string().nullable().optional(),
  platforms: z.array(z.string()).optional(),
}).passthrough();

export type DetectedSignalEntry = z.infer<typeof detectedSignalEntrySchema>;

export const businessAnalysisSchema = z.object({
  audit_metadata: auditMetadataSchema,
  detected_signals: z.array(z.union([z.string(), detectedSignalEntrySchema])).optional(),
  // Product-visibility classification (Sprint 1 — Universal Recalibration)
  business_type: z.enum(['service', 'product', 'hybrid', 'unable_to_verify']).nullable().optional(),
  summary: z.string(),
  // Public-safe narrative for directory listing pages (Phase 1.2 — SEO enrichment)
  // Excludes all Tier C content (scores, tiers, deficiencies, recommendations).
  public_narrative: z.string().nullable().optional(),
  platforms: platformsSchema,
  specialized_sources_audited: z.array(specializedSourceSchema).optional(),
  // Channel & Offer Scan — per-surface evidence ledger for non-owned
  // surfaces (social, marketplace, directory, locator, registry). Entries
  // for primary platforms must agree with render_controls/platforms.{p}.
  channels_scanned: z.array(channelScanEntrySchema).optional(),
  // Observed Assets — deduplicated cross-surface roll-up of verified
  // strengths/offers. underexposed/underexposure_note/confidence are
  // internal-only and never render publicly.
  observed_assets: z.array(observedAssetEntrySchema).optional(),
  combined_review_metrics: combinedReviewMetricsSchema.optional(),
  alignment_scoring: alignmentScoringSchema.optional(),
  website: websiteSchema,
  nap_consistency: napConsistencySchema,
  // Opening hours observed on a rendered public surface (GBP hours block,
  // the business's own site, a directory profile). Canonical day grid —
  // carried onto the seed listing at "Add to place listing" and shown
  // publicly with field provenance. null when no surface displays hours.
  business_hours: auditBusinessHoursSchema.nullable().optional(),
  operational_status: operationalStatusSchema.optional(),
  competitive_benchmarks: z.array(competitiveBenchmarkSchema).optional(),
  unanswered_negative_review_examples: z.array(reviewExampleSchema).optional(),
  negative_review_themes: z.array(reviewThemeSchema).optional(),
  // Opportunity Sentiment (§F) — the positive half of review content (the
  // negative half had the only theme collection) plus the opportunity-bearing
  // context that is neither a strength nor a defect. Never public_narrative
  // material as deficiency language; neither influences the footprint side.
  positive_review_themes: z.array(reviewThemeSchema).optional(),
  sentiment_context: z.array(sentimentContextEntrySchema).optional(),
  digital_opportunity_score: digitalOpportunityScoreSchema,
  high_attention: z.boolean(),
  high_attention_reasons: z.array(z.string()).optional(),
  // Nullable + optional so the coverage gate (applyRenderControlCoverageGate)
  // can suppress the tier when the render-control coverage is too low for the
  // assessment to mean anything — an emitted tier_3 on an unassessable audit
  // reads as a real assessment. See
  // AUDIT_PLATFORM_AVAILABILITY_CONTROL_SPEC §6.4 (B4).
  recommended_tier: tierEnum.nullable().optional(),
  tier_rationale: z.string().nullable().optional(),
  estimated_monthly_service_fee: estimatedFeeSchema.optional(),
  recommended_services: z.array(z.string()).optional(),
  // Advisory attribute-chip recommendations — chips the owner could enable
  // per platform, derived from gold-standard expected attributes, category
  // intelligence attribute lists, and verified audit evidence. Distinct
  // from platforms.{platform}.attributes, which is the sourced inventory of
  // chips the profile actually displays.
  recommended_attributes: z.array(recommendedAttributeEntrySchema).optional(),
  data_quality: dataQualitySchema,
  sources: z.array(sourceSchema).optional(),
  // Gold Standard System — Sprint 0: gap analysis + quality gate results.
  // These are optional — only present when a gold-standard benchmark was
  // injected into the audit prompt. The audit compares the business's
  // actual profile against the gold-standard expected fields and quality
  // gates, producing structured gaps and pass/fail results.
  gap_analysis: gapAnalysisSchema.optional(),
  quality_gate_results: qualityGateResultsSchema.optional(),
  // Seed Market Intel Sidebar — Phase 0: business-specific growth
  // opportunities + per-signal evaluation. Both optional — populated ONLY
  // when the market-context (category + location intelligence) binding ran.
  // Pre-change audits do not have them; the sidebar falls back to
  // gap_analysis.gaps.length for the opportunity count and renders the
  // signal checklist card as `available: false` (§8.5.4).
  market_opportunities: z.array(marketOpportunityEntrySchema).optional(),
  signal_checklist: z.array(signalChecklistEntrySchema).optional(),
  // Platform Availability Verification — render control records. Optional;
  // only present when the Platform Availability Verification directive ran
  // (i.e. a Gold Standard block was injected). Each entry records the
  // business profile render outcome relative to a gold-standard control
  // on that platform. See spec §5 for the determination ↔ data_status
  // mapping rule.
  render_controls: z.array(renderControlSchema).optional(),
  // Operator Outreach Problems & Solutions — 1–3 problem → solution pairs the
  // operator deploys verbatim in outreach. Optional on this shared schema
  // (prompt-level contract: only templates carrying the directive emit it).
  // When present, .min(1) — never an empty array.
  outreach_problems: z.array(outreachProblemEntrySchema).min(1).optional(),
  // Operator Benefits — 2–5 owner-speakable benefit statements (the upside
  // counterpart to outreach_problems, same level in the briefings). Optional
  // like outreach_problems: only templates carrying the directive emit it.
  // When present, .min(2) — never a one-line or empty array; the ≤5 cap is
  // prompt-level.
  benefits: z.array(z.string()).min(2).optional(),
}).passthrough();

export type BusinessAnalysisOutput = z.infer<typeof businessAnalysisSchema>;

// ---- Render-control coverage gate (§6.4) ----

/**
 * Minimum share of attempted render controls that must have rendered for the
 * audit's tier assessment to be meaningful. Below this the audit could not
 * observe enough platforms to justify a tier, so `recommended_tier` and
 * `estimated_monthly_service_fee` are suppressed rather than emitted — an
 * emitted `tier_3` on an unassessable audit reads as a real assessment.
 *
 * See AUDIT_PLATFORM_AVAILABILITY_CONTROL_SPEC §6.4.
 */
export const MIN_RENDER_CONTROL_COVERAGE_FOR_TIER = 0.5;

/**
 * τ_gap — the signal-weight floor below which a platform's absence is inert
 * (CATEGORY_PLATFORM_SIGNAL_WEIGHT_SPEC §7). A platform whose resolved
 * signal_weight for the category falls below this is not a signal surface:
 * its `unable_to_verify` is excluded from the coverage denominator and its
 * `business_specific_failure` cannot emit DS_MISSING_PROFILE.
 *
 * PROVISIONAL — calibration deferred to a real national sample (spec §10).
 */
export const MIN_SIGNAL_WEIGHT_FOR_GAP = 0.3;

export interface RenderControlCoverage {
  /** Controls attempted (raw count, unweighted). */
  attempted: number;
  /** Controls whose control business rendered (raw count, unweighted). */
  rendered: number;
  /**
   * The effective coverage rate the gate reads: weighted when platform
   * signal weights were supplied, uniform otherwise. Rounded to 2dp; 0 when
   * nothing signal-bearing was attempted.
   */
  rate: number;
  /** True when the tier + fee were suppressed for insufficient coverage. */
  tier_suppressed: boolean;
  /** Sum of attempted platforms' signal weights (weighted mode only). */
  weighted_attempted?: number;
  /** Sum of rendered platforms' signal weights (weighted mode only). */
  weighted_rendered?: number;
  /**
   * Controls excluded as inert — `unable_to_verify` on a platform below
   * MIN_SIGNAL_WEIGHT_FOR_GAP (weighted mode only).
   */
  inert_controls?: number;
}

/**
 * Compute render-control coverage and suppress the tier/fee when it is too low.
 *
 * Only applies when `render_controls` is present and non-empty. Audits run
 * without a gold-standard control set (no `render_controls`) keep today's
 * behaviour exactly — the gate never subtracts where no control existed
 * (spec §8 Regression).
 *
 * When `platformSignalWeights` is supplied (resolved signal_weight per
 * platform, Phase 6), each control contributes its platform's weight instead
 * of a uniform 1: failing to render Google (0.95) tanks coverage while
 * failing Yelp (0.20) barely moves it — and an `unable_to_verify` on a
 * platform below MIN_SIGNAL_WEIGHT_FOR_GAP is inert, excluded from the
 * denominator entirely. A platform absent from the map weighs 0. Omit the
 * map and the gate is byte-identical to the pre-weight model.
 *
 * Mutates and returns the passed audit object so callers can apply it inline
 * on the parsed payload before it is persisted.
 */
export function applyRenderControlCoverageGate<T extends Record<string, any>>(
  audit: T,
  platformSignalWeights?: Record<string, number>,
): T {
  const a = audit as Record<string, any>;
  const controls = Array.isArray(a.render_controls) ? a.render_controls : null;
  if (!controls || controls.length === 0) return audit;

  const round2 = (n: number) => Math.round(n * 100) / 100;
  let rate: number;
  let weighted: { attempted: number; rendered: number; inert: number } | null = null;

  if (platformSignalWeights) {
    let attemptedW = 0;
    let renderedW = 0;
    let inert = 0;
    for (const rc of controls) {
      const w = platformSignalWeights[normalizeSignalPlatformKey(rc?.platform) ?? ''] ?? 0;
      // Inert — an unverifiable read on a platform that is not a signal
      // surface for this category says nothing (spec §7).
      if (rc?.determination === 'unable_to_verify' && w < MIN_SIGNAL_WEIGHT_FOR_GAP) {
        inert += 1;
        continue;
      }
      attemptedW += w;
      if (rc?.control_rendered === true) renderedW += w;
    }
    rate = attemptedW > 0 ? round2(renderedW / attemptedW) : 0;
    weighted = { attempted: round2(attemptedW), rendered: round2(renderedW), inert };
  } else {
    const attempted = controls.length;
    const rendered = controls.filter((rc: any) => rc?.control_rendered === true).length;
    rate = round2(rendered / attempted);
  }

  const tierSuppressed = rate < MIN_RENDER_CONTROL_COVERAGE_FOR_TIER;

  if (tierSuppressed) {
    a.recommended_tier = null;
    delete a.estimated_monthly_service_fee;
  }

  a.render_control_coverage = {
    attempted: controls.length,
    rendered: controls.filter((rc: any) => rc?.control_rendered === true).length,
    rate,
    tier_suppressed: tierSuppressed,
    ...(weighted
      ? {
          weighted_attempted: weighted.attempted,
          weighted_rendered: weighted.rendered,
          inert_controls: weighted.inert,
        }
      : {}),
  } satisfies RenderControlCoverage;

  return audit;
}

export const BUSINESS_ANALYSIS_SCHEMA_NAME = 'business_analysis' as const;

/**
 * Human-readable description of the business_analysis output shape,
 * suitable for appending to a prompt sent to an external agent.
 * Kept in sync with `businessAnalysisSchema` above.
 */
export const BUSINESS_ANALYSIS_PROMPT_SUFFIX = `

Return your response as JSON matching this exact schema:
{
  "audit_metadata": {
    "audit_date": "<ISO date>",
    "requested_business": {
      "business_name": "<string>",
      "city": "<string>",
      "state": "<string>",
      "category": "<string>",
      "address": "<string|null>",
      "phone": "<string|null>"
    },
    "matched_business": {
      "business_name": "<string>",
      "category": "<string|null>",
      "store_format": "grocery|grocery_plus_prepared_foods|bakery|butcher|restaurant|caterer|wholesaler|beauty_retailer|online_seller|service|unknown",
      "hybrid_role": "<string|null>",
      "address": "<string|null>",
      "phone": "<string|null>",
      "website": "<string|null>",
      "email": "<string|null>"
    },
    "identity_status": "confirmed|ambiguous|mismatched",
    "identity_confidence": "high|medium|low",
    "identity_corroboration_sources": ["<string>", ...],
    "limitations": ["<string>", ...]
  },
  "detected_signals": ["<signal_code>", ...],
  "summary": "<one concise paragraph>",
  "platforms": {
    "google": {
      "profile_status": "claimed|likely_claimed|unclaimed|likely_unclaimed|unable_to_verify",
      "rating": <number|null>,
      "total_reviews": <number|null>,
      "reviews_with_observable_response": <number|null>,
      "observable_unanswered_reviews": <number|null>,
      "observable_unanswered_negative_reviews": <number|null>,
      "observable_unanswered_positive_reviews": <number|null>,
      "observable_response_rate_percent": <number|null>,
      "oldest_observable_unanswered_review": "<string|null>",
      "newest_observable_unanswered_review": "<string|null>",
      "primary_category": "<string|null>",
      "additional_categories": ["<string>", ...],
      "category_fit_assessment": "<string|null>",
      "displayed_name": "<string|null>",
      "displayed_address": "<string|null>",
      "displayed_phone": "<string|null>",
      "displayed_website": "<string|null>",
      "profile_issues": ["<string>", ...],
      "attributes": [
        { "key": "<snake_case_key>", "label": "<display label>",
          "source_url": "<url or null>", "as_of": "<ISO date or null>" }
      ],
      "alternate_profiles": [
        { "name": "<other trading name for THIS business>", "url": "<profile url or null>",
          "category": "<string|null>", "rating": <number|null>, "review_count": <number|null>,
          "first_seen": "<string|null>", "plus_code": "<string|null>" }
      ],
      "data_status": "complete|partial|unavailable|unable_to_verify|restricted"
    },
    "yelp": { ...same per-platform structure minus primary_category/additional_categories/category_fit_assessment... },
    "facebook": { "profile_status": "...", "rating_or_recommendation": "<string|null>", ...same per-platform structure... }
  },
  "specialized_sources_audited": [
    { "source": "<string>", "tier": <number>, "source_type": "<string>", "consulted": <boolean>, "findings": "<string>", "url": "<string|null>", "accessed_date": "<string|null>" }
  ],
  "combined_review_metrics": {
    "observable_total_reviews": <number|null>,
    "observable_reviews_with_response": <number|null>,
    "observable_unanswered_reviews": <number|null>,
    "observable_unanswered_negative_reviews": <number|null>,
    "observable_unanswered_positive_reviews": <number|null>,
    "observable_response_rate_percent": <number|null>,
    "observable_unanswered_rate_percent": <number|null>,
    "oldest_unanswered_review": "<string|null>",
    "newest_unanswered_review": "<string|null>",
    "counts_complete": <boolean>
  },
  "alignment_scoring": {
    "misalignment_index": <number|null>,
    "action_classification": "ADMIN_NEGLECT|CORPORATE_SHIELD|CRITICAL_DISTRESS|BALANCED_HEALTHY|null",
    "lead_disposition": "HIGH_PRIORITY_OUTREACH|DISCARD|REHABILITATION_OUTREACH|STANDARD_OUTREACH|null",
    "primary_outreach_hook": "<string>",
    "alignment_breakdown": { "admin_score": <number|null>, "public_sentiment_score": <number|null>, "delta": <number|null> }
  },
  "website": {
    "url": "<string|null>",
    "status": "working|broken|none_found|social_media_only|hijacked|unable_to_verify",
    "mobile_friendly": "yes|likely|no|unable_to_verify" (use "yes" when confirmed mobile-friendly; do NOT use "verified"),
    "https": <boolean|null> (null when unable to verify),
    "contact_information_visible": <boolean|null> (null when unable to verify),
    "click_to_call_available": <boolean|null> (null when unable to verify),
    "call_to_action_present": <boolean|null> (null when unable to verify),
    "service_information_present": <boolean|null> (null when unable to verify),
    "location_information_present": <boolean|null> (null when unable to verify),
    "category_specific_content_present": "yes|likely|no|unable_to_verify" (null when unable to verify),
    "ordering_or_pickup_info_present": "yes|likely|no|unable_to_verify" (null when unable to verify),
    "issues": ["<string>", ...],
    "conversion_opportunities": ["<string>", ...]
  },
  "nap_consistency": {
    "overall_status": "consistent|minor_variations|major_inconsistencies|unable_to_verify",
    "canonical_name": "<string|null>",
    "canonical_address": "<string|null>",
    "canonical_phone": "<string|null>",
    "canonical_email": "<string|null — the business's published contact email when a rendered surface displays it; null otherwise>",
    "name_variations": ["<string>", ...],
    "address_variations": ["<string>", ...],
    "phone_variations": ["<string>", ...],
    "material_issues": ["<string>", ...]
  },
  "business_hours": {
    "monday": { "open": "09:00", "close": "18:00", "closed": false },
    "...": "<one entry per weekday the observed surface lists, monday–sunday>",
    "sunday": { "open": "09:00", "close": "18:00", "closed": true },
    "timezone": "<IANA zone or null — only when the source names it>"
  },
  "operational_status": {
    "status": "active|likely_active|inactive|unable_to_verify",
    "last_activity_evidence": "<string|null>",
    "last_activity_date": "<string|null>",
    "evidence_sources": ["<string>", ...]
  },
  "competitive_benchmarks": [
    {
      "business_name": "<string>",
      "store_format": "<string>",
      "geographic_reach": "<string>",
      "product_breadth": "narrow|moderate|broad",
      "prepared_food_component": <boolean>,
      "delivery_model": "none|marketplace|direct|both|unknown",
      "regional_specialization": "<string|null>",
      "google_rating": <number|null>,
      "google_review_count": <number|null>,
      "yelp_rating": <number|null>,
      "yelp_review_count": <number|null>,
      "profile_completeness_score": <number 0-10>,
      "format_context_note": "<string>",
      "specialization_evidence_direct": <boolean>
    }
  ],
  "unanswered_negative_review_examples": [
    { "platform": "<string>", "rating": <number|null>, "date": "<string|null>", "complaint_summary": "<string>", "response_status": "<string|null>", "verification_status": "<string|null>" }
  ],
  "negative_review_themes": [
    { "theme": "<string>", "observed_frequency": "<string|null>", "supporting_review_count": <number|null>, "summary": "<string|null>" }
  ],
  "digital_opportunity_score": {
    "score": <integer 0-10>,
    "classification": "<string>",
    "components": {
      "google_profile_maintenance": <number>,
      "review_response_opportunity": <number>,
      "unanswered_negative_reviews": <number>,
      "website_opportunity": <number>,
      "nap_consistency": <number>
    },
    "rationale": "<string>"
  },
  "high_attention": <boolean>,
  "high_attention_reasons": ["<string>", ...],
  "recommended_tier": "tier_1|tier_2|tier_3|null",
  "tier_rationale": "<string>",
  "estimated_monthly_service_fee": { "minimum": <number>, "maximum": <number>, "currency": "<string>" },
  "recommended_services": ["<string>", ...],
  "recommended_attributes": [
    { "key": "<snake_case_key>", "label": "<display label>", "platform": "<string|null>",
      "basis": "gold_standard_expected|category_intelligence|audit_evidence",
      "rationale": "<string|null>", "current_state": "not_observed|unverifiable|verify_with_owner" }
  ],
  "data_quality": {
    "confidence": "high|medium|low",
    "verified_fields": ["<string>", ...],
    "unavailable_fields": ["<string>", ...],
    "conflicts": ["<string>", ...],
    "limitations": ["<string>", ...]
  },
  "sources": [
    { "platform": "<string>", "source_type": "<string|null>", "url": "<string|null>", "accessed_date": "<string|null>" }
  ],
  "business_type": "service|product|hybrid|unable_to_verify" (classify the business: 'service' for service businesses like HVAC/plumbing/dental, 'product' for inventory businesses like grocery stores/bakeries/pharmacies, 'hybrid' for businesses with both service and product components like restaurants/caterers, 'unable_to_verify' when the business model is unclear),
  "gap_analysis": {
    "gaps": [
      { "platform": "<string>", "field": "<string>", "expected": "<string|boolean|number|<array>|null>", "actual": "<string|boolean|number|<array>|null>", "gap_description": "<string>", "severity": "non_negotiable|recommended" }
    ],
    "summary": "<string>"
  },
  "quality_gate_results": {
    "results": [
      { "platform": "<string>", "gate": "<string>", "passed": <boolean>, "severity": "non_negotiable|recommended", "notes": "<string>" }
    ],
    "summary": "<string>"
  },
  "market_opportunities": [
    { "title": "<string>", "description": "<string>", "impact": "HIGH|MEDIUM|LOW" }
  ],
  "signal_checklist": [
    { "signal": "<string>", "met": <boolean|null>, "evidence": "<string|null>" }
  ],
  "render_controls": [
    { "platform": "<string>", "business_profile_url": "<string|null>", "business_rendered": <boolean|null>, "control_business": "<string|null>", "control_url": "<string|null>", "control_rendered": <boolean|null>, "access_barrier": "none|js_required|bot_defense|captcha|login_wall|rate_limit|timeout|not_attempted", "determination": "business_specific_failure|platform_available|unable_to_verify" }
  ],
  "outreach_problems": [
    { "problem": "<the problem as the prospect experiences it — the business consequence>",
      "regular": "<the plain professional line that raises this problem>",
      "hook": "<the alternative line — same fact, earns attention>",
      "solution": "<high-level summary of the fix — what gets done, not a named package>",
      "evidence": "<the audit-data observation that grounds this problem: platform + observed fact>",
      "outreach_use": "<how the operator deploys this pair — cold-call opener, email hook, objection response>" }
  ],
  "benefits": ["<one-sentence benefit the owner gains from the fix — helpful analyst voice, grounded in this audit>", ...]
}

GOLD STANDARD FIELDS (assess when a GOLD STANDARD BENCHMARK section is present in the prompt):
- platforms.{platform}.profile_url: "<string|null>" — the LIVE profile URL on each platform (e.g. "https://www.google.com/maps/place/..."). Always capture this.
- gap_analysis: compare the business's actual profile against the gold-standard expected fields. For each field where the business's actual value differs from the expected value, produce a gap entry with the platform, field name, expected value, actual value, gap description, and severity (non_negotiable or recommended). The expected and actual values may be a string (e.g. "African grocery store"), a boolean (presence fields like hours_present/website_present — use true/false), a number (count fields like photo_count), an array of strings/numbers/booleans (multi-value fields like additional_categories — use a JSON array such as ["Grocery store", "International grocery store"]), or null when not verifiable.
- quality_gate_results: for each gold-standard quality gate, record whether the business passed or failed, with the platform, gate name, passed boolean, severity, and notes.
- render_controls: for each platform in scope where a render control was attempted, record the business profile URL requested and whether it rendered, the control business name and control URL and whether it rendered, the access barrier (none|js_required|bot_defense|captcha|login_wall|rate_limit|timeout|not_attempted), and the determination (business_specific_failure|platform_available|unable_to_verify). Emit DS_MISSING_PROFILE ONLY when determination is business_specific_failure on a primary platform (google, yelp, facebook, bbb). Non-primary platforms (bing, apple_maps, etc.) record the determination but emit no signal.

MARKET INTEL OUTPUT FIELDS:
- market_opportunities: business-specific growth opportunities synthesized from gap_analysis, relevant market_gaps (when a MARKET CONTEXT section was injected), website.conversion_opportunities, and observed_assets entries where underexposed is true. Each entry: { "title": short label, "description": one-sentence rationale, "impact": "HIGH"|"MEDIUM"|"LOW" }. Rank by impact (HIGH first). Emit whenever audit findings ground an opportunity — omit entirely (and note the suppression in data_quality.limitations) when nothing grounds one.
- signal_checklist: one entry per category_signals item, evaluated for THIS business. Each entry: { "signal": the signal label, "met": true|false|null (null when unable to verify), "evidence": one-sentence observed evidence or null }. The audit performs the evaluation against observed evidence — do not join signals to evidence generically. Omit the field entirely when no category context was injected and name it in data_quality.limitations.

OUTREACH PROBLEMS FIELD (conditional — populate ONLY when the prompt body contains an Operator Outreach Problems & Solutions directive):
- outreach_problems: 1–3 problem → solution pairs the operator can use directly in outreach to the prospect — the most painful problems, ranked by severity. Each entry: { "problem": the problem as the prospect experiences it (business consequence, not a technical label), "regular": the plain professional line that raises it, "hook": the alternative line — same fact, pattern-interrupt delivery, "solution": high-level summary of the fix (not a named package), "evidence": the audit-data observation grounding the problem (platform + observed fact), "outreach_use": how the operator deploys the pair (cold-call opener, email hook, objection response) }. Omit the field entirely when the prompt body carries no such directive — do not emit an empty array.

BENEFITS FIELD (conditional — populate ONLY when the prompt body contains an Operator Benefits directive):
- benefits: 2–5 one-sentence benefit statements the owner gains from the fix this playbook delivers — the upside counterpart to outreach_problems, written in the voice of a helpful, knowledgeable analyst speaking to the store owner. Grounded in this audit's findings plus the category intelligence and market context blocks. Omit the field entirely when the prompt body carries no such directive — do not emit an empty array.

PRODUCT-VISIBILITY FIELDS (assess for all businesses, especially product/inventory types; evidence scope is ANY verified public surface — owned site, social profile or post, marketplace, directory chip):
- website.has_product_browsing: <boolean|null> — can customers browse products or categories on any verified public surface? (null when no rendered surface addresses it; false ONLY on an explicit negative statement)
- website.has_availability_inquiry: <boolean|null> — is there a way to check if a specific product is in stock (WhatsApp, SMS, DM, click-to-call, web form)?
- website.has_pickup_ordering: <boolean|null> — can customers order online for pickup on any verified public surface?
- website.has_delivery_option: <boolean|null> — does the business offer delivery surfaced on any verified public surface?
- website.has_online_store: <boolean|null> — can customers complete a paid purchase online on any verified public surface (own checkout, hosted store, order-ahead, marketplace)? Subsumes pickup ordering.
- website.{has_product_browsing|has_availability_inquiry|has_pickup_ordering|has_delivery_option|has_online_store}_observed_on: "<channel|null>" — companion per field naming the surface the determination came from (e.g. owned_site, instagram, marketplace)
- website.product_categories_visible: ["<string>", ...] — product categories visible on the website, GBP, or another rendered public surface
- channels_scanned: [{ "channel": "<surface>", "url": "<string|null>", "rendered": <boolean|null>, "access_barrier": "none|js_required|bot_defense|captcha|login_wall|rate_limit|timeout|not_attempted", "offers_observed": ["<string>"], "notable_activity": ["<string>"], "fulfillment_modes": ["<string>"], "payment_modes": ["<string>"], "availability_channel": "<string|null>", "last_activity": "<ISO date|null>", "confidence": "verified_on_surface|inferred|verify_with_owner" }, ...] — one entry per non-owned channel attempted, plus an access_barrier:"not_attempted" entry per directed-but-skipped channel. Always emit; [] is a valid answer.
- observed_assets: [{ "asset": "<string>", "evidence": "<string>", "source_url": "<string|null>", "observed_on": "<channel>", "also_seen_on": ["<channel>"], "confidence": "verified_on_surface|inferred|verify_with_owner", "underexposed": <boolean|null>, "underexposure_note": "<string|null>" }, ...] — deduplicated roll-up of verified strengths/offers. Always emit; [] is a valid answer. underexposed/underexposure_note/confidence are internal-only — never public_narrative material.
- platforms.google.photo_count: <number|null> — total number of photos on GBP
- platforms.google.photo_types: ["storefront"|"exterior"|"interior"|"product"|"team"|"logo", ...] — categorize GBP photos by type
- platforms.google.special_hours_present: <boolean|null> — are special/holiday hours present on GBP?
- business_hours: <object|null> — the business's displayed opening hours in canonical day-grid form, emitted ONLY when a rendered platform profile or public surface shows them. Shape: lowercase full day keys monday…sunday → { "open": "HH:MM", "close": "HH:MM", "closed": <boolean> } with 24-hour times; mark a day closed:true when the source lists it closed; omit days the source does not list; include "timezone" only when the source names one. Never infer or interpolate hours from category, conventions, or a different chain location — emit null when no surface displays them.
- platforms.{platform}.attributes: [{ "key": "<snake_case_key>", "label": "<display label>", "source_url": "<url|null>", "as_of": "<ISO date|null>" }, ...] — the attribute chips the profile actually displays (payments accepted, accessibility, ownership, service options, certifications). Record each attribute only when the profile itself displays it (attribute chips, amenity sections, payment badges); NEVER infer attributes from the business's category, name, or neighborhood. Omit the field entirely when the profile displays no attribute chips — do not fabricate an empty inventory.
- recommended_attributes: [{ "key", "label", "platform", "basis", "rationale", "current_state" }, ...] — advisory attribute chips the owner could enable per platform, derived by comparing the Gold Standard expected attributes and Category Intelligence attribute lists against what each profile actually displays. Unlike sourced attributes, basis may legitimately be category/benchmark context. current_state: "not_observed" (profile rendered, chip absent), "unverifiable" (profile could not be fully rendered — gated/walled), "verify_with_owner" (owner-confirmable fact such as identity designation or program enrollment). Never recommend a chip already present in platforms.{platform}.attributes; never assert owner-designated identity attributes as fact — frame them as enableable slots. Omit when no recommendation is warranted.

CRITICAL JSON RULES:
- Every element of a JSON array (e.g. "unanswered_negative_review_examples",
  "negative_review_themes", "recommended_services", "sources") MUST be a bare
  JSON object "{ ... }" or bare value, separated from the previous element by a
  comma.
- NEVER prefix an array element with a label, key name, identifier, or comment.
  The following are INVALID and will be rejected:
      "sources": [ { ... }, source_2: { ... } ]
  The correct form is:
      "sources": [ { ... }, { ... } ]
- Do not wrap the JSON in Markdown code fences.
- Do not include any text before or after the JSON object.

Return ONLY the JSON object, no markdown fences, no commentary.`;
