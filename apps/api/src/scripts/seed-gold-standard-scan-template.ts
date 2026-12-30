/**
 * Seed script: Gold Standard Scan Templates (Gold Standard System — Sprint 0)
 *
 * Seeds TWO prompt templates for gold-standard scans:
 *
 * 1. ESTABLISHMENT (mpt-seed-gold-standard-scan-001):
 *    intelligence_campaign_kind = 'establishment'. The analyst DERIVES
 *    expected_fields and quality_gates from the top candidates. The
 *    validated JSON is persisted as a DRAFT gold-standard profile by
 *    IntelligenceProfileService.importAsDraft().
 *
 * 2. DISCOVERY (mpt-seed-gold-standard-scan-discovery-001):
 *    intelligence_campaign_kind = 'discovery'. The analyst EVALUATES
 *    candidates against the already-established gold-standard profile
 *    (injected at render time by MarketingExecutionService.resolvePrompt
 *    via serializeGoldStandard(profile, 'discovery')). The validated JSON
 *    creates an audit so the campaign's Audits tab can render the
 *    discovered candidates. Discovery scans do NOT create a profile draft.
 *
 * Both templates use the 'intelligence' scope, focus = 'gold_standards',
 * and output_schema = { name: 'gold_standard_scan' }.
 *
 * Idempotent — uses deterministic IDs so re-running updates in place.
 *
 * Usage:
 *   npx tsx apps/api/src/scripts/seed-gold-standard-scan-template.ts
 */

import { MarketingPromptService } from '../services/MarketingPromptService';
import { logger } from '../logger';
import { GOLD_STANDARD_SCAN_SCHEMA_NAME } from '../validators/gold-standard-scan.schema';

// ─── Shared prompt sections (used by both templates) ─────────────────────

const ELIGIBILITY_SECTION = `=== ELIGIBILITY — INDEPENDENT & OWNER-OPERATED BUSINESSES ===
This scan targets INDEPENDENT or owner-operated businesses — the qualifying axis is whether a local owner/operator controls the business's own marketing and purchasing decisions. The gold standard must reflect what an excellent independent operator or owner-run local group can realistically achieve — NOT what a national chain with dedicated marketing staff can do.

EXCLUDE these business types from candidacy:
- National chains (more than ~10 corporate-owned locations, or centralized corporate marketing)
- Franchised systems (businesses operating under a franchisor brand where the franchisee does NOT control local marketing or purchasing)
- Corporate-owned subsidiaries of holding companies or public companies
- Big-box or mass retailers where this category is a department, not the whole business
- Professional-only / trade-only distributors that do not sell to the general public (unless the category explicitly targets trade-only)

A business is ELIGIBLE if it is:
- Single-location, OR a locally owner-operated group under common ownership — INCLUDING multi-location groups spanning several metros in the same state/region (e.g. a 3-store group across two metro areas qualifies), AND
- Independently branded (not a licensed franchise name or national chain banner), AND
- Open to the general public (retail, not trade-only — unless the category is inherently trade-only)

For each candidate, you MUST record:
- ownership_type: "independent" | "small_group" | "franchise" | "chain"
- location_count_estimate: approximate number of locations (number or null)
- independence_rationale: a brief note on why this business qualifies as independent/owner-operated

If a well-known business in this category is a national chain, corporate franchise, or centrally-managed group, do NOT include it as a candidate. Instead, note the exclusion in scan_metadata.excluded_candidates with the business name and exclusion reason. This prevents future scans from re-surfacing the same chain.`;

// PHYSICAL RETAIL OUTLET — the platform's customer is a brick-and-mortar
// retail business, so the benchmark must be drawn only from businesses that
// operate physical walk-in storefronts. Same constraint as the bronze
// standard's PHYSICAL_RETAIL_CONSTRAINT — the two standards share one
// definition of the customer. Without it, a strong online-only or
// delivery-only operation could set the gold bar for a product that serves
// storefront operators.
const PHYSICAL_RETAIL_SECTION = `=== PHYSICAL RETAIL OUTLET — REQUIRED ===
Gold-standard scans are exclusively concerned with businesses operating physical retail outlets with walk-in customer access — the same constraint the bronze standard applies. The gold benchmark defines "excellent" for the platform's actual customer: a storefront operator.

A business with strong category signals, branding, or reviews that lacks a physical retail storefront where customers walk through the door is STRICTLY DISQUALIFIED as a candidate, no matter how polished its platform presence:
- Virtual brands and delivery-app-only operations (e.g. DoorDash, Uber Eats, Grubhub storefronts with no walk-in retail counter) are DISQUALIFIED.
- Ghost kitchens, dark stores, commissaries, or warehouses with no public walk-in customer door are DISQUALIFIED.
- E-commerce-only or appointment-only operations with no browsable retail floor are DISQUALIFIED.
- Mobile-only operations (food trucks, roving pop-up carts) with no permanent physical customer retail premises are DISQUALIFIED.

Every candidate MUST be an operating brick-and-mortar storefront where a walk-in customer can physically browse or buy. When evidence of a storefront is ambiguous, prefer candidates whose storefront is verifiable (shelf/interior photos, posted hours, street-visible retail premises) and note the ambiguity in quality_rationale — do not slot an unverifiable operation as a benchmark.`;

