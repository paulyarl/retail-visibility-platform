/**
 * Canonical Market Analysis Output Schema
 *
 * Single source of truth for the shape of `market_analysis` prompt output.
 * Imported by:
 *   - The render/copy/download flow (to append the expected shape to the
 *     prompt text sent to external agents).
 *   - The external-import endpoint (to validate pasted JSON before storing
 *     an execution + audit).
 *
 * Audit creation is keyed off `template.output_schema->>'name' === 'market_analysis'`,
 * NOT `prompt_type` (which encodes pipeline stage: seek/fulfill/filter/retainer,
 * not output shape).
 *
 * Uses `z.coerce.number()` + percent-stripping preprocess so valid-looking
 * output returned as strings ("4.2", "85%") is accepted instead of 400ing.
 */

import { z } from 'zod';
import {
  regionalCityOpportunitySchema,
  REGIONAL_CITY_OPPORTUNITY_SCHEMA_NAME,
  REGIONAL_CITY_OPPORTUNITY_PROMPT_SUFFIX,
} from './regional-city-opportunity.schema';
import {
  businessAnalysisSchema,
  BUSINESS_ANALYSIS_SCHEMA_NAME,
  BUSINESS_ANALYSIS_PROMPT_SUFFIX,
} from './business-analysis.schema';
import {
  recoveryResolutionSchema,
  RECOVERY_RESOLUTION_SCHEMA_NAME,
  RECOVERY_RESOLUTION_PROMPT_SUFFIX,
} from './recovery-resolution.schema';
import {
  cityCategoryOpportunitySchema,
  CITY_CATEGORY_OPPORTUNITY_SCHEMA_NAME,
  CITY_CATEGORY_OPPORTUNITY_PROMPT_SUFFIX,
} from './city-category-opportunity.schema';
import {
  intelligenceDiscoverySchemaWithRefinements as intelligenceDiscoverySchema,
  INTELLIGENCE_DISCOVERY_SCHEMA_NAME,
  INTELLIGENCE_DISCOVERY_PROMPT_SUFFIX,
} from './intelligence-discovery.schema';
import {
  intelligenceProfileSchema,
  INTELLIGENCE_PROFILE_SCHEMA_NAME,
  INTELLIGENCE_PROFILE_PROMPT_SUFFIX,
} from './intelligence-profile.schema';
import {
  profileRepairTriageSchema,
  PROFILE_REPAIR_TRIAGE_SCHEMA_NAME,
  PROFILE_REPAIR_TRIAGE_PROMPT_SUFFIX,
  type ProfileRepairTriageOutput,
  profileRepairAuditSchema,
  PROFILE_REPAIR_AUDIT_SCHEMA_NAME,
  PROFILE_REPAIR_AUDIT_PROMPT_SUFFIX,
  type ProfileRepairAuditOutput,
  citationRepairPackageSchema,
  CITATION_REPAIR_PACKAGE_SCHEMA_NAME,
  CITATION_REPAIR_PACKAGE_PROMPT_SUFFIX,
  type CitationRepairPackageOutput,
} from './profile-repair-output.schema';
import {
  goldStandardScanSchema,
  GOLD_STANDARD_SCAN_SCHEMA_NAME,
  GOLD_STANDARD_SCAN_PROMPT_SUFFIX,
  type GoldStandardScanOutput,
} from './gold-standard-scan.schema';
import {
  bronzeStandardScanSchema,
  BRONZE_STANDARD_SCAN_SCHEMA_NAME,
  BRONZE_STANDARD_SCAN_PROMPT_SUFFIX,
  type BronzeStandardScanOutput,
} from './bronze-standard-scan.schema';
import {
  categoryIdentificationSchema,
  CATEGORY_IDENTIFICATION_SCHEMA_NAME,
  CATEGORY_IDENTIFICATION_PROMPT_SUFFIX,
  type CategoryIdentificationOutput,
} from './category-identification.schema';
import {
  categoryEnrichmentSchema,
  CATEGORY_ENRICHMENT_SCHEMA_NAME,
  CATEGORY_ENRICHMENT_PROMPT_SUFFIX,
  locationEnrichmentSchema,
  LOCATION_ENRICHMENT_SCHEMA_NAME,
  LOCATION_ENRICHMENT_PROMPT_SUFFIX,
  categorySetEnrichmentSchema,
  CATEGORY_SET_ENRICHMENT_SCHEMA_NAME,
  CATEGORY_SET_ENRICHMENT_PROMPT_SUFFIX,
  type CategoryEnrichmentOutput,
  type LocationEnrichmentOutput,
  type CategorySetEnrichmentOutput,
} from './directory-enrichment.schema';
import {
  websitePositioningAuditSchema,
  WEBSITE_POSITIONING_SCHEMA_NAME,
  WEBSITE_POSITIONING_PROMPT_SUFFIX,
} from './website-positioning.schema';
import {
  deliverableSourceMaterialSchema,
  DELIVERABLE_SOURCE_MATERIAL_SCHEMA_NAME,
  DELIVERABLE_SOURCE_MATERIAL_PROMPT_SUFFIX,
  type DeliverableSourceMaterial,
} from './deliverable-source-material.schema';
import {
  reviewIntakeSchema,
  REVIEW_INTAKE_SCHEMA_NAME,
  REVIEW_INTAKE_PROMPT_SUFFIX,
  type ReviewIntake,
} from './review-intake.schema';
import {
  engagementBriefSchema,
  ENGAGEMENT_BRIEF_SCHEMA_NAME,
  ENGAGEMENT_BRIEF_PROMPT_SUFFIX,
} from './engagement-brief.schema';
import {
  curatedReviewSelectionSchema,
  CURATED_REVIEW_SELECTION_SCHEMA_NAME,
  CURATED_REVIEW_SELECTION_PROMPT_SUFFIX,
  type CuratedReviewSelection,
} from './curated-review-selection.schema';
import {
  prospectIssueSummarySchema,
  PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME,
  PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX,
  type ProspectIssueSummary,
} from './prospect-issue-summary.schema';
import {
  callScriptSchema,
  CALL_SCRIPT_SCHEMA_NAME,
  CALL_SCRIPT_PROMPT_SUFFIX,
  type CallScriptOutput,
} from './call-script.schema';
import {
  outreachHooksSchema,
  OUTREACH_HOOKS_SCHEMA_NAME,
  OUTREACH_HOOKS_PROMPT_SUFFIX,
  type OutreachHooksOutput,
} from './outreach-hooks.schema';
import {
  announceDraftSchema,
  ANNOUNCE_DRAFT_SCHEMA_NAME,
  ANNOUNCE_DRAFT_PROMPT_SUFFIX,
  type AnnounceDraftOutput,
} from './announce-draft.schema';
import {
  websitePitchDraftSchema,
  WEBSITE_PITCH_DRAFT_SCHEMA_NAME,
  WEBSITE_PITCH_DRAFT_PROMPT_SUFFIX,
  type WebsitePitchDraftOutput,
} from './website-pitch-draft.schema';

