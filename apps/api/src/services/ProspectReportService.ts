/**
 * ProspectReportService — the owner-facing Business Visibility Report (L3).
 *
 * Spec: docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPEC.md
 * Sprint: docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPRINT_PLAN.md
 *
 * Deterministic transform layer over diagnostic audits. Each sibling
 * campaign's audit → a *chapter* via the registered builder for its audit
 * source (CHAPTER_BUILDERS — keyed on mkt_audits_list.platform, never a
 * playbook code). Chapters assemble at the business_prospect_id level into
 * the prospect-keyed DTO (prospect-report-dto.schema.ts).
 *
 * Phase 2 surface (this file's current scope): the pure core —
 * verdict glosses, met/unmet split, internal-line stripping, severity
 * retitle, delivery-mode reframe, and buildWebsiteChapter. Assembly over
 * siblings, token mint/verify, and short-link mint/resolve land in Phase 3.
 *
 * Owner-safety contract (§2): detected_signals (internal WC_* taxonomy) are
 * redacted — they never reach the DTO. outreach_problems surface only as the
 * report-level `problems` annex: the owner-addressed framing (hook/regular
 * line + problem/solution/evidence) crosses; outreach_use and the unchosen
 * spoken line stay internal. Annex pairs prefer the owning sibling's
 * briefing executions (analyst-refined, archetype-scoped) over the chapter
 * audit's generic set — fallback keeps un-briefed chapters covered. No new
 * facts are generated; an audit section with no source rows is omitted,
 * never stubbed.
 */

import { createHmac, timingSafeEqual } from 'crypto';
import { Prisma } from '@prisma/client';
import { BaseService } from './BaseService';
import { logger } from '../logger';
import { unifiedConfig } from '../config/unifiedConfig';
import type { RequestCtx } from '../context';
import { BusinessProspectService } from './BusinessProspectService';
import {
  generateProspectReportCode,
  generateProspectReportLinkId,
} from '../lib/id-generator';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { resolveSeedLocationScope } from '../lib/seed-audit-chain';
import { surfaceNoun, surfaceRef } from '../lib/channel-surfaces';
import { PRESENT_STATUSES, platformLabel } from '../lib/platform-presence';
import { archetypeFacts, sharedCoreKeys } from '../lib/archetype-facts';
import {
  websitePositioningAuditSchema,
  type WebsitePositioningAudit,
} from '../validators/website-positioning.schema';
import { businessAnalysisSchema } from '../validators/business-analysis.schema';
import {
  PROSPECT_REPORT_TIERS,
  PROSPECT_REPORT_CHAPTER_IDS,
  type ProspectReportDto,
  type ProspectReportTier,
  type ProspectReportChapterId,
  type ProspectReportChapterDto,
  type WebsiteChapterDto,
  type RepairChapterDto,
  type ReportProblemDto,
} from '../validators/prospect-report-dto.schema';
import {
  isClaimStatusText,
  filterClaimStatusSentences,
  scrubClaimStatusClauses,
} from '../lib/claim-status-filter';

// ─── Chapter registry (§0.4 sprint contract) ──────────────────────────────

/** Display/context fields a chapter builder needs beyond the audit JSON. */
export interface ChapterContext {
  businessName: string;
  websiteUrl: string | null;
  category: string | null;
  /** Audit row created_at (ISO) — the report's "prepared" provenance. */
  auditedAt: string;
}

export interface ChapterBuildOpts {
  /** §2 — include the detailed must_have_pages plan (operator-gated). */
  includePagePlan?: boolean;
  /** Location scope — restrict the sibling set to this seed's location
   *  (chain-shared prospects fan the whole chain into one family). Signed
   *  into the token as the 5th segment; absent = prospect-wide (legacy). */
  subjectSeedId?: string;
}

interface ChapterBuilder {
  /** mkt_audits_list.platform value this chapter builds from. */
  source: string;
  /** Owner-facing chapter title ("Your website today"). */
  title: string;
  /** Teaser title for the locked-card surface ("Your website"). */
  teaserTitle: string;
}

/**
 * Chapter id ↔ audit source ↔ display titles. Every chapter except
 * `website` is a filtered owner-safe extract of the same `business_analysis`
 * audit — the archetype extract decides which slice the sibling contributes.
 */
export const CHAPTER_BUILDERS: Record<ProspectReportChapterId, ChapterBuilder> = {
  website: {
    source: 'website_positioning',
    title: 'Your website today',
    teaserTitle: 'Your website',
  },
  // A5 multi-signal / PB-05 — the full-footprint chapter.
  repair: {
    source: 'business_analysis',
    title: 'Your online listings',
    teaserTitle: 'Your public profiles',
  },
  // A3 listing drift (PB-01 profile repair / PB-06 visual refresh) — NAP
  // consistency, displayed-name/address/phone drift, unclaimed profiles.
  drift: {
    source: 'business_analysis',
    title: 'Your business details across listings',
    teaserTitle: 'Listing consistency',
  },
  // A8 profile presence (PB-09) — which platforms the business exists on,
  // claimed vs. missing, and integrity failures that block discovery.
  presence: {
    source: 'business_analysis',
    title: 'Where customers can find you',
    teaserTitle: 'Profile presence',
  },
  // A4 CTA gap (PB-03) — the website's next-step options.
  cta: {
    source: 'business_analysis',
    title: 'Your website\u2019s next step',
    teaserTitle: 'Calls to action',
  },
  // A1 review gap (PB-02) — volume, ratings, response cadence.
  reviews: {
    source: 'business_analysis',
    title: 'Your customer reviews',
    teaserTitle: 'Reviews',
  },
  // A2 negative recovery (PB-04) — unanswered negative reviews.
  recovery: {
    source: 'business_analysis',
    title: 'Unanswered negative reviews',
    teaserTitle: 'Review recovery',
  },
  // A6 product visibility (PB-07) — browsable shelves, pickup, photos.
  products: {
    source: 'business_analysis',
    title: 'Your products online',
    teaserTitle: 'Product visibility',
  },
};

/**
 * Declared archetype (from the sibling's operator-accepted triage result) →
 * the chapter that sibling contributes. A sibling with no accepted triage
 * declares nothing; `repair`/`website` then fall back to the campaign that
 * owns the audit row (legacy campaigns report without a declared route).
 */
export const ARCHETYPE_CHAPTERS: Record<string, ProspectReportChapterId> = {
  A1: 'reviews',
  A2: 'recovery',
  A3: 'drift',
  A4: 'cta',
  A5: 'repair',
  A6: 'products',
  A7: 'website',
  A8: 'presence',
};

// ─── Archetype briefing plumbing ──────────────────────────────────────────
//
// A routed sibling's briefing is the operator-facing twin of its report
// chapter: a `profile_repair_audit`-shaped seek execution whose prompt is
// fed the SAME deterministic fact slice the chapter renders (plus the
// internal ammunition the owner never sees). The analyst composes the
// narrative; the extract guarantees the briefing can never disagree with
// the owner-facing report. A5/A7 keep their own briefing lanes (triage +
// website positioning audit) — this covers the archetypes that have no
// dedicated diagnostic.

/** Template id → archetype binding for the per-archetype briefing seeks. */
export const ARCHETYPE_BRIEFING_TEMPLATES: Record<
  string,
  { archetype: string; issueType: string; label: string }
> = {
  'mpt-archetype-briefing-a1': {
    archetype: 'A1',
    issueType: 'review_gap',
    label: 'Review Gap & Acceleration',
  },
  'mpt-archetype-briefing-a2': {
    archetype: 'A2',
    issueType: 'negative_recovery',
    label: 'Negative Review Recovery',
  },
  'mpt-archetype-briefing-a3': {
    archetype: 'A3',
    issueType: 'listing_drift',
    label: 'Listing Drift & Visual Refresh',
  },
  'mpt-archetype-briefing-a4': {
    archetype: 'A4',
    issueType: 'cta_gap',
    label: 'CTA & Friction Gap',
  },
  'mpt-archetype-briefing-a6': {
    archetype: 'A6',
    issueType: 'product_visibility',
    label: 'Product Visibility',
  },
  'mpt-archetype-briefing-a8': {
    archetype: 'A8',
    issueType: 'profile_presence',
    label: 'Profile Presence & Integrity',
  },
};

/**
 * The deterministic fact slice an archetype briefing prompt is grounded in —
 * the same fields its report chapter renders, plus the internal layer the
 * owner-facing DTO redacts (detected_signals, outreach_problems,
 * alignment_scoring). Unparsed on purpose: this is prompt input, not a DTO —
 * schema validation happens in the builders.
 */
export function archetypeFactSlice(
  archetype: string,
  auditData: unknown,
): Record<string, unknown> {
  return {
    ...archetypeFactSliceBase(archetype, auditData),
    // The shared audit core (platform presence + normalized review counts),
    // spread into every archetype's slice. The briefing's `{{archetype_extract}}`
    // therefore carries the SAME presence map and counts the outreach opener
    // reads — `lib/archetype-facts` is the single source for both, so a
    // briefing-vs-opener disagreement is a test failure rather than a drift.
    ...sharedCoreKeys(archetypeFacts(archetype, auditData)),
  };
}

function archetypeFactSliceBase(
  archetype: string,
  auditData: unknown,
): Record<string, unknown> {
  const audit = (auditData ?? {}) as any;
  const internal = {
    detected_signals: audit.detected_signals ?? [],
    outreach_problems: audit.outreach_problems ?? [],
    alignment_scoring: audit.alignment_scoring ?? null,
  };
  const gapRows = (pattern: RegExp) => gapsMatching(audit, pattern);

  switch (archetype) {
    case 'A1':
      return {
        combined_review_metrics: audit.combined_review_metrics ?? null,
        platform_reviews: Object.fromEntries(
          platformEntriesOf(audit).map(([k, p]) => [
            k,
            {
              rating: p.rating ?? null,
              total_reviews: p.total_reviews ?? null,
              reviews_with_observable_response:
                p.reviews_with_observable_response ?? null,
              observable_unanswered_reviews:
                p.observable_unanswered_reviews ?? null,
            },
          ]),
        ),
        gap_rows: gapRows(/review|rating|response/i),
        ...internal,
      };
    case 'A2':
      return {
        unanswered_negative_review_examples:
          audit.unanswered_negative_review_examples ?? [],
        negative_review_themes: audit.negative_review_themes ?? [],
        unanswered_negative_reviews:
          audit.combined_review_metrics
            ?.observable_unanswered_negative_reviews ?? null,
        gap_rows: gapRows(/negative|review|rating|response/i),
        ...internal,
      };
    case 'A3':
      return {
        nap_consistency: audit.nap_consistency ?? null,
        platform_statuses: Object.fromEntries(
          platformEntriesOf(audit).map(([k, p]) => [k, p.profile_status]),
        ),
        google_displayed: audit.platforms?.google
          ? {
              displayed_name: audit.platforms.google.displayed_name ?? null,
              displayed_address:
                audit.platforms.google.displayed_address ?? null,
              displayed_phone: audit.platforms.google.displayed_phone ?? null,
              primary_category: audit.platforms.google.primary_category ?? null,
            }
          : null,
        gap_rows: gapRows(/name|address|phone|nap|hours?|photo|image|attribute/i),
        ...internal,
      };
    case 'A4':
      return {
        website_cta: {
          url: audit.website?.url ?? null,
          status: audit.website?.status ?? null,
          call_to_action_present: audit.website?.call_to_action_present ?? null,
          click_to_call_available: audit.website?.click_to_call_available ?? null,
          contact_information_visible:
            audit.website?.contact_information_visible ?? null,
          ordering_or_pickup_info_present:
            audit.website?.ordering_or_pickup_info_present ?? null,
          has_pickup_ordering: audit.website?.has_pickup_ordering ?? null,
          has_pickup_ordering_observed_on:
            audit.website?.has_pickup_ordering_observed_on ?? null,
          has_delivery_option: audit.website?.has_delivery_option ?? null,
          has_delivery_option_observed_on:
            audit.website?.has_delivery_option_observed_on ?? null,
          has_availability_inquiry:
            audit.website?.has_availability_inquiry ?? null,
          has_availability_inquiry_observed_on:
            audit.website?.has_availability_inquiry_observed_on ?? null,
          conversion_opportunities:
            audit.website?.conversion_opportunities ?? [],
          issues: audit.website?.issues ?? [],
        },
        gap_rows: gapRows(/cta|call|contact|order|pickup|delivery|inquiry|booking|conversion/i),
        ...internal,
      };
    case 'A6':
      return {
        business_type: audit.business_type ?? null,
        product_visibility: {
          has_product_browsing: audit.website?.has_product_browsing ?? null,
          has_product_browsing_observed_on:
            audit.website?.has_product_browsing_observed_on ?? null,
          product_categories_visible:
            audit.website?.product_categories_visible ?? [],
          has_pickup_ordering: audit.website?.has_pickup_ordering ?? null,
          has_pickup_ordering_observed_on:
            audit.website?.has_pickup_ordering_observed_on ?? null,
          has_delivery_option: audit.website?.has_delivery_option ?? null,
          has_delivery_option_observed_on:
            audit.website?.has_delivery_option_observed_on ?? null,
          ordering_or_pickup_info_present:
            audit.website?.ordering_or_pickup_info_present ?? null,
        },
        google_photos: audit.platforms?.google
          ? {
              photo_count: audit.platforms.google.photo_count ?? null,
              photo_types: audit.platforms.google.photo_types ?? [],
            }
          : null,
        gap_rows: gapRows(/product|photo|catalog|browse|pickup|delivery|availability|categor/i),
        ...internal,
      };
    case 'A8':
      return {
        platform_presence: Object.fromEntries(
          platformEntriesOf(audit).map(([k, p]) => [
            k,
            {
              profile_status: p.profile_status ?? null,
              claimed: p.claimed ?? null,
              profile_url: p.profile_url ?? null,
              rating: p.rating ?? null,
              total_reviews: p.total_reviews ?? null,
            },
          ]),
        ),
        render_control_absences: (audit.render_controls ?? [])
          .filter((r: any) => r?.determination === 'business_specific_failure')
          .map((r: any) => r?.platform)
          .filter(Boolean),
        // A second live listing for the same business (DS_DUPLICATE_LISTING) —
        // the structured facts the presence plan and keyword surface plan need:
        // which listing is older, which carries more reviews.
        alternate_profiles: Object.values(audit.platforms ?? {})
          .flatMap((p: any) => (Array.isArray(p?.alternate_profiles) ? p.alternate_profiles : []))
          .map((p: any) => ({
            name: p?.name ?? null,
            category: p?.category ?? null,
            rating: p?.rating ?? null,
            review_count: p?.review_count ?? null,
            first_seen: p?.first_seen ?? null,
          })),
        gap_rows: gapRows(/profile|listing|presence|claim|platform|directory|social|contact/i),
        ...internal,
      };
    default:
      return internal;
  }
}