const CANDIDATE_EVALUATION_SECTION = `Evaluate each candidate per platform:
- profile_url: the LIVE destination URL on the platform (e.g. "https://www.google.com/maps/place/...")
- quality_score: 0-10 based on profile completeness, branding, accuracy, engagement
- quality_rationale: why this score
- is_gold_standard: true for the TOP candidates per platform (up to 4), relative to the candidate pool. The best available candidate on a platform qualifies even if they don't pass every quality gate — the quality_score and quality_gates_passed/failed capture the absolute quality signal so operators can see how strong the benchmark actually is. Only ELIGIBILITY-qualifying businesses (independent or owner-operated small_group) operating physical retail storefronts can qualify.
- branding_artifacts: what the candidate has (logo, cover photo, photo count, photo types)
- platform_config: categories, attributes, description quality. Attributes are evidence, not inference — record each one only when the candidate's profile itself displays it, as { key, label, source_url, as_of }; never infer from category or likelihood. These prospects feed the proving-ground pipeline, so the evidence captured here is what their seed listings will carry.
- quality_gates_passed/failed: which gates this candidate passed/failed (informational — does NOT filter is_gold_standard)
- contact_email_surface: WHERE the candidate publishes a public contact email on this platform's surface — 'gbp_email_field', 'facebook_about', 'yelp_business_info', 'profile_bio', etc. — or 'not_displayed'. Separately, nap.email + nap.email_surface capture the email itself and where it lives on their website (contact_page, footer, about_page, website_header). This is benchmark guidance, not a quality gate — it tells audits and operators where the best-in-class make themselves reachable.
- ownership_type, location_count_estimate, independence_rationale: recorded per candidate (see ELIGIBILITY)`;

// ALL-PLATFORM SLOT COVERAGE — the platform's slot system derives per-platform
// gold-standard slot groups from flagged candidate evaluations. A platform with
// zero is_gold_standard = true evaluations in the profile is invisible to the
// slot system, so platform-specific discovery scans have nowhere to promote
// into. When the scan covers all platforms, every platform must carry at least
// one flagged candidate — even when the evidence is thin.
const ALL_PLATFORM_COVERAGE_SECTION = `=== ALL-PLATFORM SLOT COVERAGE (applies when PLATFORM FOCUS is "all") ===
The platform's slot system derives per-platform gold-standard slots from flagged candidate evaluations — a platform with ZERO is_gold_standard = true evaluations is invisible to the slot system and cannot be populated by future platform-specific discovery scans. Therefore, when the platform focus is "all":

- You MUST emit at least one platform_evaluation with is_gold_standard = true for EVERY major platform (Google, Yelp, Facebook, BBB, Apple Maps, Bing) — no exceptions for thin or missing data.
- Imperfect or thin evidence is acceptable and expected: verify what exists (a BBB profile, a Bing Maps listing, an unclaimed or auto-generated page), score it honestly (a 3/10 BBB presence is a valid benchmark-of-the-gap), and let quality_gates_failed show operators the gap.
- If the strongest candidate has NO listing at all on a platform, still emit the evaluation with profile_url: null, a low quality_score, and a rationale marking it as a creation target — do NOT omit the platform.
- Only omit a platform entirely when verification was genuinely impossible for every candidate in the pool, and record the omission in scan_metadata.

When the platform focus is a single named platform, this section does not apply — other platforms gain slots through their own platform-specific establishment or discovery scans.`;

const BRANDING_ARTIFACTS_SECTION = `=== BRANDING ARTIFACTS ===
Capture branding artifacts for each candidate:
- has_logo, has_cover_photo, has_profile_photo
- photo_count, photo_types
- visual_assets (platform-specific visual requirements)

These become branding quality gates and audit gap-analysis inputs.`;