export {
  profileRepairTriageSchema,
  PROFILE_REPAIR_TRIAGE_SCHEMA_NAME,
  PROFILE_REPAIR_TRIAGE_PROMPT_SUFFIX,
  type ProfileRepairTriageOutput,
  profileRepairAuditSchema,
  PROFILE_REPAIR_AUDIT_SCHEMA_NAME,
  PROFILE_REPAIR_AUDIT_PROMPT_SUFFIX,
  type ProfileRepairAuditOutput,
  citationRepairPackageSchema,
  CITATION_REPAIR_PACKAGE_SCHEMA_NAME,
  CITATION_REPAIR_PACKAGE_PROMPT_SUFFIX,
  type CitationRepairPackageOutput,
  goldStandardScanSchema,
  GOLD_STANDARD_SCAN_SCHEMA_NAME,
  GOLD_STANDARD_SCAN_PROMPT_SUFFIX,
  type GoldStandardScanOutput,
  bronzeStandardScanSchema,
  BRONZE_STANDARD_SCAN_SCHEMA_NAME,
  BRONZE_STANDARD_SCAN_PROMPT_SUFFIX,
  type BronzeStandardScanOutput,
  categoryIdentificationSchema,
  CATEGORY_IDENTIFICATION_SCHEMA_NAME,
  CATEGORY_IDENTIFICATION_PROMPT_SUFFIX,
  type CategoryIdentificationOutput,
  categoryEnrichmentSchema,
  CATEGORY_ENRICHMENT_SCHEMA_NAME,
  CATEGORY_ENRICHMENT_PROMPT_SUFFIX,
  locationEnrichmentSchema,
  LOCATION_ENRICHMENT_SCHEMA_NAME,
  LOCATION_ENRICHMENT_PROMPT_SUFFIX,
  categorySetEnrichmentSchema,
  CATEGORY_SET_ENRICHMENT_SCHEMA_NAME,
  CATEGORY_SET_ENRICHMENT_PROMPT_SUFFIX,
  type CategoryEnrichmentOutput,
  type LocationEnrichmentOutput,
  type CategorySetEnrichmentOutput,
  deliverableSourceMaterialSchema,
  DELIVERABLE_SOURCE_MATERIAL_SCHEMA_NAME,
  DELIVERABLE_SOURCE_MATERIAL_PROMPT_SUFFIX,
  type DeliverableSourceMaterial,
  reviewIntakeSchema,
  REVIEW_INTAKE_SCHEMA_NAME,
  REVIEW_INTAKE_PROMPT_SUFFIX,
  type ReviewIntake,
  curatedReviewSelectionSchema,
  CURATED_REVIEW_SELECTION_SCHEMA_NAME,
  CURATED_REVIEW_SELECTION_PROMPT_SUFFIX,
  type CuratedReviewSelection,
  prospectIssueSummarySchema,
  PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME,
  PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX,
  type ProspectIssueSummary,
  callScriptSchema,
  CALL_SCRIPT_SCHEMA_NAME,
  CALL_SCRIPT_PROMPT_SUFFIX,
  type CallScriptOutput,
  outreachHooksSchema,
  OUTREACH_HOOKS_SCHEMA_NAME,
  OUTREACH_HOOKS_PROMPT_SUFFIX,
  type OutreachHooksOutput,
  announceDraftSchema,
  ANNOUNCE_DRAFT_SCHEMA_NAME,
  ANNOUNCE_DRAFT_PROMPT_SUFFIX,
  type AnnounceDraftOutput,
};