// ─── §3.2 Verdict glosses (presence × ownership — all 21 cells + fallback) ──

const VERDICT_GLOSSES: Record<string, string> = {
  'present:owned_domain':
    'You have a working website on your own domain — the foundation is solid.',
  'present:platform_hosted':
    'Your website is live, but it sits on a hosted platform rather than a domain you own.',
  'present:none':
    "A website for your business is live, but it isn't on a domain you own.",

  'third_party_only:owned_domain':
    "You own a domain, but customers looking for your website land on a page on someone else's platform.",
  'third_party_only:platform_hosted':
    "Customers looking for your website find a page on someone else's platform.",
  'third_party_only:none':
    "Customers looking for your website find a page on someone else's platform.",

  'builder_subdomain:owned_domain':
    'You own a domain, but your website lives on a free builder subdomain instead of on it.',
  'builder_subdomain:platform_hosted':
    'Your website lives on a free builder subdomain, not a domain you own.',
  'builder_subdomain:none':
    'Your website lives on a free builder subdomain, not a domain you own.',

  'parked:owned_domain':
    'You own a domain, but it shows a parked page — no business content is on it.',
  'parked:platform_hosted':
    'Your website address shows a parked page — no business content is on it.',
  'parked:none':
    'Your website address shows a parked page — no business content is on it.',

  'hijacked:owned_domain':
    'Your domain resolves to content that has nothing to do with your business — the domain appears to have been taken over.',
  'hijacked:platform_hosted':
    'Your website address resolves to content that isn\u2019t yours — the domain appears to have been taken over.',
  'hijacked:none':
    'Your website address resolves to content that isn\u2019t yours — the domain appears to have been taken over.',

  'unfinished:owned_domain':
    'You own a domain, but the website on it was never finished — visitors land on a half-built page.',
  'unfinished:platform_hosted':
    'Your website was started but never finished — visitors land on a half-built page.',
  'unfinished:none':
    'Your website was started but never finished — visitors land on a half-built page.',

  'broken:owned_domain':
    'You own a domain, but the website on it fails to load — visitors hit an error.',
  'broken:platform_hosted':
    'Your website address fails to load — visitors hit an error.',
  'broken:none':
    'Your website address fails to load — visitors hit an error.',

  'no_presence:owned_domain':
    'You own a domain, but we could not find a live website on it.',
  'no_presence:platform_hosted':
    'We could not find a website for your business.',
  'no_presence:none':
    'We could not find a website for your business.',
};

const VERDICT_FALLBACK = 'We reviewed your web presence — details below.';

// ─── §4 Delivery-mode reframe ─────────────────────────────────────────────
//
// build_scope.recommended is diagnostic; the platform only delivers managed
// replacement. The owner-facing noun is always "the new site" — the platform
// never sells WordPress repair.

function fixHeadline(recommended: string, category: string | null): string {
  const how = category
    ? `how ${category.toLowerCase()} customers actually shop`
    : 'how your customers actually shop';
  if (recommended === 'repair' || recommended === 'secure_and_refresh') {
    return 'A fresh site that keeps everything already working — ordering, categories, your domain — and fixes what this report found.';
  }
  return `A new site built for ${how}.`;
}

// ─── §3.3 Met/unmet split ─────────────────────────────────────────────────
//
// A positioning_gaps row is MET when `actual` satisfies `expected`:
//   - actual === true (boolean expectation)
//   - string-equal (trimmed, case-insensitive)
//   - array set-equal (order-insensitive, normalized)
//   - number strictly equal
// Anything else — including a type mismatch — is unmet.

function normalizeScalar(v: unknown): string {
  return String(v).trim().toLowerCase();
}

export function gapIsMet(expected: unknown, actual: unknown): boolean {
  if (actual === true) return true;
  if (expected == null || actual == null) return false;

  if (Array.isArray(expected) || Array.isArray(actual)) {
    if (!Array.isArray(expected) || !Array.isArray(actual)) return false;
    if (expected.length !== actual.length) return false;
    const e = expected.map(normalizeScalar).sort();
    const a = actual.map(normalizeScalar).sort();
    return e.every((v, i) => v === a[i]);
  }

  if (typeof expected === 'number' || typeof actual === 'number') {
    return typeof expected === 'number' && typeof actual === 'number' && expected === actual;
  }

  if (typeof expected === 'string' && typeof actual === 'string') {
    return normalizeScalar(expected) === normalizeScalar(actual);
  }

  return false;
}

// ─── §3.4 Internal-line stripping ─────────────────────────────────────────
//
// verified_fields lines carrying lane plumbing never render: EVIDENCE
// COVERAGE banners, DISCOVERY provenance lines, prior_website_findings
// sourcing mechanics, unable_to_verify mechanics.

const INTERNAL_LINE_PATTERN =
  /^(EVIDENCE COVERAGE|DISCOVERY)\b|prior_website_findings|unable_to_verify/i;

export function isInternalLine(line: string): boolean {
  return INTERNAL_LINE_PATTERN.test(line);
}

// ─── Humanizers ───────────────────────────────────────────────────────────