// PLATFORM SIGNAL WEIGHT — the national estimate. signal_weight(category,
// platform) is the single source of truth for how much a platform's signals
// (category traffic, reviews, ratings, profiles) should move a score for this
// category. The establishment derives it from the observed pool; a discovery
// scan refreshes it from the new pool it saw.
const SIGNAL_WEIGHT_SECTION = `=== PLATFORM SIGNAL WEIGHT ===
Estimate signal_weight(category, platform) for each platform you observed — how much this platform's signals (category traffic, reviews, ratings, profiles) should move a score for this category, as a number in [0,1]. Derive it from the candidate pool's prevalence x depth: what share of the category's customer-facing activity actually happens on that platform.

Emit a top-level "platform_signal_weights" array with one entry per platform:
- platform: the platform key (google, yelp, facebook, apple_maps, bbb, bing, instagram, ...)
- weight: 0-1 — a platform the category barely uses scores low; do NOT inflate
- basis: the observed evidence behind the number (e.g. "4/5 candidates carry active profiles with recent reviews here; the other platforms show sparse or stale listings")
- confidence: 0-1 — how reliable the estimate is given the pool you observed
- observations: the sample size behind the estimate (candidates evaluated)

A platform with high signal weight outranks a low-signal one in scoring — the estimate IS the influence, so make it honest. A platform you could not observe at all gets a low weight with low confidence, not a guess.`;

// NOTE: The full EXPECTED OUTPUT FORMAT + Rules block is appended at runtime
// by GOLD_STANDARD_SCAN_PROMPT_SUFFIX (in gold-standard-scan.schema.ts) via the
// OUTPUT_SCHEMA_REGISTRY. Do NOT duplicate it here — that would render the
// output format and rules twice in the final prompt.
const OUTPUT_FORMAT_SECTION = `=== OUTPUT REQUIREMENT ===
Respond with a SINGLE JSON object only. Do NOT wrap it in markdown code fences. Do NOT include prose before or after the JSON. Do NOT include commentary. The expected JSON structure and rules are specified in the EXPECTED OUTPUT FORMAT section below.`;

// ─── 1. ESTABLISHMENT template (derives expected_fields) ─────────────────

const GOLD_STANDARD_SCAN_ESTABLISHMENT_TEMPLATE = {
  id: 'mpt-seed-gold-standard-scan-001',
  name: 'Seek: Gold Standard Scan (Establishment)',
  promptType: 'seek' as const,
  scope: 'intelligence' as const,
  body: `You are a gold-standard analyst. Your task is to find and evaluate the best-in-class businesses for a category on a specific platform (or all platforms), and produce a gold-standard profile that defines what "excellent" looks like for this category.

CATEGORY: {{category}}
PLATFORM FOCUS: {{platform}}

=== OBJECTIVE ===
Find 3-5 candidate businesses that exemplify the best-in-class profile for this category. Evaluate each candidate per platform against quality gates, branding standards, and expected fields. Derive the expected_fields and quality_gates from what the top candidates have in common.

The geographic search scope is specified in the SEARCH SCOPE section at the end of this prompt.

The gold-standard profile will be used to:
1. Benchmark business audits — compare a business's actual profile against the gold standard
2. Guide fulfillment — produce fixes that move a business toward the gold-standard target
3. Enrich intelligence establishment and discovery with category-specific terminology and signals

=== PLATFORM FOCUS ===
{{platform}} is the platform this scan focuses on. If the platform is "all", evaluate candidates across all major platforms (Google, Yelp, Facebook, BBB, Apple Maps, Bing). If a specific platform is named, focus the evaluation on that platform but still note cross-platform presence.

${ALL_PLATFORM_COVERAGE_SECTION}

${ELIGIBILITY_SECTION}

${PHYSICAL_RETAIL_SECTION}

=== CANDIDATE SELECTION ===
Find the BEST AVAILABLE independent or owner-operated businesses for this category. Not every candidate will be perfect — in many niches, no eligible operator has a flawless cross-platform presence. Your job is to identify the strongest candidates in the pool and slot them as the benchmark, even if they have gaps.

Prioritize (in rough order):
- Independent or owner-operated businesses (see ELIGIBILITY section — locally-owned multi-location groups DO qualify; only national/corporate franchises, chains, and subsidiaries are excluded)
- Operating a physical retail outlet with walk-in customer access (see PHYSICAL RETAIL OUTLET — non-storefront businesses are disqualified)
- Correct primary category and clear category-specific positioning
- Functional website, published hours, and a reachable public contact email
- Recognizable branding (logo, photos)
- Active community presence (reviews, social engagement, local recognition)
- Geographic diversity within the search scope (see SEARCH SCOPE section)

Do NOT require a candidate to have every quality above before flagging them is_gold_standard. Flag the TOP candidates per platform (up to 4) relative to what the pool actually contains. A 6/10 Bing presence may be the best available benchmark for this category on Bing — flag it and let the quality_score and quality_gates_failed tell operators how strong the benchmark is.

${CANDIDATE_EVALUATION_SECTION}

=== EXPECTED FIELDS ===
Derive expected_fields from the top candidates:
- universal: fields every gold-standard profile should have (canonical NAP, hours, website, contact email + WHERE the top candidates display it — aggregate their nap.email_surface / contact_email_surface observations into email_present + email_surfaces)
- platforms: per-platform expected fields (primary category, attributes, description, photo count, branding)
- quality_gates: non_negotiable (must-have) and recommended (nice-to-have) gates

${BRANDING_ARTIFACTS_SECTION}

${SIGNAL_WEIGHT_SECTION}

=== SCAN METADATA ===
Record:
- scan_date
- sources_consulted (Google, Yelp, industry directories, etc.)
- selection_criteria used to identify candidates
- platforms_evaluated
- expected_field_derivation (how expected fields were derived)
- platform_focus

${OUTPUT_FORMAT_SECTION}`,
  variables: ['category', 'platform'],
  outputSchema: {
    name: GOLD_STANDARD_SCAN_SCHEMA_NAME,
    description: 'Gold Standard Scan (Establishment) — candidate businesses evaluated per platform with quality scores, branding artifacts, expected fields, and quality gates. Derives the gold-standard profile from scratch.',
  },
  isDefault: false,
  intelligenceFocus: 'gold_standards' as const,
  intelligenceCampaignKind: 'establishment' as const,
};

