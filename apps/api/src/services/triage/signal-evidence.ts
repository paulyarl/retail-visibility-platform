/**
 * Signal evidence collector — pure per-signal evidence harvester
 *
 * Builds the evidence payload stored on mkt_signal_captures rows. Harvest
 * precedence per signal:
 *
 *   1. authored — contract-upgrade detected_signals[] object entry
 *      ({code, narrative, subject_url, evidence, opportunity}) taken as-is.
 *   2. signal_checklist — the met:true entry's evidence sentence (covers the
 *      INT_* family in current payloads with zero prompt changes).
 *   3. mechanical — verbatim extraction from the audit fields the extractor
 *      reads, per signal family. Never invents — it quotes.
 *
 * context_quality: 'authored' when a narrative object entry exists,
 * 'mechanical' when extraction produced any evidence, 'bare' otherwise.
 *
 * Pure module — no DB access. Spec: docs/LocalBiz/SIGNAL_CAPTURE_INVENTORY_SPRINT_PLAN.md
 */

import { isBuilderSubdomainHost, isSocialPlatformHost } from './website-host-classification';

// ─── Types ───────────────────────────────────────────────────────────────

export interface AuthoredSignalEntry {
  code: string;
  narrative?: string | null;
  subject_url?: string | null;
  evidence?: string | null;
  opportunity?: string | null;
  platforms?: string[] | null;
}

export interface SignalEvidence {
  narrative: string | null;
  opportunity: string | null;
  evidence_citation: string | null;
  platforms: string[] | null;
  mechanical: {
    website_url?: string;
    host_class?: string;
    issue_texts?: string[];
    conversion_opportunities?: string[];
    checklist_evidence?: string;
    review_metrics?: Record<string, unknown>;
    negative_review_examples?: unknown[];
    nap_excerpt?: Record<string, unknown>;
    platform_excerpts?: Record<string, unknown>;
    gap_descriptions?: string[];
    market_opportunities?: string[];
    outreach_evidence?: string[];
    [key: string]: unknown;
  };
  context_quality: 'authored' | 'mechanical' | 'bare';
}

// ─── URL normalization ───────────────────────────────────────────────────

const TRACKING_PARAMS = new Set(['gclid', 'fbclid', 'ref', 'mc_cid', 'mc_eid', 'igshid']);

/**
 * Normalize a URL for inventory identity: strip tracking params (utm_*,
 * gclid, fbclid, …), trailing slashes, and lowercase the host. Returns null
 * for unparseable input — the caller preserves the raw URL in evidence.
 */