// ============================================================================
// Raw JSON Schema (permissive — accepts any valid JSON object or array)
// ============================================================================

/**
 * Permissive schema for templates that produce variable/freeform JSON without
 * a strict shape (fulfill deliverables, filter QA checks, retainer sequences,
 * city ecosystem scans, custom operator templates).
 *
 * Accepts any parsed JSON object or array. Used so importExternalResult()
 * succeeds (parses + stores the JSON) without forcing a specific shape on
 * templates that don't have a dedicated schema.
 */
export const RAW_JSON_SCHEMA_NAME = 'raw_json' as const;

export const rawJsonSchema = z.union([
  z.record(z.string(), z.any()),
  z.array(z.any()),
]);

export const RAW_JSON_PROMPT_SUFFIX = `

Return your response as valid JSON only. No markdown fences, no commentary.`;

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

/**
 * Coerce string-or-number ratings to number.
 * Accepts "4.2", 4.2, 4 — all become numbers.
 */
const coercedNumber = z.coerce.number();

export const marketAnalysisSchema = z.object({
  market_analysis: z.object({
    location: z.string(),
    industry: z.string(),
    total_approximate_businesses: coercedNumber,
    average_gbp_metrics: z.object({
      average_rating: coercedNumber,
      average_review_count: coercedNumber,
    }),
    gbp_claimed_percentage: percentOrNumber,
    website_presence_percentage: percentOrNumber,
    top_5_competitors: z
      .array(
        z.object({
          name: z.string(),
          approximate_rating: coercedNumber,
          approximate_review_count: coercedNumber,
          location_status: z.string(),
        }),
      )
      .min(1),
    common_pain_points: z.array(z.string()),
    opportunity_gaps: z.array(z.string()),
    recommended_outreach_angle: z.string(),
  }),
});

export type MarketAnalysisOutput = z.infer<typeof marketAnalysisSchema>;

/**
 * The schema name used to identify market-analysis-shaped templates
 * and audits. Stored in `mkt_prompt_templates_list.output_schema->>'name'`
 * and used as `mkt_audits_list.platform` for imported market analyses.
 */
export const MARKET_ANALYSIS_SCHEMA_NAME = 'market_analysis' as const;

/**
 * Human-readable description of the market_analysis output shape,
 * suitable for appending to a prompt sent to an external agent.
 * Kept in sync with `marketAnalysisSchema` above.
 */