function humanizeField(field: string): string {
  const spaced = field.replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// ─── business_analysis shared extracts ───────────────────────────────────
//
// The BA audit is one document read five ways — the archetype extractors
// below all pull from these shared helpers so the owner-facing vocabulary
// stays consistent across chapters.
//
// Platform presence + labels come from `lib/platform-presence` (the shared
// delegate) rather than local copies: the local `platformLabel` title-cased
// unknown keys, rendering `bbb` as "Bbb" and `apple_maps` as "Apple maps" in
// owner-facing PDFs, and the outreach layer had grown its own divergent copies
// of both the label map and the present-status set.

function platformEntriesOf(audit: {
  platforms?: Record<string, unknown> | null;
}): [string, any][] {
  return Object.entries(audit.platforms ?? {}).filter(
    ([, p]: [string, any]) => p && typeof p === 'object' && p.profile_status,
  ) as [string, any][];
}

function isPresentPlatform(p: any): boolean {
  return PRESENT_STATUSES.has(p.profile_status);
}

function isClaimedPlatform(p: any): boolean {
  return (
    p.profile_status === 'claimed' || p.profile_status === 'likely_claimed'
  );
}

function isUnclaimedPlatform(p: any): boolean {
  return (
    p.profile_status === 'unclaimed' ||
    p.profile_status === 'likely_unclaimed'
  );
}

/** Competitive benchmarks rendered as exemplar lines (shared by BA chapters). */
function competitiveFrameLines(audit: {
  competitive_benchmarks?: any[] | null;
}): string[] {
  return (audit.competitive_benchmarks ?? []).map((b) => {
    const rating =
      b.google_rating != null && b.google_review_count != null
        ? ` — ${b.google_rating}★ across ${b.google_review_count} Google reviews`
        : '';
    const format = b.store_format ? `, ${humanizeField(b.store_format)}` : '';
    return `${b.business_name}${format}${rating}`;
  });
}

/**
 * gap_analysis rows filtered to the field names an archetype owns. The gap
 * rows are already expected-vs-actual by definition; the filter scopes the
 * chapter to its slice of the diagnostic.
 */
function gapsMatching(
  audit: { gap_analysis?: { gaps?: any[] | null } | null },
  pattern: RegExp,
): any[] {
  return (audit.gap_analysis?.gaps ?? []).filter((g) =>
    pattern.test(`${g.platform ?? ''} ${g.field ?? ''}`),
  );
}

function gapToExpectation(gap: any): {
  field: string;
  expected_text: string;
  actual_text: string;
  note: string | null;
} {
  return {
    field: gap.platform
      ? `${platformLabel(gap.platform)} — ${humanizeField(gap.field)}`
      : humanizeField(gap.field),
    expected_text: formatValue(gap.expected),
    actual_text: formatValue(gap.actual),
    note: gap.gap_description ?? null,
  };
}

function formatValue(v: unknown): string {
  if (v === true) return 'present';
  if (v === false) return 'missing';
  if (v == null) return 'not found';
  if (Array.isArray(v)) return v.map(String).join(', ');
  return String(v);
}

// ─── Reportability gate ─────────────────────────────────────────────────
//
// Boundary: the partial lane exists for accelerated seed creation and
// partial-lane prompt serialization — NOT report generation. Report
// chapters build only from the full diagnostic audits (business_analysis,
// website_positioning) whose payloads satisfy their output schema — the
// BA run is where the analyst narrative lives (summary, public_narrative,
// outreach_problems, tier_rationale). A discovery stub carries only
// detected_signals (internal codes the owner DTO redacts anyway) and a
// machine summary, so there is literally no narrative material for a
// report to render.
//
// Not reportable:
//   - stub business_analysis rows (queue-promotion / campaign-derivation
//     signal carriers — isStubBusinessAnalysisAudit): triage signals, not
//     audit facts;
//   - category_identification rows and anything else outside the chapter
//     sources — real audits of a different kind, owned by the seed lane;
//   - malformed payloads (null blob, manual import that bypassed schema
//     validation).
//
// Without this gate the chapter builders' schema.parse throws and the
// whole report 500s — the prospect simply has no reportable audit yet
// (route → 404, panel self-silences).
export function auditIsReportable(a: {
  platform?: string | null;
  audit_data?: unknown;
}): boolean {
  if (!a?.platform || a.audit_data == null || typeof a.audit_data !== 'object') {
    return false;
  }
  if (isStubBusinessAnalysisAudit(a)) return false;
  if (a.platform === 'business_analysis') {
    return businessAnalysisSchema.safeParse(a.audit_data).success;
  }
  if (a.platform === 'website_positioning') {
    return websitePositioningAuditSchema.safeParse(a.audit_data).success;
  }
  return false;
}

/** Audit platforms that can produce a chapter — the `mkt_audits_list.platform`
 * values auditIsReportable can accept (business_analysis + website_positioning). */
export const REPORTABLE_AUDIT_SOURCES: string[] = [
  ...new Set(Object.values(CHAPTER_BUILDERS).map((b) => b.source)),
];

// ─── §2 annex — outreach problems in owner-facing framing ────────────────
//
// The audit's outreach_problems each carry two spoken lines (regular/hook —
// the same problem framed differently), so exactly one crosses the report
// boundary: `line` prefers the hook (the attention framing), falling back to
// regular. `outreach_use` (deployment tactics) and the unchosen line never
// emit. The input audit was already schema-validated by the chapter builder
// — this is a field pick, not a re-parse.

function ownerFacingProblems(auditData: unknown): ReportProblemDto[] {
  return mapOutreachProblems((auditData as any)?.outreach_problems);
}

function mapOutreachProblems(raw: unknown): ReportProblemDto[] {
  if (!Array.isArray(raw)) return [];
  const out: ReportProblemDto[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const problem = typeof entry.problem === 'string' ? entry.problem : '';
    const line =
      (typeof entry.hook === 'string' && entry.hook) ||
      (typeof entry.regular === 'string' && entry.regular) ||
      null;
    if (!problem && !line) continue;
    out.push({
      problem: problem || (line as string),
      line,
      solution: typeof entry.solution === 'string' ? entry.solution : null,
      evidence: typeof entry.evidence === 'string' ? entry.evidence : null,
    });
  }
  return out;
}

// Briefing executions (archetype briefings, per-issue repair seeks, triage)
// store their output in raw_output as a JSON document — usually wrapped in
// a profile_repair_audit / profile_repair_triage envelope and possibly
// markdown fences (same parse RepairBriefingCard does client-side).
// A bare-object fallback keeps the parse tolerant; malformed/unfinished
// outputs simply yield no pairs and the audit fallback applies.
function briefingProblemsFromRaw(rawOutput: unknown): ReportProblemDto[] {
  const parsed = parseBriefingRawOutput(rawOutput);
  if (!parsed) return [];
  return mapOutreachProblems(
    parsed?.profile_repair_audit?.outreach_problems ??
      parsed?.profile_repair_triage?.outreach_problems ??
      parsed?.outreach_problems,
  );
}

// ─── §2 annex — benefits (the upside counterpart to problems) ───────────
//
// `benefits` is a plain string array (no pairs, no internal fields) and is
// owner-speakable by directive — analyst-voice, no internal vocab, pricing,
// or feature names — so the lines cross the DTO boundary verbatim. Same
// precedence as problems: briefing executions win, the chapter audit is the
// fallback; visible chapters only.

function ownerFacingBenefits(auditData: unknown): string[] {
  return mapBenefitLines((auditData as any)?.benefits);
}

function mapBenefitLines(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((b): b is string => typeof b === 'string' && !!b.trim());
}

function parseBriefingRawOutput(rawOutput: unknown): any {
  if (typeof rawOutput !== 'string' || !rawOutput.trim()) return null;
  try {
    const cleaned = rawOutput
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```\s*$/i, '')
      .trim();
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

// ─── Claim-status gate (free tier) ───────────────────────────────────────
// Findings that a profile is unclaimed — or that its claim state could not
// be verified — advertise a hijackable profile to any reader when they sit
// on a public, indexable free chapter. tier=free scrubs them: the finding
// is dropped, mixed clauses are cut from kept items, and whole sentences
// go from summary/lead copy. tier=full is the verified-owner lane and
// keeps them intact. The shared predicate lives in lib/claim-status-filter
// (same gate on the seed-report preview and Market Intel partial lanes).

function filterFreeTierClaimStatus(chapter: ProspectReportChapterDto): ProspectReportChapterDto {
  return {
    ...chapter,
    summary: filterClaimStatusSentences(chapter.summary),
    costing_customers: chapter.costing_customers
      .filter((i) => !isClaimStatusText(i.headline))
      .map((i) => ({
        ...i,
        cost: scrubClaimStatusClauses(i.cost),
        evidence: scrubClaimStatusClauses(i.evidence),
      })),
    expectations: chapter.expectations
      .filter((e) => !isClaimStatusText(`${e.field} ${e.expected_text} ${e.actual_text}`))
      .map((e) => ({ ...e, note: scrubClaimStatusClauses(e.note) })),
    fix: { ...chapter.fix, scope_notes: filterClaimStatusSentences(chapter.fix.scope_notes) },
  };
}

function briefingBenefitsFromRaw(rawOutput: unknown): string[] {
  const parsed = parseBriefingRawOutput(rawOutput);
  if (!parsed) return [];
  return mapBenefitLines(
    parsed?.profile_repair_audit?.benefits ??
      parsed?.profile_repair_triage?.benefits ??
      parsed?.benefits,
  );
}

// ─── Service ──────────────────────────────────────────────────────────────

class ProspectReportService extends BaseService {
  private static instance: ProspectReportService;

  private constructor() {
    super();
  }

  public static getInstance(): ProspectReportService {
    if (!ProspectReportService.instance) {
      ProspectReportService.instance = new ProspectReportService();
    }
    return ProspectReportService.instance;
  }

  /**
   * L1 → L3 pure transform: a `website_positioning` audit becomes the owner
   * report's website chapter. Every emitted sentence traces to a schema
   * field — nothing is generated (§3.5 zero-fact guarantee).
   */
  buildWebsiteChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): WebsiteChapterDto {
    const audit: WebsitePositioningAudit =
      websitePositioningAuditSchema.parse(auditData);

    const verdict =
      VERDICT_GLOSSES[`${audit.presence_classification}:${audit.ownership}`] ??
      VERDICT_FALLBACK;

    // §3.3 — met rows lead ("already working"); unmet rows become
    // expected-vs-actual expectation cards.
    const alreadyWorking: string[] = [];
    const expectations: WebsiteChapterDto['expectations'] = [];
    for (const gap of audit.positioning_gaps ?? []) {
      if (gapIsMet(gap.expected, gap.actual)) {
        alreadyWorking.push(
          gap.gap_description ?? `${humanizeField(gap.field)} is in place.`,
        );
      } else {
        expectations.push({
          field: humanizeField(gap.field),
          expected_text: formatValue(gap.expected),
          actual_text: formatValue(gap.actual),
          note: gap.gap_description ?? null,
        });
      }
    }

    // §3.1 — non_negotiable first, vocabulary retitled out of internal terms.
    const costingCustomers = (audit.issues ?? [])
      .map((i) => ({
        headline: i.issue,
        cost: i.conversion_implication ?? null,
        evidence: i.evidence ?? null,
        tier: (i.severity === 'non_negotiable' ? 'now' : 'worth_fixing') as
          | 'now'
          | 'worth_fixing',
      }))
      .sort((a, b) =>
        a.tier === b.tier ? 0 : a.tier === 'now' ? -1 : 1,
      );

    const chapter: WebsiteChapterDto = {
      chapter_id: 'website',
      title: CHAPTER_BUILDERS.website!.title,
      audited_at: ctx.auditedAt,
      category: ctx.category,
      summary: audit.summary ?? null,
      verdict,
      already_working: alreadyWorking,
      costing_customers: costingCustomers,
      expectations,
      competitive_frame: audit.competitive_frame ?? [],
      fix: {
        headline: fixHeadline(audit.build_scope?.recommended ?? 'rebuild', ctx.category),
        scope_notes: audit.build_scope?.scope_notes ?? null,
        page_plan: opts.includePagePlan
          ? audit.build_scope?.must_have_pages ?? []
          : null,
      },
    };

    logger.info('ProspectReportService.buildWebsiteChapter', undefined, {
      businessName: ctx.businessName,
      issues: costingCustomers.length,
      expectations: expectations.length,
      alreadyWorking: alreadyWorking.length,
      includePagePlan: !!opts.includePagePlan,
    });

    return chapter;
  }

  /**
   * Dispatch — route an audit row to the builder for its chapter. Every
   * BA-sourced chapter parses the same audit; the extractor scopes it.
   */
  private buildChapter(
    chapterId: ProspectReportChapterId,
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts,
  ): ProspectReportChapterDto {
    switch (chapterId) {
      case 'website':
        return this.buildWebsiteChapter(auditData, ctx, opts);
      case 'repair':
        return this.buildRepairChapter(auditData, ctx, opts);
      case 'drift':
        return this.buildDriftChapter(auditData, ctx, opts);
      case 'cta':
        return this.buildCtaChapter(auditData, ctx, opts);
      case 'reviews':
        return this.buildReviewsChapter(auditData, ctx, opts);
      case 'recovery':
        return this.buildRecoveryChapter(auditData, ctx, opts);
      case 'products':
        return this.buildProductsChapter(auditData, ctx, opts);
      case 'presence':
        return this.buildPresenceChapter(auditData, ctx, opts);
    }
  }

  /**
   * L1 → L3 transform for the `business_analysis` audit (the A5 / PB-05
   * repair track) — the "Your online listings" chapter.
   *
   * Owner-safety: detected_signals, alignment_scoring, recommended_tier
   * label, estimated_monthly_service_fee, digital_opportunity_score,
   * high_attention, render_controls, and sources never reach the DTO — the
   * platform's internal sales/scoring machinery stays internal.
   * outreach_problems surface only as the report-level `problems` annex
   * (sourced per visible chapter from the owning sibling's briefing
   * executions, audit pairs as fallback — never emitted per chapter).
   */
  buildRepairChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);

    // Verdict — identity confirmation × listing coverage.
    const platformEntries = platformEntriesOf(audit);
    const found = platformEntries.filter(([, p]) => isPresentPlatform(p));
    const unverifiedCount = platformEntries.length - found.length;

    const identityLine =
      audit.audit_metadata?.identity_status === 'confirmed'
        ? `We confirmed this business is ${ctx.businessName} across public sources.`
        : audit.audit_metadata?.identity_status === 'ambiguous'
          ? 'We found this business, though some public sources disagree on the details.'
          : audit.audit_metadata?.identity_status === 'mismatched'
            ? "We found listings that appear to be this business, but the details don't all match."
            : 'We reviewed the public listings for this business.';
    const coverageLine =
      found.length > 0
        ? `We found your business on ${found.length} major listing platform${found.length === 1 ? '' : 's'}${unverifiedCount > 0 ? ` (${unverifiedCount} more we could not verify)` : ''}.`
        : 'We could not confirm your business on the major listing platforms.';
    const verdict = `${identityLine} ${coverageLine}`;

    // Already working — claimed profiles, consistent NAP, reachable site,
    // answered reviews.
    const alreadyWorking: string[] = [];
    for (const [key, p] of platformEntries) {
      if (isClaimedPlatform(p)) {
        const metric =
          p.rating != null && p.total_reviews != null
            ? ` — ${p.rating}★ across ${p.total_reviews} reviews`
            : p.total_reviews != null
              ? ` — ${p.total_reviews} reviews`
              : '';
        alreadyWorking.push(
          `Your ${platformLabel(key)} listing is claimed${metric}.`,
        );
      }
    }
    if (audit.nap_consistency?.overall_status === 'consistent') {
      alreadyWorking.push(
        'Your name, address, and phone are consistent across the listings we checked.',
      );
    }
    if (audit.website?.status === 'working') {
      alreadyWorking.push('Your website loads and is reachable.');
    }
    const metrics = audit.combined_review_metrics;
    if ((metrics?.observable_reviews_with_response ?? 0) > 0) {
      alreadyWorking.push(
        "You've replied to some of your reviews — customers can see you answer.",
      );
    }

    // What's costing you customers — 'now' for high-severity gaps,
    // 'worth_fixing' for the rest. Headlines are owner-facing; internal
    // vocab (tier, score, signals) stays out.
    const costing: RepairChapterDto['costing_customers'] = [];
    for (const [key, p] of platformEntries) {
      const label = platformLabel(key);
      if (isUnclaimedPlatform(p)) {
        costing.push({
          headline: `Your ${label} listing is unclaimed`,
          cost:
            key === 'google'
              ? 'Anyone can suggest edits to your hours, phone, or address — and customers see a business nobody is managing.'
              : 'Customers see a profile nobody is managing — and anyone can suggest edits.',
          evidence: p.profile_url ?? null,
          tier: key === 'google' ? 'now' : 'worth_fixing',
        });
      }
    }
    if (audit.website?.status === 'broken') {
      costing.push({
        headline: 'Your website fails to load',
        cost: 'Customers who click through hit an error and go elsewhere.',
        evidence: audit.website.url ?? null,
        tier: 'now',
      });
    } else if (audit.website?.status === 'none_found') {
      costing.push({
        headline: 'We could not find a website for your business',
        cost: 'Customers who want to check your products or hours before visiting have nowhere to look.',
        evidence: null,
        tier: 'now',
      });
    } else if (audit.website?.status === 'social_media_only') {
      costing.push({
        headline: 'Your only web presence is a social-media page',
        cost: 'Customers looking for hours, products, or ordering hit a page that was never built for that.',
        evidence: audit.website.url ?? null,
        tier: 'worth_fixing',
      });
    } else if (
      audit.website?.status === 'hijacked' ||
      ((audit as any).detected_signals ?? []).includes('WC_DOMAIN_HIJACKED')
    ) {
      costing.push({
        headline: 'Your website link sends visitors to content that isn\u2019t yours',
        cost: 'Customers and reviewers trust your name — the link spends that trust on a page that isn\u2019t yours. The domain appears to have been taken over.',
        evidence: audit.website.url ?? null,
        tier: 'now',
      });
    }
    if ((metrics?.observable_unanswered_negative_reviews ?? 0) > 0) {
      costing.push({
        headline: `${metrics!.observable_unanswered_negative_reviews} negative review${metrics!.observable_unanswered_negative_reviews === 1 ? '' : 's'} with no public reply`,
        cost: 'A shopper reading those reviews sees silence — one answered complaint is worth more than five stars.',
        evidence: null,
        tier: 'now',
      });
    }
    if (audit.nap_consistency?.overall_status === 'major_inconsistencies') {
      costing.push({
        headline: 'Your name, address, or phone differ across listings',
        cost: 'Customers (and Google) see conflicting facts — calls and visits can go to the wrong place.',
        evidence: (audit.nap_consistency.material_issues ?? []).join('; ') || null,
        tier: 'now',
      });
    } else if (audit.nap_consistency?.overall_status === 'minor_variations') {
      costing.push({
        headline: 'Small differences in your name, address, or phone across listings',
        cost: 'Minor drift still confuses search — and some customers.',
        evidence: (audit.nap_consistency.material_issues ?? []).join('; ') || null,
        tier: 'worth_fixing',
      });
    }
    if (
      (metrics?.observable_unanswered_reviews ?? 0) > 0 &&
      !(metrics?.observable_unanswered_negative_reviews ?? 0)
    ) {
      costing.push({
        headline: `${metrics!.observable_unanswered_reviews} review${metrics!.observable_unanswered_reviews === 1 ? '' : 's'} with no public reply`,
        cost: 'Unanswered reviews — even positive ones — read as a business that isn\u2019t paying attention.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }
    for (const issue of audit.website?.issues ?? []) {
      costing.push({ headline: issue, cost: null, evidence: null, tier: 'worth_fixing' });
    }
    costing.sort((a, b) =>
      a.tier === b.tier ? 0 : a.tier === 'now' ? -1 : 1,
    );

    // Expectations — every gap_analysis row is an expected-vs-actual miss by
    // definition (the gold-standard comparison is the audit's job).
    const expectations: RepairChapterDto['expectations'] = (
      audit.gap_analysis?.gaps ?? []
    ).map(gapToExpectation);

    // Competitive frame — benchmark businesses as exemplar lines.
    const competitiveFrame = competitiveFrameLines(audit);

    const chapter: RepairChapterDto = {
      chapter_id: 'repair',
      title: CHAPTER_BUILDERS.repair!.title,
      audited_at: ctx.auditedAt,
      category: ctx.category,
      summary: audit.summary ?? null,
      verdict,
      already_working: alreadyWorking,
      costing_customers: costing,
      expectations,
      competitive_frame: competitiveFrame,
      fix: {
        headline:
          'A cleanup of your public listings — claimed, consistent, and every review answered.',
        scope_notes: audit.tier_rationale ?? null,
        page_plan: opts.includePagePlan
          ? (audit.recommended_services ?? [])
          : null,
      },
    };

    logger.info('ProspectReportService.buildRepairChapter', undefined, {
      businessName: ctx.businessName,
      issues: costing.length,
      expectations: expectations.length,
      alreadyWorking: alreadyWorking.length,
      includePagePlan: !!opts.includePagePlan,
    });

    return chapter;
  }

  /**
   * Shared envelope for the BA-sourced archetype chapters — the extractor
   * supplies verdict/working/costing/expectations; this fills the common
   * owner-safe fields. Summary stays null: the verdict IS the lead, and a
   * chapter shouldn't repeat the audit's one top-level summary five times.
   */
  private baChapter(
    chapterId: ProspectReportChapterId,
    ctx: ChapterContext,
    opts: ChapterBuildOpts,
    audit: { summary?: string | null; tier_rationale?: string | null; recommended_services?: string[] },
    parts: {
      verdict: string;
      alreadyWorking: string[];
      costing: RepairChapterDto['costing_customers'];
      expectations: RepairChapterDto['expectations'];
      competitiveFrame: string[];
      fixHeadline: string;
    },
  ): RepairChapterDto {
    parts.costing.sort((a, b) =>
      a.tier === b.tier ? 0 : a.tier === 'now' ? -1 : 1,
    );
    return {
      chapter_id: chapterId,
      title: CHAPTER_BUILDERS[chapterId].title,
      audited_at: ctx.auditedAt,
      category: ctx.category,
      summary: null,
      verdict: parts.verdict,
      already_working: parts.alreadyWorking,
      costing_customers: parts.costing,
      expectations: parts.expectations,
      competitive_frame: parts.competitiveFrame,
      fix: {
        headline: parts.fixHeadline,
        scope_notes: audit.tier_rationale ?? null,
        page_plan: opts.includePagePlan
          ? (audit.recommended_services ?? [])
          : null,
      },
    };
  }

  /**
   * A3 listing drift (PB-01 / PB-06) — "Your business details across
   * listings": NAP consistency, displayed-name/address/phone drift, and the
   * unclaimed profiles where anyone can edit the details.
   */
  buildDriftChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const nap = audit.nap_consistency;
    const platformEntries = platformEntriesOf(audit);

    const verdict =
      nap?.overall_status === 'consistent'
        ? 'Your business name, address, and phone agree everywhere we could check.'
        : nap?.overall_status === 'minor_variations'
          ? 'Your name, address, and phone mostly agree across listings — with small differences that add up.'
          : nap?.overall_status === 'major_inconsistencies'
            ? 'Your name, address, or phone disagree across listings — customers can end up at the wrong place.'
            : 'We could not fully verify how consistently your business details appear across listings.';

    const alreadyWorking: string[] = [];
    if (nap?.overall_status === 'consistent') {
      alreadyWorking.push(
        'Your name, address, and phone are consistent across the listings we checked.',
      );
    }
    const canonical = [
      nap?.canonical_name,
      nap?.canonical_address,
      [nap?.canonical_city, nap?.canonical_state, nap?.canonical_zip]
        .filter(Boolean)
        .join(' '),
      nap?.canonical_phone,
    ].filter(Boolean);
    if (canonical.length > 0) {
      alreadyWorking.push(
        `The details your listings should all carry: ${canonical.join(' — ')}.`,
      );
    }
    for (const [key, p] of platformEntries) {
      if (isClaimedPlatform(p)) {
        alreadyWorking.push(
          `Your ${platformLabel(key)} listing is claimed — nobody can edit its details but you.`,
        );
      }
    }

    const costing: RepairChapterDto['costing_customers'] = [];
    const variationCost = (
      label: string,
      values: string[] | undefined,
      tier: 'now' | 'worth_fixing',
      cost: string,
    ) => {
      if (!values?.length) return;
      costing.push({
        headline: `Your ${label} appears as ${values.length} different version${values.length === 1 ? '' : 's'}`,
        cost,
        evidence: values.join(' vs '),
        tier,
      });
    };
    variationCost(
      'business name',
      nap?.name_variations,
      nap?.overall_status === 'major_inconsistencies' ? 'now' : 'worth_fixing',
      'Search engines treat variants as different businesses — reviews and rankings get split.',
    );
    variationCost(
      'address',
      nap?.address_variations,
      nap?.overall_status === 'major_inconsistencies' ? 'now' : 'worth_fixing',
      'Customers following the wrong address never make it to your door.',
    );
    variationCost(
      'phone number',
      nap?.phone_variations,
      nap?.overall_status === 'major_inconsistencies' ? 'now' : 'worth_fixing',
      'Calls to the wrong number are customers you never hear about.',
    );
    for (const issue of nap?.material_issues ?? []) {
      costing.push({ headline: issue, cost: null, evidence: null, tier: 'now' });
    }
    for (const [key, p] of platformEntries) {
      if (isUnclaimedPlatform(p)) {
        costing.push({
          headline: `Your ${platformLabel(key)} listing is unclaimed`,
          cost: 'Unclaimed profiles accept edits from anyone — drift starts here.',
          evidence: p.profile_url ?? null,
          tier: 'worth_fixing',
        });
      }
    }

    const expectations = gapsMatching(
      audit,
      /name|address|phone|nap|hours?|photo|image|attribute/i,
    ).map(gapToExpectation);

    return this.baChapter('drift', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: competitiveFrameLines(audit),
      fixHeadline:
        'One consistent identity everywhere — the same name, address, phone, and hours on every listing.',
    });
  }

  /**
   * A4 CTA gap (PB-03) — "Your website's next step": whether a visitor can
   * do something — call, order, get directions — or just bounce.
   */
  buildCtaChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const site = audit.website;

    const flags: {
      key: keyof typeof site;
      label: string;
      missing: string;
      // §A (channel-scan spec): the product-visibility keys carry an
      // *_observed_on companion — the determination may have come from a
      // rendered channel surface, not the site. `missingOnSurface` is the
      // copy used when that companion names a non-owned surface.
      observedOnKey?: keyof typeof site;
      missingOnSurface?: (surface: string) => string;
    }[] = [
      {
        key: 'call_to_action_present',
        label: 'a clear call to action',
        missing: 'Your site has no clear call to action',
      },
      {
        key: 'click_to_call_available',
        label: 'click-to-call',
        missing: 'Your phone number isn\u2019t tap-to-call on the site',
      },
      {
        key: 'contact_information_visible',
        label: 'visible contact information',
        missing: 'Your contact information isn\u2019t visible on the site',
      },
      {
        key: 'ordering_or_pickup_info_present',
        label: 'ordering or pickup information',
        missing: 'Customers can\u2019t tell how to order or pick up',
      },
      {
        key: 'has_pickup_ordering',
        label: 'pickup ordering',
        missing: 'No way to order for pickup online',
        observedOnKey: 'has_pickup_ordering_observed_on',
        missingOnSurface: (s) => `No pickup ordering — stated on ${s}`,
      },
      {
        key: 'has_delivery_option',
        label: 'a delivery option',
        missing: 'No delivery option on the site',
        observedOnKey: 'has_delivery_option_observed_on',
        missingOnSurface: (s) => `No delivery option — stated on ${s}`,
      },
      {
        key: 'has_availability_inquiry',
        label: 'an availability inquiry',
        observedOnKey: 'has_availability_inquiry_observed_on',
        missing: 'Customers can\u2019t ask whether something is in stock',
      },
    ];
    const present = flags.filter((f) => site[f.key] === true);
    const missing = flags.filter((f) => site[f.key] === false);

    const verdict =
      site.status === 'none_found' || site.status === 'broken'
        ? 'Without a working site, every visit ends before it starts — there is no next step.'
        : missing.length === 0 && present.length > 0
          ? 'Your site gives visitors a clear next step — call, order, or visit.'
          : `Your site ${present.length > 0 ? `has ${present[0].label} but` : 'gives visitors'} ${missing.length > 0 ? 'missing ways to take the next step.' : 'no obvious next step.'}`;

    // §A: attribute channel-scoped facts to the surface named in
    // *_observed_on — an absent companion (legacy audits, where only the
    // site could verify) renders the site phrasing.
    const observedOn = (
      f: (typeof flags)[number],
    ): string | null | undefined =>
      f.observedOnKey
        ? (site[f.observedOnKey] as string | null | undefined)
        : 'owned_site';
    const channelUrl = (on: string | null | undefined): string | null =>
      (audit.channels_scanned ?? []).find((c) => c.channel === on)?.url ??
      null;

    const alreadyWorking = present.map((f) => {
      const on = observedOn(f);
      return on && on !== 'owned_site'
        ? `Your ${surfaceNoun(on)} advertises ${f.label}.`
        : `Your site offers ${f.label}.`;
    });

    const costing: RepairChapterDto['costing_customers'] = missing.map((f) => {
      const on = observedOn(f);
      const offSite = !!on && on !== 'owned_site';
      return {
      headline:
        offSite && f.missingOnSurface
          ? f.missingOnSurface(surfaceRef(on))
          : f.missing,
      cost: 'A visitor who can\u2019t act leaves — the next search result is one tap away.',
      evidence: offSite ? channelUrl(on) : site.url ?? null,
      tier:
        f.key === 'call_to_action_present' ||
        f.key === 'click_to_call_available' ||
        f.key === 'contact_information_visible'
          ? 'now'
          : 'worth_fixing',
      };
    });
    for (const opportunity of site.conversion_opportunities ?? []) {
      costing.push({
        headline: opportunity,
        cost: null,
        evidence: null,
        tier: 'worth_fixing',
      });
    }

    const expectations = gapsMatching(
      audit,
      /cta|call|contact|order|pickup|delivery|inquiry|booking|conversion/i,
    ).map(gapToExpectation);

    return this.baChapter('cta', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: [],
      fixHeadline:
        'Every page gets one obvious next step — call, order, or get directions.',
    });
  }

  /**
   * A1 review gap (PB-02) — "Your customer reviews": volume, ratings, and
   * whether reviews get a public reply.
   */
  buildReviewsChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const metrics = audit.combined_review_metrics;
    const platformEntries = platformEntriesOf(audit);

    const rated = platformEntries.filter(
      ([, p]) => p.rating != null && p.total_reviews != null,
    );
    const totalReviews = metrics?.observable_total_reviews ??
      rated.reduce((sum, [, p]) => sum + (p.total_reviews ?? 0), 0);
    const weighted = rated.reduce((sum, [, p]) => sum + p.rating * p.total_reviews, 0);
    const ratedCount = rated.reduce((sum, [, p]) => sum + p.total_reviews, 0);
    const avg = ratedCount > 0 ? Math.round((weighted / ratedCount) * 10) / 10 : null;

    const verdict =
      totalReviews > 0
        ? `We found ${totalReviews} review${totalReviews === 1 ? '' : 's'} across your listings${avg != null ? ` averaging ${avg}★` : ''}.`
        : 'We could not find customer reviews on your listings.';

    const alreadyWorking: string[] = [];
    for (const [key, p] of platformEntries) {
      if (p.rating != null && p.total_reviews != null && p.rating >= 4) {
        alreadyWorking.push(
          `Your ${platformLabel(key)} rating is ${p.rating}★ across ${p.total_reviews} reviews.`,
        );
      }
    }
    if ((metrics?.observable_reviews_with_response ?? 0) > 0) {
      alreadyWorking.push(
        'You\u2019ve replied to some of your reviews — customers can see you answer.',
      );
    }

    const costing: RepairChapterDto['costing_customers'] = [];
    if ((metrics?.observable_unanswered_negative_reviews ?? 0) > 0) {
      costing.push({
        headline: `${metrics!.observable_unanswered_negative_reviews} negative review${metrics!.observable_unanswered_negative_reviews === 1 ? '' : 's'} with no public reply`,
        cost: 'A shopper reading those reviews sees silence — one answered complaint is worth more than five stars.',
        evidence: null,
        tier: 'now',
      });
    }
    if (
      (metrics?.observable_unanswered_reviews ?? 0) > 0 &&
      !(metrics?.observable_unanswered_negative_reviews ?? 0)
    ) {
      costing.push({
        headline: `${metrics!.observable_unanswered_reviews} review${metrics!.observable_unanswered_reviews === 1 ? '' : 's'} with no public reply`,
        cost: 'Unanswered reviews — even positive ones — read as a business that isn\u2019t paying attention.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }
    for (const theme of audit.negative_review_themes ?? []) {
      costing.push({
        headline: `Customers mention: ${theme.theme}`,
        cost: theme.summary ?? null,
        evidence:
          theme.supporting_review_count != null
            ? `${theme.supporting_review_count} reviews`
            : null,
        tier: 'worth_fixing',
      });
    }

    const expectations = gapsMatching(
      audit,
      /review|rating|response/i,
    ).map(gapToExpectation);

    return this.baChapter('reviews', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: competitiveFrameLines(audit),
      fixHeadline:
        'A steady stream of fresh reviews — and a public reply on every one.',
    });
  }

  /**
   * A2 negative recovery (PB-04) — "Unanswered negative reviews": the
   * complaints sitting public with no reply, and the themes behind them.
   */
  buildRecoveryChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const metrics = audit.combined_review_metrics;
    const unansweredNeg = metrics?.observable_unanswered_negative_reviews ?? 0;

    const verdict =
      unansweredNeg > 0
        ? `${unansweredNeg} negative review${unansweredNeg === 1 ? ' sits' : 's sit'} publicly unanswered.`
        : 'We found no negative reviews sitting publicly unanswered.';

    const alreadyWorking: string[] = [];
    if ((metrics?.observable_reviews_with_response ?? 0) > 0) {
      alreadyWorking.push(
        'You\u2019ve replied to reviews in the past — the habit exists, it just needs to reach the complaints.',
      );
    }

    const costing: RepairChapterDto['costing_customers'] = [];
    for (const example of audit.unanswered_negative_review_examples ?? []) {
      costing.push({
        headline: `${platformLabel(example.platform)} review${example.rating != null ? ` (${example.rating}★)` : ''}: ${example.complaint_summary}`,
        cost: 'The next hundred readers see the complaint and the silence — not the resolution.',
        evidence: example.date ?? null,
        tier: 'now',
      });
    }
    for (const theme of audit.negative_review_themes ?? []) {
      costing.push({
        headline: `A pattern in negative reviews: ${theme.theme}`,
        cost: theme.summary ?? null,
        evidence:
          theme.supporting_review_count != null
            ? `${theme.supporting_review_count} reviews`
            : null,
        tier: 'worth_fixing',
      });
    }

    const expectations = gapsMatching(
      audit,
      /negative|review|rating|response/i,
    ).map(gapToExpectation);

    return this.baChapter('recovery', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: [],
      fixHeadline:
        'Every negative review answered publicly and professionally — the reply is for the next hundred readers.',
    });
  }

  /**
   * A6 product visibility (PB-07) — "Your products online": can customers
   * browse the shelves before they walk in — the platform's core question.
   */
  buildProductsChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const site = audit.website;
    const google = (audit.platforms as any)?.google;
    const isProductBusiness =
      audit.business_type === 'product' || audit.business_type === 'hybrid';

    const verdict = site.has_product_browsing
      ? 'Customers can browse what you sell before they walk in.'
      : isProductBusiness
        ? 'Your shelves are invisible online — customers can\u2019t see what you sell until they walk in.'
        : 'What you offer isn\u2019t listed online — customers can\u2019t see it until they ask.';

    const alreadyWorking: string[] = [];
    if (site.has_product_browsing) {
      alreadyWorking.push('Your products are browsable online.');
    }
    if ((site.product_categories_visible ?? []).length > 0) {
      alreadyWorking.push(
        `Your online listings show ${site.product_categories_visible!.length} product categor${site.product_categories_visible!.length === 1 ? 'y' : 'ies'}: ${site.product_categories_visible!.slice(0, 5).join(', ')}${site.product_categories_visible!.length > 5 ? '…' : ''}.`,
      );
    }
    if (google?.photo_count != null && google.photo_count > 0) {
      alreadyWorking.push(
        `Your Google listing shows ${google.photo_count} photo${google.photo_count === 1 ? '' : 's'}.`,
      );
    }
    // §A (channel-scan spec): pickup/delivery may be verified on a
    // non-owned surface — name it via the *_observed_on companion rather
    // than attributing the offer to the site.
    if (site.has_pickup_ordering === true) {
      const on = site.has_pickup_ordering_observed_on;
      alreadyWorking.push(
        on && on !== 'owned_site'
          ? `Customers can order for pickup via ${surfaceRef(on)}.`
          : 'Customers can order for pickup online.',
      );
    }
    if (site.has_delivery_option === true) {
      const on = site.has_delivery_option_observed_on;
      alreadyWorking.push(
        on && on !== 'owned_site'
          ? `Your ${surfaceNoun(on)} advertises a delivery option.`
          : 'Your site offers a delivery option.',
      );
    }

    const costing: RepairChapterDto['costing_customers'] = [];
    if (site.has_product_browsing === false) {
      costing.push({
        headline: isProductBusiness
          ? 'Your products aren\u2019t browsable online'
          : 'What you offer isn\u2019t listed online',
        cost: 'A customer who can\u2019t check first picks the store they can check.',
        evidence: site.url ?? null,
        tier: 'now',
      });
    }
    if (
      site.ordering_or_pickup_info_present === false &&
      site.has_pickup_ordering !== true
    ) {
      costing.push({
        headline: 'No pickup or ordering information online',
        cost: 'Customers who shop on their phone first go where ordering is clear.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }
    if (google?.photo_count === 0) {
      costing.push({
        headline: 'No photos on your Google listing',
        cost: 'Shelves people can\u2019t see are shelves people don\u2019t walk in for.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }

    const expectations = gapsMatching(
      audit,
      /product|photo|catalog|browse|pickup|delivery|availability|categor/i,
    ).map(gapToExpectation);

    return this.baChapter('products', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: competitiveFrameLines(audit),
      fixHeadline:
        'Your real shelves, online — browsable products, clear pickup, photos that show what\u2019s in stock.',
    });
  }

  /**
   * A8 profile presence (PB-09) — "Where customers can find you": which
   * platforms the business exists on, whether those profiles are claimed,
   * and integrity failures that block discovery. The profile_status enum
   * has no "absent" state, so missing platforms come from render-control
   * determinations and profile_presence gap rows — the same deterministic
   * evidence the A8 briefing fact slice carries. Internal signal codes are
   * translated to owner-safe lines and never surface verbatim.
   */
  buildPresenceChapter(
    auditData: unknown,
    ctx: ChapterContext,
    opts: ChapterBuildOpts = {},
  ): RepairChapterDto {
    const audit = businessAnalysisSchema.parse(auditData);
    const platformEntries = platformEntriesOf(audit);
    const signals: string[] = (audit as any).detected_signals ?? [];

    // Missing platforms — render-control-confirmed absences plus
    // profile_presence gap rows (the audit emits one per absent platform).
    const missingPlatforms = new Set<string>();
    for (const r of (audit as any).render_controls ?? []) {
      if (r?.determination === 'business_specific_failure' && r?.platform) {
        missingPlatforms.add(String(r.platform));
      }
    }
    for (const gap of audit.gap_analysis?.gaps ?? []) {
      if (gap?.field === 'profile_presence' && gap?.platform) {
        missingPlatforms.add(String(gap.platform));
      }
    }
    const missing = [...missingPlatforms];

    // Restricted — the profile exists but the public cannot see it
    // (data_status 'restricted' or a render-control 'restricted' verdict).
    // Not "working" (excluded from present) and not absent — a distinct
    // visibility failure that educates: being listed is not being seen.
    const restrictedKeys = new Set<string>();
    for (const [key, p] of platformEntries) {
      if (p.data_status === 'restricted') restrictedKeys.add(key);
    }
    for (const r of (audit as any).render_controls ?? []) {
      if (r?.determination === 'restricted' && r?.platform) {
        restrictedKeys.add(String(r.platform));
      }
    }
    const restricted = platformEntries.filter(([key]) => restrictedKeys.has(key));

    const present = platformEntries.filter(
      ([key, p]) => isPresentPlatform(p) && !restrictedKeys.has(key),
    );
    const unclaimed = platformEntries.filter(
      ([key, p]) => isUnclaimedPlatform(p) && !restrictedKeys.has(key),
    );

    // Verdict — coverage line over the platforms customers actually check.
    const checked = present.length + missing.length;
    const verdict =
      missing.length === 0 && checked > 0
        ? `We found your business on all ${checked} platform${checked === 1 ? '' : 's'} we checked — the question is whether they're working for you.`
        : missing.length > 0 && present.length > 0
          ? `We found your business on ${present.length} platform${present.length === 1 ? '' : 's'} — but not on ${missing.map((k) => platformLabel(k)).join(', ')}, where customers are also looking.`
          : missing.length > 0
            ? 'We could not find your business on the platforms customers check — to anyone searching, the business effectively doesn\u2019t exist.'
            : 'We could not fully verify where your business appears online.';

    // Already working — present + claimed profiles, consistent identity.
    const alreadyWorking: string[] = [];
    for (const [key, p] of present) {
      const label = platformLabel(key);
      if (isClaimedPlatform(p)) {
        alreadyWorking.push(`Your ${label} listing exists and is claimed — you control it.`);
      } else {
        alreadyWorking.push(`Your ${label} listing exists.`);
      }
    }
    if (audit.nap_consistency?.overall_status === 'consistent') {
      alreadyWorking.push(
        'Your name, address, and phone agree across the listings we could check.',
      );
    }

    // What's costing you customers — every missing profile is a door
    // customers can't walk through; integrity failures are worse than
    // absence (the platform shows the wrong business).
    const costing: RepairChapterDto['costing_customers'] = [];
    for (const key of missing) {
      costing.push({
        headline: `No ${platformLabel(key)} profile found`,
        cost:
          'Customers searching there find competitors instead — every missing profile is a stream of searches that ends somewhere else.',
        evidence: null,
        tier: 'now',
      });
    }
    for (const [key, p] of unclaimed) {
      costing.push({
        headline: `Your ${platformLabel(key)} listing is unclaimed`,
        cost:
          'An unclaimed profile accepts edits from anyone — and reads as a business nobody is managing.',
        evidence: p.profile_url ?? null,
        tier: 'worth_fixing',
      });
    }
    for (const [key, p] of restricted) {
      costing.push({
        headline: `Your ${platformLabel(key)} profile exists — but the public can\u2019t see it`,
        cost:
          'Being listed is not the same as being visible. A profile behind a wall is a door customers can see but can\u2019t open — making it public is the fix, not building a new one.',
        evidence: p.profile_url ?? null,
        tier: 'now',
      });
    }
    // A restricted platform flagged only by render_controls (no platform
    // entry — non-primary platforms live there) still earns its line.
    for (const key of restrictedKeys) {
      if (restricted.some(([k]) => k === key)) continue;
      costing.push({
        headline: `Your ${platformLabel(key)} profile exists — but the public can\u2019t see it`,
        cost:
          'Being listed is not the same as being visible — a hidden profile sends searching customers elsewhere. The fix is making it public.',
        evidence: null,
        tier: 'now',
      });
    }
    if (signals.includes('DS_PROFILE_SUSPENDED')) {
      costing.push({
        headline: 'A profile is suspended',
        cost: 'Suspended listings disappear from search entirely — worse than having no profile, because the platform knows the business and won\u2019t show it.',
        evidence: null,
        tier: 'now',
      });
    }
    if (signals.includes('DS_OWNERSHIP_DISPUTE') || signals.includes('DS_HIJACKED_LISTING')) {
      costing.push({
        headline: 'Someone else may control one of your listings',
        cost: 'Ownership disputes and unauthorized edits mean the profile customers see isn\u2019t in your hands.',
        evidence: null,
        tier: 'now',
      });
    }
    if (signals.includes('DS_DUPLICATE_LISTING')) {
      costing.push({
        headline: 'A duplicate listing exists',
        cost: 'Duplicates split your reviews and confuse search — the weaker copy often wins.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }
    if (signals.includes('DS_ADDRESS_VERIFICATION_BLOCK')) {
      costing.push({
        headline: 'Address verification is blocking a profile',
        cost: 'The profile can\u2019t activate until the address verifies — a paperwork stall that keeps you invisible.',
        evidence: null,
        tier: 'now',
      });
    }
    if (signals.includes('DS_BROKEN_PROFILE_LINK')) {
      costing.push({
        headline: 'A profile link is broken',
        cost: 'Customers who click through land on a dead page.',
        evidence: null,
        tier: 'worth_fixing',
      });
    }
    if (signals.includes('CP_MISSING_CONTACT_INFO')) {
      costing.push({
        headline: 'No contact information in your public footprint',
        cost: 'Customers who find you can\u2019t reach you — no phone, no way to ask.',
        evidence: null,
        tier: 'now',
      });
    }

    const expectations = gapsMatching(
      audit,
      /profile|listing|presence|claim|platform|directory|social|contact/i,
    ).map(gapToExpectation);

    return this.baChapter('presence', ctx, opts, audit, {
      verdict,
      alreadyWorking,
      costing,
      expectations,
      competitiveFrame: competitiveFrameLines(audit),
      fixHeadline:
        'A complete, claimed footprint — a real profile on every platform your customers check, under your control.',
    });
  }

  /**
   * §3.4 — the audit's data_quality is the honesty footer, minus internal
   * lane-plumbing lines. Unioned across chapters by the assembler (Phase 3).
   * Dispatches on the chapter's audit source — BA audits carry the same
   * verified/unavailable/limitations keys plus audit_metadata.limitations.
   */
  buildChapterDataQuality(
    auditData: unknown,
    chapterId: ProspectReportChapterId = 'website',
  ): {
    verified: string[];
    couldnt_check: string[];
    limitations: string[];
  } {
    if (CHAPTER_BUILDERS[chapterId]?.source === 'business_analysis') {
      const audit = businessAnalysisSchema.parse(auditData);
      const dq = audit.data_quality;
      return {
        verified: (dq.verified_fields ?? []).filter((l) => !isInternalLine(l)),
        couldnt_check: [
          ...(dq.unavailable_fields ?? []),
          // NAP/fact conflicts are honest "couldn't settle this" items.
          ...(dq.conflicts ?? []),
        ],
        limitations: [
          ...(dq.limitations ?? []),
          ...(audit.audit_metadata?.limitations ?? []),
        ].filter((l) => !isInternalLine(l)),
      };
    }
    const audit = websitePositioningAuditSchema.parse(auditData);
    const dq = audit.data_quality ?? {};
    return {
      verified: (dq.verified_fields ?? []).filter((l) => !isInternalLine(l)),
      couldnt_check: dq.unavailable_fields ?? [],
      limitations: dq.limitations ?? [],
    };
  }

  /** Teaser finding count for a withheld chapter (G-4): issues + unmet gaps. */
  chapterFindingCount(chapter: ProspectReportChapterDto): number {
    return chapter.costing_customers.length + chapter.expectations.length;
  }

  // ─── Signed tokens (§5.1, sprint §0.4) ─────────────────────────────────
  //
  // token = base64url(prospectId.tier.chapterList.flags) + "." + HMAC-SHA256
  // The signed chapter list is a permission scope, not a snapshot: a
  // website,repair token renders the repair chapter the moment its audit
  // lands (G-3). No exp at v1 — links are cheap to re-mint; rotating
  // PROSPECT_REPORT_TOKEN_SECRET invalidates all issued links.

  private get signingSecret(): string {
    const secret = unifiedConfig.prospectReportTokenSecret;
    if (!secret) {
      // unifiedConfig returns '' only when unset in production.
      logger.error(
        'PROSPECT_REPORT_TOKEN_SECRET is not set — prospect report tokens cannot be signed or verified',
        undefined,
        {},
      );
    }
    return secret;
  }

  mintToken(input: {
    prospectId: string;
    tier: ProspectReportTier;
    chapters: ProspectReportChapterId[];
    includePagePlan: boolean;
    /** Location scope — the seed this report renders for. Signed as the
     *  5th segment so a chain member's link can't serve another
     *  location's merged report. */
    subjectSeedId?: string;
  }): string | null {
    const secret = this.signingSecret;
    if (!secret) return null;
    const flags = input.includePagePlan ? 'p' : '-';
    // The subject must not break the 4|5-segment contract — a seed id
    // containing '.', ',' or whitespace silently drops the scope instead
    // of minting a token that can't verify.
    const subject =
      input.subjectSeedId && !/[.,\s]/.test(input.subjectSeedId)
        ? input.subjectSeedId
        : '';
    const inner =
      `${input.prospectId}.${input.tier}.${input.chapters.join(',')}.${flags}` +
      (subject ? `.${subject}` : '');
    const payload = Buffer.from(inner, 'utf8').toString('base64url');
    const sig = createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  verifyToken(token: string): {
    prospectId: string;
    tier: ProspectReportTier;
    chapters: ProspectReportChapterId[];
    includePagePlan: boolean;
    /** Location scope — present only on 5-segment tokens. */
    subjectSeedId?: string;
  } | null {
    const secret = this.signingSecret;
    if (!secret || !token) return null;
    const dot = token.indexOf('.');
    if (dot <= 0 || dot === token.length - 1 || token.indexOf('.', dot + 1) !== -1) {
      return null;
    }
    const payload = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = createHmac('sha256', secret).update(payload).digest('base64url');
    // Length check first — timingSafeEqual throws on unequal buffers.
    if (
      sig.length !== expected.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
    ) {
      return null;
    }
    const inner = Buffer.from(payload, 'base64url').toString('utf8');
    const seg = inner.split('.');
    if (seg.length !== 4 && seg.length !== 5) return null;
    const [prospectId, tier, chapterList, flags, subject] = seg;
    if (seg.length === 5 && !subject) return null;
    if (!prospectId || !(PROSPECT_REPORT_TIERS as readonly string[]).includes(tier)) {
      return null;
    }
    const chapters = chapterList
      .split(',')
      .filter((c): c is ProspectReportChapterId =>
        (PROSPECT_REPORT_CHAPTER_IDS as readonly string[]).includes(c),
      );
    if (chapters.length === 0) return null;
    return {
      prospectId,
      tier: tier as ProspectReportTier,
      chapters,
      includePagePlan: flags === 'p',
      subjectSeedId: subject || undefined,
    };
  }

  // ─── Short links (§5.2a — mkt_prospect_report_links) ────────────────────

  /**
   * Mint one links row per share action: the channel lives on the row, so
   * /r/pr/{code} resolves without a channel param and the scan attributes to
   * prospect_report_{channel} directly. 6-char code, collision-retry — same
   * mechanics as claim short codes, separate namespace (G-2).
   */
  async mintLinkCode(input: {
    prospectId: string;
    campaignId: string;
    token: string;
    tier: ProspectReportTier;
    chapters: ProspectReportChapterId[];
    channel: string;
    createdBy?: string | null;
    /** Operator preview mint — the row works (code + QR resolve) but is
     *  excluded from tenant ready-detection and scan-attributed to the
     *  prospect_report_preview surface. */
    preview?: boolean;
  }, ctx?: RequestCtx): Promise<string | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = generateProspectReportCode();
      const clash = await this.prisma.mkt_prospect_report_links.findFirst({
        where: { code: candidate },
        select: { id: true },
      });
      if (clash) {
        logger.warn('Prospect report link code collision, retrying', ctx, {
          candidate,
          attempt,
        });
        continue;
      }
      await this.prisma.mkt_prospect_report_links.create({
        data: {
          id: generateProspectReportLinkId(),
          code: candidate,
          business_prospect_id: input.prospectId,
          campaign_id: input.campaignId,
          token: input.token,
          tier: input.tier,
          chapters: input.chapters as any,
          channel: input.channel,
          created_by: input.createdBy ?? null,
          preview: input.preview === true,
        },
      });
      logger.info('ProspectReportService.mintLinkCode', ctx, {
        prospectId: input.prospectId,
        campaignId: input.campaignId,
        channel: input.channel,
        code: candidate,
      });
      return candidate;
    }
    logger.error('Prospect report link code generation exhausted retries', ctx, {
      prospectId: input.prospectId,
    });
    return null;
  }

  /** Resolve a /r/pr/{code} row — uppercase-normalized like claim codes. */
  async resolveLinkCode(
    code: string,
    ctx?: RequestCtx,
  ): Promise<{
    token: string;
    prospectId: string;
    campaignId: string;
    tier: string;
    chapters: string[];
    channel: string;
    preview: boolean;
  } | null> {
    const normalized = code.toUpperCase();
    const row = await this.prisma.mkt_prospect_report_links.findUnique({
      where: { code: normalized },
    });
    if (!row) return null;
    return {
      token: row.token,
      prospectId: row.business_prospect_id,
      campaignId: row.campaign_id,
      tier: row.tier,
      chapters: Array.isArray(row.chapters) ? (row.chapters as string[]) : [],
      channel: row.channel,
      preview: row.preview === true,
    };
  }

  /**
   * The campaigns a report may draw from. Unscoped = the whole prospect
   * (legacy singleton behavior). With a subject seed, restricted to that
   * seed's location via resolveSeedLocationScope — chain-shared prospects
   * otherwise render the earliest sibling's identity over the chain's
   * newest audits. A scope that resolves to zero in-prospect campaigns
   * degrades to unscoped rather than 404ing a signed link.
   */
  private async loadReportCampaigns(
    businessProspectId: string,
    subjectSeedId: string | undefined,
    ctx?: RequestCtx,
  ): Promise<any[]> {
    const campaigns = (await this.prisma.mkt_campaigns_list.findMany({
      where: { business_prospect_id: businessProspectId, scope: 'business' } as any,
      orderBy: { created_at: 'asc' },
      select: {
        id: true,
        business_name: true,
        website_url: true,
        category: true,
      },
    })) as any[];
    if (!subjectSeedId || campaigns.length === 0) return campaigns;
    try {
      const scope = await resolveSeedLocationScope(subjectSeedId, this.prisma);
      if (!scope) return campaigns;
      const allowed = new Set(scope.campaignIds);
      const scoped = campaigns.filter((c) => allowed.has(c.id));
      if (scoped.length > 0) return scoped;
      logger.warn(
        'Prospect report subject seed resolved to no in-prospect campaigns — unscoped fallback',
        ctx,
        { businessProspectId, subjectSeedId },
      );
    } catch (error) {
      logger.warn('Prospect report subject scoping failed — unscoped fallback', ctx, {
        businessProspectId,
        subjectSeedId,
        error: (error as Error).message,
      });
    }
    return campaigns;
  }

  /**
   * Re-sign a stored link row's token when its scope drifted. The row's
   * 6-char code is stable (printed QRs survive); only the signed payload
   * refreshes — covering pre-scope legacy tokens (subjectless) and
   * chapter-set drift (a new audit unlocking another chapter). Returns
   * the stored token when already current.
   */
  private async refreshLinkToken(
    row: { id: string; token: string | null; chapters: unknown },
    want: {
      prospectId: string;
      tier: ProspectReportTier;
      chapters: ProspectReportChapterId[];
      includePagePlan: boolean;
      subjectSeedId?: string;
    },
    ctx?: RequestCtx,
  ): Promise<string | null> {
    const decoded = row.token ? this.verifyToken(row.token) : null;
    const stale =
      !decoded ||
      decoded.tier !== want.tier ||
      decoded.includePagePlan !== want.includePagePlan ||
      decoded.chapters.join(',') !== want.chapters.join(',') ||
      (decoded.subjectSeedId ?? null) !== (want.subjectSeedId ?? null);
    if (!stale) return row.token;
    const fresh = this.mintToken(want);
    if (!fresh) return row.token;
    try {
      await this.prisma.mkt_prospect_report_links.update({
        where: { id: row.id },
        data: { token: fresh, chapters: want.chapters as any },
      });
      return fresh;
    } catch (error) {
      logger.warn('Prospect report link token refresh failed — serving stored token', ctx, {
        error: (error as Error).message,
      });
      return row.token;
    }
  }

  /**
   * Pick the find-or-mint link row for a subject seed: the row whose
   * decoded token already carries this seed, else a legacy subjectless
   * row whose minting campaign primary-owns THIS seed. Never adopt a row
   * minted under another location's campaign — a shared code healed back
   * and forth between scopes would ping-pong on every page load.
   */
  private pickSubjectLinkRow<
    T extends { token: string | null; campaign_id: string },
  >(
    rows: T[],
    subjectSeedId: string,
    primaryCampaignIds: readonly string[],
  ): T | null {
    const primary = new Set(primaryCampaignIds);
    return (
      rows.find((r) => this.verifyToken(r.token ?? '')?.subjectSeedId === subjectSeedId) ??
      rows.find(
        (r) =>
          !this.verifyToken(r.token ?? '')?.subjectSeedId && primary.has(r.campaign_id),
      ) ??
      null
    );
  }

  // ─── Assembly (§5.0, §5.1a) ─────────────────────────────────────────────

  /**
   * Declared archetype per campaign — the effective playbook (override ??
   * recommendation) of its operator-accepted triage result. Mirrors
   * MarketingCampaignService.resolveDeclaredArchetypes: campaigns with no
   * accepted triage are simply absent, and failure degrades to empty rather
   * than failing the report.
   */
  private async resolveSiblingArchetypes(
    campaignIds: string[],
    ctx?: RequestCtx,
  ): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (campaignIds.length === 0) return result;
    try {
      const rows = await this.prisma.mkt_campaign_triage_results.findMany({
        where: { campaign_id: { in: campaignIds } },
        include: {
          playbook: { select: { archetype: true } },
          overridden_playbook: { select: { archetype: true } },
        },
      });
      for (const row of rows as any[]) {
        if (row.is_operator_accepted !== true) continue;
        const archetype =
          row.overridden_playbook?.archetype ?? row.playbook?.archetype;
        if (archetype) result.set(row.campaign_id, archetype);
      }
    } catch (error) {
      logger.warn('Prospect report archetype resolution failed', ctx, {
        error: (error as Error).message,
        campaignCount: campaignIds.length,
      });
    }
    return result;
  }

  /**
   * Chapter → owning campaign. Each sibling contributes the chapter its
   * declared archetype maps to — provided that chapter's audit source exists
   * in the sibling set (first sibling wins when two share an archetype, e.g.
   * PB-01 and PB-06 both A3). Unclaimed `repair`/`website` chapters fall
   * back to the campaign that owns the audit row so legacy campaigns with no
   * accepted triage still report.
   */
  private resolveChapterOwners(
    campaigns: { id: string }[],
    audits: { campaign_id: string; platform: string }[],
    archetypes: Map<string, string>,
  ): Map<ProspectReportChapterId, string> {
    const owners = new Map<ProspectReportChapterId, string>();
    const sourcePresent = (source: string) =>
      audits.some((a) => a.platform === source);

    for (const campaign of campaigns) {
      const archetype = archetypes.get(campaign.id);
      const chapterId = archetype ? ARCHETYPE_CHAPTERS[archetype] : undefined;
      if (
        chapterId &&
        !owners.has(chapterId) &&
        sourcePresent(CHAPTER_BUILDERS[chapterId].source)
      ) {
        owners.set(chapterId, campaign.id);
      }
    }
    // Legacy fallback — audits on campaigns with no declared archetype.
    for (const id of ['repair', 'website'] as const) {
      if (owners.has(id)) continue;
      const audit = audits.find(
        (a) => a.platform === CHAPTER_BUILDERS[id].source,
      );
      if (audit) owners.set(id, audit.campaign_id);
    }
    return owners;
  }

  /**
   * Assemble the prospect-level report DTO over the sibling set.
   *
   * - allowedChapters is the signed permission scope (ordered — index 0 is
   *   the free-visible chapter). Chapters build only for scopes the token
   *   permits; a permitted chapter with no audit on file is simply absent.
   * - tier=free clamps to the first assembled chapter and converts the rest
   *   to locked teasers (title + finding count — never content, G-4).
   * - Returns null when no permitted chapter can be built (route → 404).
   */
  async assembleReport(
    businessProspectId: string,
    allowedChapters: ProspectReportChapterId[],
    tier: ProspectReportTier,
    opts: ChapterBuildOpts = {},
    ctx?: RequestCtx,
  ): Promise<ProspectReportDto | null> {
    // Sibling set — display fields the chapters + shell need. A subject
    // seed scopes the set to that location (chain-shared prospects).
    const campaigns = await this.loadReportCampaigns(
      businessProspectId,
      opts.subjectSeedId,
      ctx,
    );
    if (campaigns.length === 0) return null;
    const campaignIds = campaigns.map((c) => c.id as string);
    const campaignById = new Map(campaigns.map((c) => [c.id as string, c]));

    // Latest audit per registered chapter source across the sibling set —
    // same-column accumulation means reruns append rows (§9.1: latest wins).
    // Stub/malformed rows are not audits — filtered before ownership so a
    // signal-stub-only prospect resolves to "no reportable audit" (404),
    // not a schema-parse 500.
    const sources = [
      ...new Set(
        allowedChapters
          .map((c) => CHAPTER_BUILDERS[c]?.source)
          .filter((s): s is string => !!s),
      ),
    ];
    if (sources.length === 0) return null;

    const audits = (
      (await this.prisma.mkt_audits_list.findMany({
        where: { campaign_id: { in: campaignIds }, platform: { in: sources } },
        orderBy: { created_at: 'desc' },
        select: { campaign_id: true, platform: true, audit_data: true, created_at: true },
      })) as any[]
    ).filter(auditIsReportable);

    // Chapter ownership — each sibling contributes the chapter its declared
    // archetype maps to; the chapter renders under that sibling's name.
    const archetypes = await this.resolveSiblingArchetypes(campaignIds, ctx);
    const owners = this.resolveChapterOwners(campaigns, audits, archetypes);

    // Build permitted chapters in signed order; skip chapters no sibling
    // claimed (archetype chapters need their sibling; repair/website fall
    // back to the audit's own campaign).
    const built: {
      id: ProspectReportChapterId;
      chapter: ProspectReportChapterDto;
      dataQuality: { verified: string[]; couldnt_check: string[]; limitations: string[] };
      auditedAt: Date;
      auditData: unknown;
      ownerCampaignId: string;
    }[] = [];
    for (const chapterId of allowedChapters) {
      const builder = CHAPTER_BUILDERS[chapterId];
      if (!builder) continue;
      const ownerId = owners.get(chapterId);
      if (!ownerId) continue;
      const campaign = campaignById.get(ownerId);
      if (!campaign) continue;
      const audit = audits.find((a) => a.platform === builder.source);
      if (!audit) continue;
      try {
        const chapter = this.buildChapter(
          chapterId,
          audit.audit_data,
          {
            businessName: campaign.business_name ?? 'Your business',
            websiteUrl: campaign.website_url ?? null,
            category: campaign.category ?? null,
            auditedAt: (audit.created_at as Date).toISOString(),
          },
          opts,
        );
        built.push({
          id: chapterId,
          chapter,
          dataQuality: this.buildChapterDataQuality(audit.audit_data, chapterId),
          auditedAt: audit.created_at as Date,
          auditData: audit.audit_data,
          ownerCampaignId: ownerId,
        });
      } catch (error) {
        // A chapter that can't build is omitted, never fatal — same contract
        // as a missing audit: built.length === 0 → route 404.
        logger.warn('Prospect report chapter build failed — chapter omitted', ctx, {
          chapterId,
          campaignId: ownerId,
          error: (error as Error).message,
        });
      }
    }
    if (built.length === 0) return null;

    // §5.1a — tier=free: first assembled chapter visible, rest are teasers.
    const visible = tier === 'free' ? built.slice(0, 1) : built;
    const withheld = tier === 'free' ? built.slice(1) : [];
    const lockedChapters = withheld.map((b) => ({
      chapter_id: b.id,
      title: CHAPTER_BUILDERS[b.id]?.teaserTitle ?? b.id,
      finding_count: this.chapterFindingCount(b.chapter),
      teaser: `${CHAPTER_BUILDERS[b.id]?.teaserTitle ?? 'This chapter'} — ${this.chapterFindingCount(b.chapter)} finding${this.chapterFindingCount(b.chapter) === 1 ? '' : 's'} inside`,
    }));

    // Claim-status gate — the free chapter is public + indexable, so
    // "unclaimed"/"couldn't verify claimed" findings (a hijackable-profile
    // advertisement) are scrubbed from everything it renders. Locked
    // teasers keep true counts — the withheld content stays whole for the
    // verified-owner tier.
    if (tier === 'free') {
      for (const b of visible) b.chapter = filterFreeTierClaimStatus(b.chapter);
    }

    // §6.2 — single chapter: summary verbatim; multi: composite + bullets.
    const teaserTitles = built.map(
      (b) => CHAPTER_BUILDERS[b.id]?.teaserTitle ?? 'this area',
    );
    const shortVersion =
      visible.length === 1
        ? {
            lead: visible[0].chapter.summary ?? visible[0].chapter.verdict,
            bullets: [] as string[],
          }
        : {
            lead: `We reviewed ${teaserTitles
              .map((t) => t.toLowerCase())
              .join(' and ')} — here's what we found.`,
            bullets: built
              .map((b) => (tier === 'free' ? filterClaimStatusSentences(b.chapter.summary) : b.chapter.summary))
              .filter((s): s is string => !!s),
          };

    // §6.5 — unioned data_quality across *visible* chapters (deduped);
    // withheld chapters' internals never enter the DTO.
    const union = <T>(lists: T[][]): T[] => [...new Set(lists.flat())];
    const dataQuality = {
      verified: union(visible.map((b) => b.dataQuality.verified)),
      couldnt_check: union(visible.map((b) => b.dataQuality.couldnt_check)).filter(
        (l) => tier !== 'free' || !isClaimStatusText(l),
      ),
      limitations: union(visible.map((b) => b.dataQuality.limitations)),
    };

    // §2 annex — outreach problem→solution pairs of the *visible* chapters,
    // unioned, deduped on the problem text, and capped at the 1–3 bound the
    // audits/briefings author to. Source precedence per chapter: the owning
    // sibling's briefing executions win (analyst-refined, archetype-scoped
    // copy that can differ from the audit's generic set); the chapter
    // audit's own outreach_problems are the fallback for un-briefed
    // chapters. Briefing pairs rank ahead of audit-fallback pairs so the
    // sharpest framing leads regardless of chapter order. Deduping still
    // matters — every BA-sourced chapter shares the one business_analysis
    // audit — and withheld chapters contribute nothing (tier clamp first).
    const briefingAnnex = await this.loadBriefingAnnex(
      [...new Set(visible.map((b) => b.ownerCampaignId))],
      ctx,
    );
    const briefingProblems = briefingAnnex.problems;
    const seenProblems = new Set<string>();
    const problems: ReportProblemDto[] = [];
    const pushProblems = (pairs: ReportProblemDto[]) => {
      for (const p of pairs) {
        if (problems.length >= 3) return;
        const key = p.problem.trim().toLowerCase();
        if (seenProblems.has(key)) continue;
        seenProblems.add(key);
        problems.push(p);
      }
    };
    for (const b of visible) {
      pushProblems(briefingProblems.get(b.ownerCampaignId) ?? []);
    }
    for (const b of visible) {
      if (!briefingProblems.has(b.ownerCampaignId)) {
        pushProblems(ownerFacingProblems(b.auditData));
      }
    }

    // §2 annex — benefits, the upside counterpart to problems. Same source
    // precedence (briefing executions win, chapter audit is the fallback),
    // same tier clamp (visible chapters only), deduped on the line text.
    // Capped at 5 — the audits' own 2–5 bound keeps a multi-chapter union
    // from turning into a laundry list.
    const briefingBenefits = briefingAnnex.benefits;
    const seenBenefits = new Set<string>();
    const benefits: string[] = [];
    const pushBenefits = (lines: string[]) => {
      for (const line of lines) {
        if (benefits.length >= 5) return;
        const key = line.trim().toLowerCase();
        if (!key || seenBenefits.has(key)) continue;
        seenBenefits.add(key);
        benefits.push(line.trim());
      }
    };
    for (const b of visible) {
      pushBenefits(briefingBenefits.get(b.ownerCampaignId) ?? []);
    }
    for (const b of visible) {
      if (!briefingBenefits.has(b.ownerCampaignId)) {
        pushBenefits(ownerFacingBenefits(b.auditData));
      }
    }

    // Claim-status gate on the annexes — pairs whose problem/line asserts
    // an unclaimed (or unverifiable-claim) profile drop entirely; kept
    // pairs lose only the claim-status clauses in their evidence/solution.
    // Benefit lines that name the weakness ("...instead of sitting
    // unclaimed") go too. tier=full is untouched.
    if (tier === 'free') {
      for (let i = problems.length - 1; i >= 0; i--) {
        const p = problems[i];
        if (isClaimStatusText(p.problem) || isClaimStatusText(p.line)) {
          problems.splice(i, 1);
          continue;
        }
        p.evidence = scrubClaimStatusClauses(p.evidence);
        p.solution = filterClaimStatusSentences(p.solution);
      }
      for (let i = benefits.length - 1; i >= 0; i--) {
        if (isClaimStatusText(benefits[i])) benefits.splice(i, 1);
      }
    }

    // §6.6 — footer CTA: tenant subjects funnel to upgrade (§6 funnel
    // polarity), claim URL when any sibling is seeded, else contact.
    const cta = await this.resolveReportCta(campaignIds, ctx);

    const newestAudit = built.reduce((a, b) =>
      b.auditedAt > a.auditedAt ? b : a,
    );

    const report: ProspectReportDto = {
      report_kind: 'business_visibility',
      business_prospect_id: businessProspectId,
      subject_seed_id: opts.subjectSeedId,
      business_name: campaigns[0].business_name ?? 'Your business',
      prepared_at: newestAudit.auditedAt.toISOString(),
      website_url: campaigns[0].website_url ?? null,
      tier,
      short_version: shortVersion,
      chapters: visible.map((b) => b.chapter),
      locked_chapters: lockedChapters,
      problems,
      benefits,
      data_quality: dataQuality,
      cta,
    };

    logger.info('ProspectReportService.assembleReport', ctx, {
      businessProspectId,
      tier,
      requested: allowedChapters,
      built: built.map((b) => b.id),
      locked: withheld.map((b) => b.id),
    });

    return report;
  }

  /**
   * Latest briefing-sourced outreach problems per chapter-owner campaign.
   *
   * Archetype briefings, per-issue repair seeks, and triage briefings are
   * identified by their template's output_schema.name
   * (profile_repair_audit / profile_repair_triage) — the same key the
   * operator panels use (CampaignDetailClient / ArchetypeBriefingPanel), so
   * present and future briefing templates are covered without hardcoding
   * ids. Follows the panels' list→detail pattern: a lightweight projection
   * filters to briefing executions, then raw_output is fetched only for
   * the winners.
   *
   * Latest run per (campaign, template) wins (§9.1), so a repair sibling
   * can contribute pairs from each of its issue briefings + triage.
   * Failures degrade to an empty map — the audit fallback still applies.
   */
  private async loadBriefingAnnex(
    campaignIds: string[],
    ctx?: RequestCtx,
  ): Promise<{
    problems: Map<string, ReportProblemDto[]>;
    benefits: Map<string, string[]>;
  }> {
    const problems = new Map<string, ReportProblemDto[]>();
    const benefits = new Map<string, string[]>();
    if (campaignIds.length === 0) return { problems, benefits };
    try {
      const execs = (await this.prisma.mkt_prompt_executions_list.findMany({
        where: { campaign_id: { in: campaignIds } },
        orderBy: { executed_at: 'desc' },
        take: 200,
        select: {
          id: true,
          campaign_id: true,
          template_id: true,
          mkt_prompt_templates_list: { select: { output_schema: true } },
        },
      })) as any[];

      const latestPerTemplate = new Map<string, any>();
      for (const exec of execs) {
        const schemaName = exec.mkt_prompt_templates_list?.output_schema?.name;
        if (schemaName !== 'profile_repair_audit' && schemaName !== 'profile_repair_triage') {
          continue;
        }
        const key = `${exec.campaign_id}:${exec.template_id ?? ''}`;
        if (!latestPerTemplate.has(key)) latestPerTemplate.set(key, exec);
      }
      if (latestPerTemplate.size === 0) return { problems, benefits };

      const rows = (await this.prisma.mkt_prompt_executions_list.findMany({
        where: { id: { in: [...latestPerTemplate.values()].map((e) => e.id) } },
        orderBy: { executed_at: 'desc' },
        select: { campaign_id: true, raw_output: true },
      })) as any[];

      for (const row of rows) {
        const pairs = briefingProblemsFromRaw(row.raw_output);
        if (pairs.length > 0) {
          const list = problems.get(row.campaign_id) ?? [];
          problems.set(row.campaign_id, list.concat(pairs));
        }
        const lines = briefingBenefitsFromRaw(row.raw_output);
        if (lines.length > 0) {
          const list = benefits.get(row.campaign_id) ?? [];
          benefits.set(row.campaign_id, list.concat(lines));
        }
      }
    } catch (error) {
      logger.warn('Prospect report briefing annex resolution failed', ctx, {
        error: (error as Error).message,
      });
    }
    return { problems, benefits };
  }

  /**
   * Footer CTA resolution (§6.6 + ANY_BUSINESS_INTEL_REPORT_SPEC §6 funnel
   * polarity): a tenant-linked subject is already on the platform — its
   * report funnels to the upgrade surface, not a claim URL. Else the claim
   * URL of any sibling's live seed (primary link role first), else the
   * ops-contact fallback.
   */
  private async resolveReportCta(
    campaignIds: string[],
    ctx?: RequestCtx,
  ): Promise<ProspectReportDto['cta']> {
    try {
      const tenantRow = (await this.prisma.mkt_campaigns_list.findFirst({
        where: { id: { in: campaignIds }, tenant_id: { not: null } } as any,
        select: { tenant_id: true },
      })) as any;
      if (tenantRow?.tenant_id) {
        return {
          kind: 'upgrade',
          label: 'See your upgrade options',
          url: `${unifiedConfig.frontendUrl}/t/${tenantRow.tenant_id}/settings/subscription/upgrade`,
        };
      }
      const rows = await this.prisma.$queryRaw<any[]>`
        SELECT dct.short_code, dct.token
        FROM directory_seed_campaign_links dscl
        JOIN directory_claim_tokens dct ON dct.seed_id = dscl.seed_id
        WHERE dscl.campaign_id IN (${Prisma.join(campaignIds)})
          AND dct.consumed_at IS NULL
          AND dct.expires_at > now()
        ORDER BY (dscl.link_role = 'primary') DESC, dct.created_at DESC
        LIMIT 1
      `;
      const frontendUrl = unifiedConfig.frontendUrl;
      if (rows[0]) {
        const url = rows[0].short_code
          ? `${frontendUrl}/c/${rows[0].short_code}`
          : `${frontendUrl}/place/claim/${rows[0].token}`;
        return {
          kind: 'claim',
          label: 'Claim your free listing',
          url,
        };
      }
    } catch (error) {
      logger.warn('Prospect report claim CTA resolution failed', ctx, {
        error: (error as Error).message,
      });
    }
    return { kind: 'contact', label: 'Talk to us about the fix', url: null };
  }

  /**
   * Chapter ids that can actually be built for this prospect — one per
   * sibling whose declared archetype maps to a chapter whose audit source is
   * on file, plus the legacy repair/website fallback. Drives the panel's
   * chapter checkboxes — a chapter no sibling can own is never offered.
   */
  async listAvailableChapters(
    businessProspectId: string,
    ctx?: RequestCtx,
    subjectSeedId?: string,
  ): Promise<ProspectReportChapterId[]> {
    const owners = await this.resolveProspectChapterOwners(businessProspectId, ctx, subjectSeedId);
    return PROSPECT_REPORT_CHAPTER_IDS.filter((id) => owners.has(id));
  }

  /**
   * Chapter → owning campaign attribution (§5.5a): which sibling contributes
   * each chapter. The panel uses it to default each sibling's selection to
   * ITS OWN chapter — a PB-01 sibling defaults to `drift`, a PB-08 to
   * `website`, an A5 to `repair`; inherited audits never count as "its own".
   */
  async listChapterSources(
    businessProspectId: string,
    ctx?: RequestCtx,
    subjectSeedId?: string,
  ): Promise<Record<string, string>> {
    const owners = await this.resolveProspectChapterOwners(businessProspectId, ctx, subjectSeedId);
    return Object.fromEntries(owners);
  }

  /** Shared context loader for the two listing methods above. */
  private async resolveProspectChapterOwners(
    businessProspectId: string,
    ctx?: RequestCtx,
    subjectSeedId?: string,
  ): Promise<Map<ProspectReportChapterId, string>> {
    const campaigns = (await this.loadReportCampaigns(businessProspectId, subjectSeedId, ctx))
      .map((c: any) => ({ id: c.id as string }));
    const ids = campaigns.map((c) => c.id as string);
    if (ids.length === 0) return new Map();
    const sources = [...new Set(
      Object.values(CHAPTER_BUILDERS).map((b) => b.source),
    )];
    const audits = (
      (await this.prisma.mkt_audits_list.findMany({
        where: { campaign_id: { in: ids }, platform: { in: sources } },
        orderBy: { created_at: 'desc' },
        select: { campaign_id: true, platform: true, audit_data: true },
      })) as any[]
    ).filter(auditIsReportable);
    const archetypes = await this.resolveSiblingArchetypes(ids, ctx);
    return this.resolveChapterOwners(campaigns, audits, archetypes);
  }

  /**
   * Ensure a campaign is prospect-addressable (G-6): returns the campaign's
   * business_prospect_id, minting one via initializeProspectFromCampaign on
   * first share when absent.
   */
  async resolveProspectIdForCampaign(
    campaignId: string,
    ctx?: RequestCtx,
  ): Promise<string> {
    return BusinessProspectService.getInstance().initializeProspectFromCampaign(
      campaignId,
      ctx,
    );
  }

  /**
   * The location seed a campaign speaks for — its 'primary' link on a
   * live seed. Null for singletons and never-primary-linked campaigns:
   * prospect-wide reads are correct there.
   */
  async resolveSubjectSeedForCampaign(campaignId: string): Promise<string | null> {
    const rows = (await this.prisma.$queryRaw<{ seed_id: string }[]>`
      SELECT l.seed_id
      FROM directory_seed_campaign_links l
      JOIN directory_presence_seeds s ON s.id = l.seed_id
      WHERE l.campaign_id = ${campaignId}
        AND l.link_role = 'primary'
        AND s.status <> 'suppressed'
      ORDER BY l.created_at
      LIMIT 1
    `) as { seed_id: string }[];
    return rows?.[0]?.seed_id ?? null;
  }

  /**
   * The subject seed for a prospect-scoped call (paywall/unlock/grant —
   * routes that only carry the prospect id). An explicit seedId wins when
   * it is actually linked into the prospect; else the tenant's
   * primary-linked seed, but only when the tenant owns exactly ONE
   * location here — a multi-location owner is ambiguous and stays
   * prospect-wide rather than guessing.
   */
  async resolveSubjectSeedId(
    prospectId: string,
    opts: { seedId?: string | null; tenantId?: string | null },
  ): Promise<string | null> {
    if (opts.seedId) {
      const linked = (await this.prisma.$queryRaw<{ seed_id: string }[]>`
        SELECT l.seed_id
        FROM directory_seed_campaign_links l
        JOIN mkt_campaigns_list c ON c.id = l.campaign_id
        WHERE l.seed_id = ${opts.seedId}
          AND c.business_prospect_id = ${prospectId}
        LIMIT 1
      `) as { seed_id: string }[];
      if (linked?.[0]) return opts.seedId;
    }
    if (!opts.tenantId) return null;
    const rows = (await this.prisma.$queryRaw<{ seed_id: string }[]>`
      SELECT DISTINCT l.seed_id
      FROM directory_seed_campaign_links l
      JOIN mkt_campaigns_list c ON c.id = l.campaign_id
      JOIN directory_presence_seeds s ON s.id = l.seed_id
      WHERE c.business_prospect_id = ${prospectId}
        AND l.link_role = 'primary'
        AND s.tenant_id = ${opts.tenantId}
        AND s.status <> 'suppressed'
    `) as { seed_id: string }[];
    return rows?.length === 1 ? rows[0].seed_id : null;
  }

  // ─── Seed → owner-report offer (spec §5.7) ─────────────────────────────

  /**
   * Resolve the owner-report offer for a seed subject: seed → location
   * scope (`resolveSeedLocationScope` — the seed's own location's cut of
   * a chain-shared prospect) → prospect id → buildable chapters → this
   * seed's tier=free `banner` link.
   *
   * The banner link is find-or-mint per (prospect, subject seed): each
   * chain location serves its own code whose token signs the subject
   * seed, so scan attribution stays consolidated per location and no
   * location's page can render a sibling's merged report. The caller
   * owns the claimed-owner gate — this resolves the artifact only.
   * Null when the location has no reportable audit (the partial lane).
   */
  async resolveSeedOwnerReportOffer(
    seedId: string,
    ctx?: RequestCtx,
  ): Promise<{
    prospectId: string;
    campaignId: string;
    chapters: ProspectReportChapterId[];
    code: string;
    url: string;
    /** Honest teaser content from the assembled free report — real pain
     * headlines and locked-chapter counts, never marketing copy: the
     * promise is that the full report documents each pain and its fix. */
    painSummary: {
      /** Verified positives first — the free report's own `already_working`
       * + `benefits` lines (owner-speakable by the DTO contract). The
       * public card leads with these: the strengths are what give the
       * findings credibility. Capped at one fact — the anonymous preview
       * is a signal, not the report. Empty when the audit verified
       * nothing — never fabricated. */
      strengths: string[];
      /** Narrative pain lines — the free chapter's own content. The
       * offer card does not render these to anonymous viewers; the
       * detail stays inside the report page, where owner-directed
       * framing is in context. */
      headlines: string[];
      /** Category-level finding areas — every chapter's label + true
       * finding count + lock state. These are the card's public-facing
       * "negatives": honest about where the gaps sit without narrating
       * a named business's specifics to strangers. Unlocked chapters
       * also carry `fact` — their first real finding headline (already
       * claim-scrubbed at tier=free): a count alone points at a focus,
       * the fact states a truth. */
      areas: { title: string; fact?: string | null; findingCount: number; locked: boolean }[];
      findingCount: number;
      lockedChapters: { title: string; findingCount: number }[];
    };
  } | null> {
    // Location scope — the report renders THIS seed's location, not the
    // merged chain. Chain-shared prospects otherwise surface the earliest
    // sibling's name over the chain's newest audits.
    const scope = await resolveSeedLocationScope(seedId, this.prisma);
    const anchorCampaignId = scope?.anchorCampaignId;
    if (!scope || !anchorCampaignId) return null;

    // Prospect id — a location-family campaign already stamped wins; only
    // when none carries one do we initialize on the location's anchor (the
    // panel preview's same first-access convention).
    const stamped = (await this.prisma.mkt_campaigns_list.findFirst({
      where: {
        id: { in: scope.campaignIds },
        business_prospect_id: { not: null },
      } as any,
      orderBy: { created_at: 'asc' },
      select: { business_prospect_id: true },
    })) as any;
    const prospectId =
      (stamped?.business_prospect_id as string | null) ??
      (await this.resolveProspectIdForCampaign(anchorCampaignId, ctx));
    if (!prospectId) return null;

    const chapters = await this.listAvailableChapters(prospectId, ctx, seedId);
    if (chapters.length === 0) return null;

    // The honest preview — assemble the free tier once so the offer
    // surfaces carry the real pain lines and true locked-chapter counts.
    const free = await this.assembleReport(
      prospectId,
      chapters,
      'free',
      { subjectSeedId: seedId },
      ctx,
    );
    if (!free) return null;
    const painSummary = {
      strengths: [
        ...new Set(
          [
            ...free.chapters.flatMap((c) => c.already_working),
            ...free.benefits,
          ]
            .map((s) => s.trim())
            .filter(Boolean),
        ),
      ].slice(0, 1),
      headlines: [
        ...free.problems.map((p) => p.problem),
        ...free.chapters.flatMap((c) => c.costing_customers.map((i) => i.headline)),
      ]
        .filter((h): h is string => !!h)
        .slice(0, 1),
      areas: [
        ...free.chapters.map((c) => ({
          title: CHAPTER_BUILDERS[c.chapter_id]?.teaserTitle ?? c.title,
          // The one public fact — the chapter's first real finding
          // headline (tier=free already dropped claim-status items; the
          // check is belt-and-braces). Locked chapters state nothing.
          fact: c.costing_customers.find((i) => !isClaimStatusText(i.headline))?.headline ?? null,
          findingCount: this.chapterFindingCount(c),
          locked: false,
        })),
        ...free.locked_chapters.map((l) => ({
          title: l.title,
          findingCount: l.finding_count,
          locked: true,
        })),
      ],
      findingCount: free.chapters.reduce((n, c) => n + c.costing_customers.length, 0),
      lockedChapters: free.locked_chapters.map((l) => ({
        title: l.title,
        findingCount: l.finding_count,
      })),
    };

    const link = await this.findOrMintSeedChannelLink({
      seedId,
      prospectId,
      tier: 'free',
      channel: 'banner',
      includePagePlan: false,
      chapters,
      primaryCampaignIds: scope.primaryCampaignIds,
      anchorCampaignId,
      ctx,
    });
    if (!link) return null;
    return { prospectId, campaignId: anchorCampaignId, chapters, code: link.code, url: link.url, painSummary };
  }

  /**
   * Find-or-mint the seed's own link row for (prospect, channel, tier):
   * adopt the row whose token already carries this seed, or a legacy
   * subjectless row minted under this seed's primary campaign — never
   * another location's code (a shared code healed back and forth would
   * ping-pong scopes on every page load). Stale tokens self-heal in
   * place; the code stays stable for printed QRs.
   */
  private async findOrMintSeedChannelLink(input: {
    seedId: string;
    prospectId: string;
    tier: ProspectReportTier;
    channel: string;
    includePagePlan: boolean;
    chapters: ProspectReportChapterId[];
    primaryCampaignIds: readonly string[];
    anchorCampaignId: string;
    ctx?: RequestCtx;
  }): Promise<{ code: string; url: string } | null> {
    const rows = (await this.prisma.mkt_prospect_report_links.findMany({
      where: {
        business_prospect_id: input.prospectId,
        channel: input.channel,
        tier: input.tier,
        preview: false,
      },
      orderBy: { created_at: 'asc' },
      select: { id: true, code: true, token: true, campaign_id: true, chapters: true },
    })) as any[];
    const want = {
      prospectId: input.prospectId,
      tier: input.tier,
      chapters: input.chapters,
      includePagePlan: input.includePagePlan,
      subjectSeedId: input.seedId,
    };
    const adopted = this.pickSubjectLinkRow(rows, input.seedId, input.primaryCampaignIds);
    if (adopted) {
      const token = await this.refreshLinkToken(adopted, want, input.ctx);
      if (token) return { code: adopted.code, url: `/r/pr/${adopted.code}` };
    }

    const token = this.mintToken(want);
    if (!token) return null;
    const code = await this.mintLinkCode(
      {
        prospectId: input.prospectId,
        campaignId: input.anchorCampaignId,
        token,
        tier: input.tier,
        chapters: input.chapters,
        channel: input.channel,
        createdBy: null,
      },
      input.ctx,
    );
    if (!code) return null;
    return { code, url: `/r/pr/${code}` };
  }

  /**
   * The seed's own /r/pr/ code inside its prospect — the dispatcher the
   * /r/pr scan route uses when a code is activated with a `?seed=` hint
   * that isn't the token's subject (a chain code landed on another
   * location's surface): the hinted location's own link answers instead.
   * Same channel + tier as the activated link. Null when the seed isn't
   * in a prospect or no chapter can build.
   */
  async resolveSeedChannelCode(
    seedId: string,
    channel: string,
    ctx?: RequestCtx,
  ): Promise<{ prospectId: string; code: string; url: string } | null> {
    const scope = await resolveSeedLocationScope(seedId, this.prisma);
    const anchorCampaignId = scope?.anchorCampaignId;
    if (!scope || !anchorCampaignId) return null;
    const stamped = (await this.prisma.mkt_campaigns_list.findFirst({
      where: {
        id: { in: scope.campaignIds },
        business_prospect_id: { not: null },
      } as any,
      orderBy: { created_at: 'asc' },
      select: { business_prospect_id: true },
    })) as any;
    const prospectId =
      (stamped?.business_prospect_id as string | null) ??
      (await this.resolveProspectIdForCampaign(anchorCampaignId, ctx));
    if (!prospectId) return null;
    const tier: ProspectReportTier = channel === 'unlock' ? 'full' : 'free';
    const includePagePlan = channel === 'unlock';
    const chapters = await this.listAvailableChapters(prospectId, ctx, seedId);
    if (chapters.length === 0) return null;
    const link = await this.findOrMintSeedChannelLink({
      seedId,
      prospectId,
      tier,
      channel,
      includePagePlan,
      chapters,
      primaryCampaignIds: scope.primaryCampaignIds,
      anchorCampaignId,
      ctx,
    });
    return link ? { prospectId, ...link } : null;
  }

  /**
   * The paid-rung artifact (spec §5.6): the prospect's tier=full
   * `channel='unlock'` link — find-or-mint so a re-entering unlocked owner
   * (old free link, banner CTA) lands on the same tracked code. Includes
   * the page plan: the full diagnostic's fix plan is part of the paid
   * deliverable. Null when no chapter can build or signing is off.
   */
  async findOrMintFullUnlockLink(
    prospectId: string,
    ctx?: RequestCtx,
    opts?: { subjectSeedId?: string; primaryCampaignIds?: readonly string[] },
  ): Promise<{ code: string; url: string } | null> {
    const subjectSeedId = opts?.subjectSeedId;
    const chapters = await this.listAvailableChapters(prospectId, ctx, subjectSeedId);
    if (chapters.length === 0) return null;

    // Location scope only matters when a subject seed is known — panel
    // previews and manual share flows keep prospect-wide semantics.
    const scope = subjectSeedId
      ? await resolveSeedLocationScope(subjectSeedId, this.prisma).catch(() => null)
      : null;
    const primaryIds = opts?.primaryCampaignIds ?? scope?.primaryCampaignIds ?? [];

    const rows = (await this.prisma.mkt_prospect_report_links.findMany({
      where: {
        business_prospect_id: prospectId,
        channel: 'unlock',
        tier: 'full',
        preview: false,
      },
      orderBy: { created_at: 'asc' },
      select: { id: true, code: true, token: true, campaign_id: true, chapters: true },
    })) as any[];
    const want = {
      prospectId,
      tier: 'full' as ProspectReportTier,
      chapters,
      includePagePlan: true,
      subjectSeedId,
    };
    const adopted = subjectSeedId
      ? this.pickSubjectLinkRow(rows, subjectSeedId, primaryIds)
      : (rows[0] ?? null);
    if (adopted) {
      const token = await this.refreshLinkToken(adopted, want, ctx);
      if (token) return { code: adopted.code, url: `/r/pr/${adopted.code}` };
    }

    const campaigns = await this.loadReportCampaigns(prospectId, subjectSeedId, ctx);
    const anchor = scope?.anchorCampaignId;
    const campaignId =
      (anchor && campaigns.some((c: any) => c.id === anchor) ? anchor : undefined) ??
      (campaigns[0]?.id as string | undefined) ??
      prospectId;

    const token = this.mintToken(want);
    if (!token) return null;
    const code = await this.mintLinkCode(
      {
        prospectId,
        campaignId,
        token,
        tier: 'full',
        chapters,
        channel: 'unlock',
        createdBy: null,
      },
      ctx,
    );
    if (!code) return null;
    return { code, url: `/r/pr/${code}` };
  }
}

export const prospectReportService = ProspectReportService.getInstance();
export default prospectReportService;