export function normalizeSubjectUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    const keep: [string, string][] = [];
    u.searchParams.forEach((value, key) => {
      const k = key.toLowerCase();
      if (k.startsWith('utm_') || TRACKING_PARAMS.has(k)) return;
      keep.push([key, value]);
    });
    const params = new URLSearchParams();
    for (const [k, v] of keep) params.append(k, v);
    const qs = params.toString();
    const host = u.host.toLowerCase();
    const path = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${host}${path}${qs ? `?${qs}` : ''}`;
  } catch {
    return null;
  }
}

// ─── Family extraction ───────────────────────────────────────────────────

function asArray(v: unknown): any[] {
  return Array.isArray(v) ? v : [];
}

function pickDefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && !(Array.isArray(v) && v.length === 0)) {
      (out as any)[k] = v;
    }
  }
  return out;
}

function hostClassOf(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (isBuilderSubdomainHost(url)) return 'builder_subdomain';
  if (isSocialPlatformHost(url)) return 'social_platform';
  return undefined;
}

function collectWebsiteEvidence(auditData: any): SignalEvidence['mechanical'] {
  const website = auditData?.website;
  if (!website || typeof website !== 'object') return {};
  return pickDefined({
    website_url: normalizeSubjectUrl(website.url) ?? website.url ?? undefined,
    host_class: hostClassOf(website.url),
    issue_texts: asArray(website.issues).filter((s) => typeof s === 'string'),
    conversion_opportunities: asArray(website.conversion_opportunities).filter((s) => typeof s === 'string'),
    website_status: website.status,
  });
}

function collectReviewEvidence(auditData: any): SignalEvidence['mechanical'] {
  const out: SignalEvidence['mechanical'] = {};
  const metrics = auditData?.combined_review_metrics;
  if (metrics && typeof metrics === 'object') {
    out.review_metrics = pickDefined({
      observable_total_reviews: metrics.observable_total_reviews,
      observable_unanswered_reviews: metrics.observable_unanswered_reviews,
      observable_unanswered_negative_reviews: metrics.observable_unanswered_negative_reviews,
      observable_response_rate_percent: metrics.observable_response_rate_percent,
      oldest_unanswered_review: metrics.oldest_unanswered_review,
      newest_unanswered_review: metrics.newest_unanswered_review,
    });
  }
  const examples = asArray(auditData?.unanswered_negative_review_examples)
    .slice(0, 3)
    .map((r: any) => pickDefined({
      platform: r?.platform,
      rating: r?.rating,
      date: r?.date,
      complaint_summary: r?.complaint_summary,
    }))
    .filter((r: any) => Object.keys(r).length > 0);
  if (examples.length > 0) out.negative_review_examples = examples;
  return out;
}

function collectNapEvidence(auditData: any): SignalEvidence['mechanical'] {
  const nap = auditData?.nap_consistency;
  if (!nap || typeof nap !== 'object') return {};
  const excerpt = pickDefined({
    overall_status: nap.overall_status,
    material_issues: asArray(nap.material_issues).filter((s) => typeof s === 'string'),
    address_variations: asArray(nap.address_variations).filter((s) => typeof s === 'string'),
    phone_variations: asArray(nap.phone_variations).filter((s) => typeof s === 'string'),
    name_variations: asArray(nap.name_variations).filter((s) => typeof s === 'string'),
  });
  return Object.keys(excerpt).length > 0 ? { nap_excerpt: excerpt } : {};
}

function collectPlatformEvidence(auditData: any, code: string): SignalEvidence['mechanical'] {
  const platforms = auditData?.platforms;
  if (!platforms || typeof platforms !== 'object') return {};
  const excerpts: Record<string, unknown> = {};
  for (const [key, block] of Object.entries(platforms)) {
    if (!block || typeof block !== 'object') continue;
    const b = block as any;
    const excerpt = pickDefined({
      profile_status: b.profile_status,
      rating: b.rating,
      total_reviews: b.total_reviews,
      photo_count: b.photo_count,
      primary_category: b.primary_category,
      displayed_address: b.displayed_address,
      profile_url: b.profile_url,
      profile_issues: asArray(b.profile_issues).filter((s) => typeof s === 'string'),
    });
    if (Object.keys(excerpt).length > 0) excerpts[key] = excerpt;
  }
  if (Object.keys(excerpts).length === 0) return {};
  // For single-platform signals (DS_MISSING_PROFILE etc.) the full excerpt is
  // still useful — the operator sees which platforms are weak at a glance.
  return { platform_excerpts: excerpts };
}

function collectGapJoins(auditData: any): SignalEvidence['mechanical'] {
  const out: SignalEvidence['mechanical'] = {};
  const gaps = asArray(auditData?.gap_analysis?.gaps)
    .map((g: any) => (typeof g?.gap_description === 'string' ? g.gap_description : null))
    .filter(Boolean);
  if (gaps.length > 0) out.gap_descriptions = gaps;
  const opps = asArray(auditData?.market_opportunities)
    .map((o: any) => (typeof o?.title === 'string' ? o.title : null))
    .filter(Boolean);
  if (opps.length > 0) out.market_opportunities = opps;
  return out;
}

function collectOutreachJoins(auditData: any, code: string): SignalEvidence['mechanical'] {
  // outreach_problems don't carry signal codes — join is heuristic: include
  // the evidence strings only for families where the problem text is likely
  // relevant, keyed by simple keyword overlap with the code family. Kept
  // conservative: only attach when the evidence text mentions a family term.
  const problems = asArray(auditData?.outreach_problems);
  if (problems.length === 0) return {};
  const familyTerms: Record<string, RegExp> = {
    RA: /review|rating|response/i,
    CP: /address|nap|yelp|listing|drift|location/i,
    WC: /website|domain|catalog|subdomain|ordering/i,
    DS: /profile|claimed|category|photo|hours|menu/i,
    VP: /photo|image|video/i,
  };
  const family = code.split('_')[0];
  const re = familyTerms[family];
  if (!re) return {};
  const hits = problems
    .map((p: any) => (typeof p?.evidence === 'string' && re.test(`${p.problem ?? ''} ${p.evidence}`) ? p.evidence : null))
    .filter(Boolean);
  return hits.length > 0 ? { outreach_evidence: hits } : {};
}

// ─── Main collector ──────────────────────────────────────────────────────

/**
 * Collect the evidence payload for one captured signal.
 *
 * @param code        The signal code being captured.
 * @param auditData   The audit payload (any schema carrying the standard blocks).
 * @param authored    The contract-upgrade object entry for this code, when the
 *                    model emitted one (null for bare-string emission or derived codes).
 */
export function collectSignalEvidence(
  code: string,
  auditData: any,
  authored?: AuthoredSignalEntry | null,
): SignalEvidence {
  const mechanical: SignalEvidence['mechanical'] = {};

  // signal_checklist harvest — model-authored evidence sentences for INT_*
  // codes (and any other code the analyst chose to checklist).
  const checklist = asArray(auditData?.signal_checklist).find(
    (e: any) => e?.signal === code && e?.met === true && typeof e?.evidence === 'string',
  );
  if (checklist) mechanical.checklist_evidence = checklist.evidence;

  // Family-scoped raw extraction.
  const family = code.split('_')[0];
  if (family === 'WC' || code === 'WC_BUILDER_SUBDOMAIN' || code === 'WC_THIRD_PARTY_DOMAIN') {
    Object.assign(mechanical, collectWebsiteEvidence(auditData));
  }
  if (family === 'RA') {
    Object.assign(mechanical, collectReviewEvidence(auditData));
  }
  if (family === 'CP') {
    Object.assign(mechanical, collectNapEvidence(auditData));
  }
  if (family === 'DS' || family === 'VP' || family === 'RA') {
    Object.assign(mechanical, collectPlatformEvidence(auditData, code));
  }
  // Generic joins — gap descriptions + market opportunities are useful for
  // every gap-family signal; outreach evidence attaches on keyword overlap.
  if (family !== 'INT') {
    Object.assign(mechanical, collectGapJoins(auditData));
    Object.assign(mechanical, collectOutreachJoins(auditData, code));
  }

  const narrative = authored?.narrative ?? null;
  const hasMechanical = Object.keys(mechanical).length > 0;
  const context_quality: SignalEvidence['context_quality'] = narrative
    ? 'authored'
    : hasMechanical
      ? 'mechanical'
      : 'bare';

  return {
    narrative,
    opportunity: authored?.opportunity ?? null,
    evidence_citation: authored?.evidence ?? null,
    platforms: authored?.platforms ?? null,
    mechanical,
    context_quality,
  };
}

/**
 * Resolve the subject URL for a capture row: authored subject_url wins, then
 * URL-bound signal families fall back to the audit's website.url. All output
 * is tracking-param normalized. Null for non-URL-bound signals.
 */
export function resolveSubjectUrl(
  code: string,
  auditData: any,
  authored?: AuthoredSignalEntry | null,
): string | null {
  const authoredUrl = normalizeSubjectUrl(authored?.subject_url);
  if (authoredUrl) return authoredUrl;
  const family = code.split('_')[0];
  if (family === 'WC') {
    return normalizeSubjectUrl(auditData?.website?.url);
  }
  // Profile-bound DS signals — the platform profile URL when singular and available.
  if (family === 'DS') {
    const platforms = auditData?.platforms;
    if (platforms && typeof platforms === 'object') {
      const urls = Object.values(platforms)
        .map((p: any) => p?.profile_url)
        .filter((u): u is string => typeof u === 'string' && u.length > 0);
      if (urls.length === 1) return normalizeSubjectUrl(urls[0]);
    }
  }
  return null;
}