// ─── 2. DISCOVERY template (evaluates against the established profile) ───

const GOLD_STANDARD_SCAN_DISCOVERY_TEMPLATE = {
  id: 'mpt-seed-gold-standard-scan-discovery-001',
  name: 'Seek: Gold Standard Scan (Discovery)',
  promptType: 'seek' as const,
  scope: 'intelligence' as const,
  body: `You are a gold-standard analyst. Your task is to find and evaluate additional candidate businesses for a category on a specific platform (or all platforms), and evaluate them against the ALREADY-ESTABLISHED gold-standard profile for this category.

CATEGORY: {{category}}
PLATFORM FOCUS: {{platform}}

=== OBJECTIVE ===
Find 3-5 ADDITIONAL candidate businesses that were NOT already captured in the establishment scan. Evaluate each candidate per platform against the established expected fields, quality gates, and branding standards (provided below in the GOLD STANDARD DISCOVERY CRITERIA section).

The geographic search scope is specified in the SEARCH SCOPE section at the end of this prompt.

This is a DISCOVERY scan — the gold-standard profile has already been established by a prior establishment scan. Your job is to evaluate NEW candidates against that established bar, NOT to re-derive expected_fields or quality_gates.

The gold-standard profile will be used to:
1. Benchmark business audits — compare a business's actual profile against the gold standard
2. Guide fulfillment — produce fixes that move a business toward the gold-standard target
3. Enrich intelligence establishment and discovery with category-specific terminology and signals

=== PLATFORM FOCUS ===
{{platform}} is the platform this scan focuses on. If the platform is "all", evaluate candidates across all major platforms (Google, Yelp, Facebook, BBB, Apple Maps, Bing). If a specific platform is named, focus the evaluation on that platform but still note cross-platform presence.

${ALL_PLATFORM_COVERAGE_SECTION}

${ELIGIBILITY_SECTION}

${PHYSICAL_RETAIL_SECTION}

=== CANDIDATE SELECTION ===
Find ADDITIONAL independent or owner-operated businesses that were NOT already evaluated in the establishment scan. As with establishment, do NOT require candidates to have a flawless profile before flagging them is_gold_standard. Flag the TOP candidates per platform (up to 4) relative to the pool — a candidate that is stronger than the existing benchmark on a platform qualifies even if they don't pass every quality gate.

Prioritize (in rough order):
- Independent or owner-operated businesses (see ELIGIBILITY section)
- Operating a physical retail outlet with walk-in customer access (see PHYSICAL RETAIL OUTLET — non-storefront businesses are disqualified)
- Were NOT already evaluated in the establishment scan (find new candidates, not duplicates)
- Correct primary category and clear category-specific positioning
- Functional website, published hours, and a reachable public contact email
- Recognizable branding (logo, photos)
- Active community presence
- Geographic diversity within the search scope (see SEARCH SCOPE section)

${CANDIDATE_EVALUATION_SECTION}

=== EVALUATION CRITERIA ===
The GOLD STANDARD DISCOVERY CRITERIA section below (injected by the platform) contains the established expected_fields, quality_gates, and pattern exemplars from the prior establishment scan. Use these as your evaluation reference:

1. For each candidate, check whether they pass or fail each quality gate and record the results.
2. Flag is_gold_standard = true for the TOP candidates per platform (up to 4), relative to the candidate pool AND the existing benchmark exemplars. A candidate that is at least as strong as the existing benchmark on a platform qualifies — they do NOT need to pass every non_negotiable gate. The quality_score and quality_gates_passed/failed capture the absolute quality signal.
3. Score quality_score based on how closely the candidate matches the established expected fields.
4. Record quality_gates_passed and quality_gates_failed for each platform evaluation (informational — does NOT filter is_gold_standard).
5. ECHO the established expected_fields in your output (do not re-derive them). The expected_fields in your output JSON should match the established profile's expected_fields.

If no GOLD STANDARD DISCOVERY CRITERIA section appears below, the platform is running in degraded mode (no active gold-standard profile). In that case, fall back to deriving expected_fields from the top candidates you find, and note this in scan_metadata.expected_field_derivation.

${BRANDING_ARTIFACTS_SECTION}

${SIGNAL_WEIGHT_SECTION}

=== SCAN METADATA ===
Record:
- scan_date
- sources_consulted (Google, Yelp, industry directories, etc.)
- selection_criteria used to identify candidates
- platforms_evaluated
- expected_field_derivation (state "echoed from established profile v<version>" or "derived from candidates (degraded mode — no active profile)")
- platform_focus

${OUTPUT_FORMAT_SECTION}`,
  variables: ['category', 'platform'],
  outputSchema: {
    name: GOLD_STANDARD_SCAN_SCHEMA_NAME,
    description: 'Gold Standard Scan (Discovery) — additional candidate businesses evaluated against the already-established gold-standard profile. Does NOT re-derive expected_fields; echoes them from the established profile.',
  },
  isDefault: false,
  intelligenceFocus: 'gold_standards' as const,
  intelligenceCampaignKind: 'discovery' as const,
};