export const MARKET_ANALYSIS_PROMPT_SUFFIX = `

Return your response as JSON matching this exact schema:
{
  "market_analysis": {
    "location": "<string>",
    "industry": "<string>",
    "total_approximate_businesses": <number>,
    "average_gbp_metrics": {
      "average_rating": <number>,
      "average_review_count": <number>
    },
    "gbp_claimed_percentage": <number 0-100>,
    "website_presence_percentage": <number 0-100>,
    "top_5_competitors": [
      {
        "name": "<string>",
        "approximate_rating": <number>,
        "approximate_review_count": <number>,
        "location_status": "<string>"
      }
    ],
    "common_pain_points": ["<string>", ...],
    "opportunity_gaps": ["<string>", ...],
    "recommended_outreach_angle": "<string>"
  }
}

Return ONLY the JSON object, no markdown fences, no commentary.`;

/**
 * Registry of known output schemas by name.
 * The import endpoint looks up `template.output_schema->>'name'` here
 * to pick the validator and decide whether to create an audit.
 *
 * To add a new output shape:
 *   1. Define its zod schema in this module (or a sibling file).
 *   2. Add an entry here with name, validator, and auditPlatform (or null).
 *   3. Seed templates with `output_schema = {"name": "<name>", ...}`.
 */
export const OUTPUT_SCHEMA_REGISTRY: Record<
  string,
  {
    validator: z.ZodTypeAny;
    /** If set, imported results create an audit with this platform value. */
    auditPlatform: string | null;
    /** Human-readable prompt suffix appended to exported prompt text. */
    promptSuffix: string;
  }
> = {
  [MARKET_ANALYSIS_SCHEMA_NAME]: {
    validator: marketAnalysisSchema,
    auditPlatform: 'category_analysis',
    promptSuffix: MARKET_ANALYSIS_PROMPT_SUFFIX,
  },
  [REGIONAL_CITY_OPPORTUNITY_SCHEMA_NAME]: {
    validator: regionalCityOpportunitySchema,
    auditPlatform: 'city_analysis',
    promptSuffix: REGIONAL_CITY_OPPORTUNITY_PROMPT_SUFFIX,
  },
  [BUSINESS_ANALYSIS_SCHEMA_NAME]: {
    validator: businessAnalysisSchema,
    auditPlatform: 'business_analysis',
    promptSuffix: BUSINESS_ANALYSIS_PROMPT_SUFFIX,
  },
  [RECOVERY_RESOLUTION_SCHEMA_NAME]: {
    validator: recoveryResolutionSchema,
    auditPlatform: null, // recovery resolutions create deliverables, not audits
    promptSuffix: RECOVERY_RESOLUTION_PROMPT_SUFFIX,
  },
  [CITY_CATEGORY_OPPORTUNITY_SCHEMA_NAME]: {
    validator: cityCategoryOpportunitySchema,
    auditPlatform: 'city_category_analysis',
    promptSuffix: CITY_CATEGORY_OPPORTUNITY_PROMPT_SUFFIX,
  },
  [INTELLIGENCE_DISCOVERY_SCHEMA_NAME]: {
    validator: intelligenceDiscoverySchema,
    // Intelligence discovery imports land in mkt_audits_list so the campaign's
    // Audits tab can render the discovered businesses and the operator can
    // spawn business-scope child campaigns from them. The full validated
    // discovery payload is stored in audit_data; scalar audit columns are left
    // at their defaults (discovery output has no GBP metrics).
    auditPlatform: 'intelligence_discovery',
    promptSuffix: INTELLIGENCE_DISCOVERY_PROMPT_SUFFIX,
  },
  [INTELLIGENCE_PROFILE_SCHEMA_NAME]: {
    validator: intelligenceProfileSchema,
    auditPlatform: null, // profile establishment creates draft profiles, not audits
    promptSuffix: INTELLIGENCE_PROFILE_PROMPT_SUFFIX,
  },
  [GOLD_STANDARD_SCAN_SCHEMA_NAME]: {
    validator: goldStandardScanSchema,
    // Gold standard scans create an audit so the campaign's Audits tab
    // can render the discovered candidates and the operator can add them
    // to per-platform gold-standard slots. The full validated scan payload
    // is stored in audit_data. For establishment campaigns, the post-import
    // hook in importExternalResult() also persists a DRAFT gold-standard
    // profile via IntelligenceProfileService.importAsDraft().
    auditPlatform: 'gold_standard_scan',
    promptSuffix: GOLD_STANDARD_SCAN_PROMPT_SUFFIX,
  },
  [BRONZE_STANDARD_SCAN_SCHEMA_NAME]: {
    validator: bronzeStandardScanSchema,
    // Bronze scans produce PROFILES, not audits — the post-import hook in
    // importExternalResult() persists a DRAFT bronze-standard profile via
    // IntelligenceProfileService.importAsDraft() for BOTH campaign kinds
    // (stage-1 national establishment + stage-2 city discovery are both
    // profile producers, spec §6.1/§10.3). Deliberately unlike gold, whose
    // discovery imports land in mkt_audits_list.
    auditPlatform: null,
    promptSuffix: BRONZE_STANDARD_SCAN_PROMPT_SUFFIX,
  },
  [PROFILE_REPAIR_TRIAGE_SCHEMA_NAME]: {
    validator: profileRepairTriageSchema,
    auditPlatform: null, // triage creates a recommendation, not an audit
    promptSuffix: PROFILE_REPAIR_TRIAGE_PROMPT_SUFFIX,
  },
  [PROFILE_REPAIR_AUDIT_SCHEMA_NAME]: {
    validator: profileRepairAuditSchema,
    auditPlatform: null, // per-issue audits create deliverable inputs, not audits
    promptSuffix: PROFILE_REPAIR_AUDIT_PROMPT_SUFFIX,
  },
  [CITATION_REPAIR_PACKAGE_SCHEMA_NAME]: {
    validator: citationRepairPackageSchema,
    auditPlatform: null, // fulfill creates a deliverable, not an audit
    promptSuffix: CITATION_REPAIR_PACKAGE_PROMPT_SUFFIX,
  },
  [DELIVERABLE_SOURCE_MATERIAL_SCHEMA_NAME]: {
    validator: deliverableSourceMaterialSchema,
    auditPlatform: null, // source material feeds deliverables, not an audit
    promptSuffix: DELIVERABLE_SOURCE_MATERIAL_PROMPT_SUFFIX,
  },
  [REVIEW_INTAKE_SCHEMA_NAME]: {
    validator: reviewIntakeSchema,
    auditPlatform: null, // parsed reviews feed deliverables, not an audit
    promptSuffix: REVIEW_INTAKE_PROMPT_SUFFIX,
  },
  [CURATED_REVIEW_SELECTION_SCHEMA_NAME]: {
    validator: curatedReviewSelectionSchema,
    // Curated selections project to curated_public_reviews, not an audit —
    // the post-import hook in importExternalResult() and the post-run hook
    // in executeSingle() persist selected_reviews with provenance.
    auditPlatform: null,
    promptSuffix: CURATED_REVIEW_SELECTION_PROMPT_SUFFIX,
  },
  [RAW_JSON_SCHEMA_NAME]: {
    validator: rawJsonSchema,
    auditPlatform: null, // permissive schema never creates an audit
    promptSuffix: RAW_JSON_PROMPT_SUFFIX,
  },
  [CATEGORY_IDENTIFICATION_SCHEMA_NAME]: {
    validator: categoryIdentificationSchema,
    // Category identification imports land in mkt_audits_list so the campaign's
    // Audits tab can render the candidate categories and the operator can
    // spawn/queue/verify from the identification result. The full validated
    // payload is stored in audit_data.
    auditPlatform: 'category_identification',
    promptSuffix: CATEGORY_IDENTIFICATION_PROMPT_SUFFIX,
  },
  [CATEGORY_ENRICHMENT_SCHEMA_NAME]: {
    validator: categoryEnrichmentSchema,
    // Enrichment imports land in mkt_audits_list so the campaign's Audits tab
    // renders a mapped card of the applied packet. The post-import hook in
    // importExternalResult() also upserts the directory_category_enrichment
    // row for the campaign's (category, city, state) — or ('__all__',
    // '__all__') for national packets.
    auditPlatform: 'category_enrichment',
    promptSuffix: CATEGORY_ENRICHMENT_PROMPT_SUFFIX,
  },
  [LOCATION_ENRICHMENT_SCHEMA_NAME]: {
    validator: locationEnrichmentSchema,
    // Same audit + auto-apply contract as category_enrichment, targeting the
    // ('__location__', city, state) row via the location merge contract
    // (AI wins when non-empty; deterministic aggregates fill gaps).
    auditPlatform: 'location_enrichment',
    promptSuffix: LOCATION_ENRICHMENT_PROMPT_SUFFIX,
  },
  [CATEGORY_SET_ENRICHMENT_SCHEMA_NAME]: {
    validator: categorySetEnrichmentSchema,
    // PG shelf sweep: one execution produces a packet per uncovered
    // (category, city, state) market. The post-run/post-import hooks loop
    // markets[] and apply each entry under its own market coordinates —
    // the parent campaign's category/city/state only name the anchor market.
    // Distinct auditPlatform so the audit card can render per-market packets.
    auditPlatform: 'category_set_enrichment',
    promptSuffix: CATEGORY_SET_ENRICHMENT_PROMPT_SUFFIX,
  },
  [WEBSITE_POSITIONING_SCHEMA_NAME]: {
    validator: websitePositioningAuditSchema,
    // PB-08 / A7 — the dedicated website positioning pass. Imports land in
    // mkt_audits_list with platform = 'website_positioning' (free-form
    // VARCHAR(50)); triage unions its WC_* detected_signals into the signal
    // set (spec §6.2).
    auditPlatform: 'website_positioning',
    promptSuffix: WEBSITE_POSITIONING_PROMPT_SUFFIX,
  },
  [ENGAGEMENT_BRIEF_SCHEMA_NAME]: {
    validator: engagementBriefSchema,
    // Pass 2 (Audit Channel Scan spec — "The brief must be stored to be a
    // spine"). Imports land in mkt_audits_list with platform =
    // 'engagement_brief'; audit_data carries the full brief JSON including
    // source_audit_id (the business_analysis row it cites) and the
    // code-stamped side. The import hook in
    // MarketingPromptService.importExternalResult stamps side /
    // source_audit_id / brief_version authoritatively post-validation.
    auditPlatform: 'engagement_brief',
    promptSuffix: ENGAGEMENT_BRIEF_PROMPT_SUFFIX,
  },
  [PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME]: {
    validator: prospectIssueSummarySchema,
    // Composer helper output — inserted into a message block, never an audit.
    auditPlatform: null,
    promptSuffix: PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX,
  },
  [CALL_SCRIPT_SCHEMA_NAME]: {
    validator: callScriptSchema,
    // Analyst-touch call script (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC
    // §5.2) — lands in mkt_audits_list; the compose call_script_stage
    // fragment prefers the latest row over CallScriptService's
    // deterministic assembly (the floor).
    auditPlatform: 'call_script',
    promptSuffix: CALL_SCRIPT_PROMPT_SUFFIX,
  },
  [OUTREACH_HOOKS_SCHEMA_NAME]: {
    validator: outreachHooksSchema,
    // Analyst-touch hook suggestions (§5.3) — audit row preferred over
    // HookSuggestionService's ranked fallback in the composer.
    auditPlatform: 'outreach_hooks',
    promptSuffix: OUTREACH_HOOKS_PROMPT_SUFFIX,
  },
  [ANNOUNCE_DRAFT_SCHEMA_NAME]: {
    validator: announceDraftSchema,
    // Analyst-touch announce draft (§5.4) — bronze-lane-only (F3);
    // provenance_refs are enum-validated catalog reason_keys. Compose
    // prefers the row over SeedAnnounceService.getAnnounceEmailDraft.
    auditPlatform: 'announce_draft',
    promptSuffix: ANNOUNCE_DRAFT_PROMPT_SUFFIX,
  },
  [WEBSITE_PITCH_DRAFT_SCHEMA_NAME]: {
    validator: websitePitchDraftSchema,
    // Analyst-touch website-acquisition pitch (PB-08 / A7) — same §5.4
    // pattern as announce_draft: bronze-lane-only (F3), provenance_refs
    // enum-validated. The draft/send read prefers the row over
    // WebsitePitchEmailService's deterministic spec copy.
    auditPlatform: 'website_pitch_draft',
    promptSuffix: WEBSITE_PITCH_DRAFT_PROMPT_SUFFIX,
  },
};

/**
 * Resolve an output schema by name. Returns null if the template has no
 * declared output_schema or the name is not in the registry.
 */
export function resolveOutputSchema(
  schemaName: string | null | undefined,
): { validator: z.ZodTypeAny; auditPlatform: string | null; promptSuffix: string } | null {
  if (!schemaName) return null;
  return OUTPUT_SCHEMA_REGISTRY[schemaName] ?? null;
}