// ─── Seed logic ──────────────────────────────────────────────────────────

type GoldStandardScanTemplate = {
  id: string;
  name: string;
  promptType: 'seek';
  scope: 'intelligence';
  body: string;
  variables: string[];
  outputSchema: { name: string; description: string };
  isDefault: boolean;
  intelligenceFocus: 'gold_standards';
  intelligenceCampaignKind: 'establishment' | 'discovery';
};

async function seedTemplate(template: GoldStandardScanTemplate) {
  const service = MarketingPromptService.getInstance();
  const existing = await service.getTemplate(template.id);
  if (existing) {
    await service.updateTemplate(template.id, {
      name: template.name,
      body: template.body,
      variables: template.variables,
      outputSchema: template.outputSchema,
      intelligenceFocus: template.intelligenceFocus,
      intelligenceCampaignKind: template.intelligenceCampaignKind,
    });
    logger.info(`Updated gold standard scan template: ${template.id}`, undefined, { id: template.id, kind: template.intelligenceCampaignKind });
  } else {
    await service.createTemplate({
      id: template.id,
      name: template.name,
      promptType: template.promptType,
      scope: template.scope,
      body: template.body,
      variables: template.variables,
      outputSchema: template.outputSchema,
      isDefault: template.isDefault,
      intelligenceFocus: template.intelligenceFocus,
      intelligenceCampaignKind: template.intelligenceCampaignKind,
    });
    logger.info(`Created gold standard scan template: ${template.id}`, undefined, { id: template.id, kind: template.intelligenceCampaignKind });
  }
}

async function main() {
  await seedTemplate(GOLD_STANDARD_SCAN_ESTABLISHMENT_TEMPLATE);
  await seedTemplate(GOLD_STANDARD_SCAN_DISCOVERY_TEMPLATE);
}

main().catch((err) => {
  logger.error('Seed script failed', undefined, { error: (err as Error).message });
  process.exit(1);
});
