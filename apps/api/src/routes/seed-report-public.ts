/**
 * Seed Report Public Routes
 *
 *   GET  /api/public/marketing/seed/:seedId/report         — full published report (§13.1)
 *   GET  /api/public/marketing/seed/:seedId/report/pdf     — published report PDF
 *   GET  /api/public/marketing/seed/:seedId/report/preview — free report preview
 *   POST /api/public/marketing/seed/:seedId/report/request-full-audit
 *                                                          — prospect hand-raise for the
 *                                                            full business audit (claim pitch)
 *
 * Returns the latest published report DTO for a seed, in a compact
 * preview-friendly shape. Only published (lint-passed) reports are
 * served — unpublished versions remain operator-internal.
 *
 * Claim gate: the full report read is the claim incentive (spec primary
 * conversion — the report is the claim hook). While the seed is
 * unclaimed, /report and /report/pdf answer 403 claim_required and
 * /report/preview returns access:'preview' — a teaser shape (signal
 * count, one opportunity, and a locked_sections manifest naming what
 * claiming unlocks). Once the seed is claimed, /report/preview returns
 * access:'full' with the complete section payload. Claim state is read
 * live from directory_presence_seeds (the report DTO is immutable per
 * version), same convention as claim_token/audit_lane.
 *
 * Spec: docs/LocalBiz/AUTOMATED_SEED_INTELLIGENCE_REPORT_SPEC.md §13.1
 */

import { Router, Request, Response } from 'express';
import { SeedIntelligenceReportService } from '../services/intelligence/SeedIntelligenceReportService';
import { SeedReportEvidenceService } from '../services/intelligence/SeedReportEvidenceService';
import { prisma } from '../prisma';
import { logger } from '../logger';

const router = Router();
const reportService = SeedIntelligenceReportService.getInstance();
const evidenceService = SeedReportEvidenceService.getInstance();
const PUBLIC_REPORT_STATUSES = new Set(['provisional', 'complete', 'claimed']);

function isPubliclyEligibleReport(report: { status: string }): boolean {
  return PUBLIC_REPORT_STATUSES.has(report.status);
}

function canExposeClaimCta(report: { next_actions?: { cta_eligible?: boolean } }): boolean {
  return report.next_actions?.cta_eligible === true;
}

/**
 * Merchant voice for generated signal copy on the public surfaces.
 *
 * Reports published before the divergence signal was merchant-voiced carry
 * the analyst-grade basis ("yelp: local signal weight 0.18 diverges from
 * the national estimate (Δ -0.02)") in their immutable DTO — translate it
 * here so every published report reads cleanly without regeneration. New
 * reports emit the merchant basis at build time and pass through
 * untouched. Mirrored in SeedReportPdfService for the PDF surface.
 */
const LEGACY_DIVERGENCE_BASIS =
  /^\s*([a-z_ ]+?)\s*:\s*\w+ signal weight [\d.]+ diverges from the national estimate \(Δ\s*([+-]?[\d.]+)\)/i;

const SIGNAL_PLATFORM_LABELS: Record<string, string> = {
  google: 'Google',
  yelp: 'Yelp',
  facebook: 'Facebook',
  instagram: 'Instagram',
  apple: 'Apple Maps',
  apple_maps: 'Apple Maps',
  bbb: 'BBB',
  bing: 'Bing',
  nextdoor: 'Nextdoor',
  tripadvisor: 'Tripadvisor',
  tiktok: 'TikTok',
  foursquare: 'Foursquare',
};

/** Registry labels that are analyst vocabulary — renamed for the merchant. */
const MERCHANT_SIGNAL_LABELS: Record<string, string> = {
  INT_PLATFORM_SIGNAL_DIVERGENCE: 'How this market differs',
};

function merchantSignalDisplay(
  code: string,
  label: string,
  basis: string,
): { label: string; basis: string } {
  const merchantLabel = MERCHANT_SIGNAL_LABELS[code] ?? label;
  if (code !== 'INT_PLATFORM_SIGNAL_DIVERGENCE') {
    return { label: merchantLabel, basis };
  }
  const m = LEGACY_DIVERGENCE_BASIS.exec(basis ?? '');
  if (!m) return { label: merchantLabel, basis }; // already merchant-voiced
  const key = m[1].trim().toLowerCase();
  const platform =
    SIGNAL_PLATFORM_LABELS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
  const delta = Number(m[2]);
  return {
    label: merchantLabel,
    basis:
      delta < 0
        ? `${platform} carries less weight for businesses in this market than it does nationally — shoppers here lean more on other sources`
        : `${platform} carries more weight for businesses in this market than it does nationally — it reaches further here than usual`,
  };
}

/**
 * Resolve the seed's stored secondary shelf filings for the claim preview.
 *
 * Unclaimed seeds project only their primary category on /directory — the
 * stored secondary filings are gated on `listing_origin` and go live when
 * the owner claims (see directory-secondary-gate.test.ts). The free report
 * lists them so the owner can see the shelves claiming unlocks. Read live
 * from the listing row rather than the immutable report DTO, so operator
 * edits between report versions stay accurate.
 */
async function resolvePendingCategories(seedId: string, primaryCategory?: string | null): Promise<string[]> {
  const rows = await prisma.$queryRaw<any[]>`
    SELECT dl.secondary_categories
    FROM directory_presence_seeds dps
    JOIN directory_listings_list dl ON dl.id = dps.listing_id
    WHERE dps.id = ${seedId}
    LIMIT 1
  `;
  const raw = rows[0]?.secondary_categories;
  if (!Array.isArray(raw)) return [];
  const primary = primaryCategory?.trim().toLowerCase() ?? null;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of raw) {
    const label = String(c ?? '').trim();
    const key = label.toLowerCase();
    if (!label || key === primary || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/**
 * Resolve the active claim token + short code for a seed (pre-claim CTA/QR).
 */
async function resolveClaimToken(seedId: string): Promise<{ token: string | null; shortCode: string | null }> {
  const claimRows = await prisma.$queryRaw<any[]>`
    SELECT dct.token, dct.short_code
    FROM directory_claim_tokens dct
    JOIN directory_presence_seeds dps ON dps.id = dct.seed_id
    WHERE dct.seed_id = ${seedId}
      AND dct.consumed_at IS NULL
      AND (dct.expires_at IS NULL OR dct.expires_at > now())
      -- Misaligned seeds degrade to the inquiry path on every surface
      -- (project-phase spec §4/§6) — never a token flow.
      AND dps.seed_fidelity IS DISTINCT FROM 'misaligned'
    ORDER BY dct.created_at DESC
    LIMIT 1
  `;
  return {
    token: claimRows[0]?.token ?? null,
    shortCode: claimRows[0]?.short_code ?? null,
  };
}

/**
 * Resolve the seed's live claim state.
 *
 * The report DTO's claim_summary is baked at build time — a version
 * published pre-claim keeps claim_status 'unclaimed' forever. Read
 * claimed_at/status live (same convention as SeedIntelligenceReportService)
 * so the full report unlocks the moment the claim completes.
 */
async function resolveSeedClaimed(seedId: string): Promise<boolean> {
  const rows = await prisma.$queryRaw<any[]>`
    SELECT claimed_at, status FROM directory_presence_seeds WHERE id = ${seedId} LIMIT 1
  `;
  return !!rows?.[0]?.claimed_at || rows?.[0]?.status === 'claimed';
}

/**
 * Visibility grade — a merchant-facing quality read computed live from
 * what the report already carries, on the gold-standard quality ladder
 * (strong → established → emerging → hidden). The inputs are the same
 * observable fields the gold-standard benchmark measures: checklist
 * coverage (BA-fed, when present), platform coverage, identity
 * confidence, and evidence yield.
 *
 * Computed live, never baked into the DTO — same convention as
 * audit_lane/full_audit, so report regeneration isn't required and the
 * grade tracks the latest evidence. On the 'partial' audit lane the
 * read is provisional — no category checklist exists yet — and the
 * preview says so (it feeds the request-full-audit pitch).
 */
interface VisibilityGrade {
  key: 'strong' | 'established' | 'emerging' | 'hidden';
  label: string;
  caption: string;
  /** Partial-lane read — no business_audit checklist yet. */
  provisional: boolean;
  /** The platform offering that lifts this grade — the grade doubles as
   *  the signal for which rung of the public package ladder applies. */
  improvement: {
    offering: string;
    pitch: string;
  };
}

const VISIBILITY_GRADES: Record<
  VisibilityGrade['key'],
  {
    label: string;
    caption: string;
    offering: string;
    pitch: string;
    /** Pitch variant when the audit verified the business already sells
     *  online — transaction tools are covered, so the pitch lands on
     *  what the rung still adds (surfaces, the shelf, the tools). */
    pitch_sells_online: string;
  }
> = {
  strong: {
    label: 'Strong',
    caption: 'Your online presence is close to the gold standard for your category.',
    offering: 'Get Scale',
    pitch: 'Hold the standard while you grow — every tool, all included.',
    pitch_sells_online:
      'Your store already sells online — Get Scale adds the surfaces and market tools around it.',
  },
  established: {
    label: 'Established',
    caption: 'You show up reliably — a few gaps worth closing.',
    offering: 'Get Sales',
    pitch: 'Turn reliable visibility into orders — checkout, deposits, and pickup.',
    pitch_sells_online:
      'Your checkout is covered — the storefront half isn\u2019t: put your catalog on a designed local shelf.',
  },
  emerging: {
    label: 'Emerging',
    caption: 'Customers can find you, but key signals are thin or missing.',
    offering: 'Get Seen',
    pitch: 'A designed storefront shows your work and thickens the signals customers check.',
    pitch_sells_online:
      'Your online store exists — a designed local shelf makes it findable by shoppers nearby.',
  },
  hidden: {
    label: 'Hidden',
    caption: 'Customers looking for a business like yours mostly can\u2019t find you online.',
    offering: 'Get Nearby',
    pitch: 'The way out of hidden — get your products on Google Search, Shopping, and Maps.',
    pitch_sells_online:
      'You already sell online — the gap is being found. Get your products on Google Search, Shopping, and Maps.',
  },
};

function resolveVisibilityGrade(
  report: any,
  auditHighlights: any,
  auditLane: 'full' | 'partial',
): VisibilityGrade {
  const parts: Array<[number, number]> = []; // [ratio, weight]

  // Category checklist coverage — the gold-standard-shaped signal set
  // (BA-fed; absent on the partial lane).
  const checklist = auditHighlights?.signal_checklist;
  if (checklist?.total > 0) {
    parts.push([checklist.met / checklist.total, 0.5]);
  }

  // Platform coverage — where the business was observed vs checked.
  const platforms = report.platform_presence?.platforms ?? [];
  if (platforms.length > 0) {
    const observed = platforms.filter((p: any) => p.presence === 'observed').length;
    parts.push([observed / platforms.length, 0.3]);
  }

  // Identity confidence — how sure we are the footprint is theirs.
  const confidence = report.identity_reconciliation?.identity_confidence;
  parts.push([confidence === 'high' ? 1 : confidence === 'medium' ? 0.55 : 0.2, 0.2]);

  // Evidence yield — sources that actually showed something.
  const checked = report.source_summary?.sources_checked_count ?? 0;
  if (checked > 0) {
    parts.push([
      (report.source_summary.sources_with_evidence_count ?? 0) / checked,
      0.2,
    ]);
  }

  const weight = parts.reduce((s, p) => s + p[1], 0);
  const score = parts.reduce((s, p) => s + p[0] * p[1], 0) / (weight || 1);

  const key: VisibilityGrade['key'] =
    score >= 0.75 ? 'strong' : score >= 0.5 ? 'established' : score >= 0.25 ? 'emerging' : 'hidden';
  const g = VISIBILITY_GRADES[key];
  const provisional = auditLane === 'partial';
  const sellsOnline = auditHighlights?.commerce?.sells_online === true;
  return {
    key,
    label: g.label,
    caption: provisional
      ? `${g.caption} Early read — the full audit sharpens this.`
      : g.caption,
    provisional,
    improvement: {
      offering: g.offering,
      pitch: sellsOnline ? g.pitch_sells_online : g.pitch,
    },
  };
}

interface LockedSection {
  key: string;
  title: string;
  blurb: string;
}

/**
 * The "what claiming unlocks" manifest for the locked preview — one entry
 * per section the full report carries, built from actual data presence so
 * the list is honest (a section with no content is never promised).
 */
function buildLockedSections(
  report: any,
  pendingCategories: string[],
  auditHighlights: any,
): LockedSection[] {
  const sections: LockedSection[] = [];
  const narrative = report.narrative;
  if (narrative?.public_narrative || narrative?.market_summary || narrative?.metro_context) {
    sections.push({
      key: 'about',
      title: 'About this business',
      blurb: 'A written summary of your business and the market around it',
    });
  }
  sections.push({
    key: 'identity',
    title: 'Your details on file',
    blurb: "The address, phone and website we found — check they're right",
  });
  const checked = report.source_summary?.sources_checked_count ?? 0;
  if (checked > 0) {
    sections.push({
      key: 'sources',
      title: 'How we found this business',
      blurb: `The ${checked} public sources we checked and what each one showed`,
    });
  }
  const shelves = pendingCategories.length;
  sections.push({
    key: 'category',
    title: 'Category & market',
    // The staged shelves are named in the unlocked teaser — the locked
    // section promises the classification detail, not the shelf labels.
    blurb:
      shelves > 0
        ? `The market detail behind the ${shelves + 1} shelves your listing is filed under`
        : 'Your market classification and where your listing is filed',
  });
  const platforms = report.platform_presence?.platforms?.length ?? 0;
  if (platforms > 0) {
    sections.push({
      key: 'platforms',
      title: 'Platform presence',
      blurb: `Where your business appears across ${platforms} platforms — and what's already claimed`,
    });
  }
  const signals = report.intelligence_signals?.signals?.length ?? 0;
  // The first signal ships unlocked in the teaser — the locked section
  // only exists when there are more behind it.
  if (signals > 1) {
    sections.push({
      key: 'signals',
      title: 'What else we noticed',
      blurb: `${signals - 1} more ${signals - 1 === 1 ? 'signal' : 'signals'} we found about how your market works`,
    });
  }
  const opps = auditHighlights?.growth_opportunities;
  // The first opportunity ships unlocked as the teaser — the rest are the
  // locked remainder of the full analysis.
  if (opps && opps.total > 1) {
    sections.push({
      key: 'opportunities',
      title: 'More opportunities',
      blurb: `${opps.total - 1} more growth ${opps.total - 1 === 1 ? 'opportunity' : 'opportunities'} from the full analysis`,
    });
  }
  const checklist = auditHighlights?.signal_checklist;
  if (checklist?.total) {
    sections.push({
      key: 'checklist',
      title: 'How you stack up',
      blurb: `How you measure against the ${checklist.total} signals we look for in this category`,
    });
  }
  return sections;
}

/**
 * GET /api/public/marketing/seed/:seedId/report
 *
 * Returns the latest published report DTO in full (§13.1). The report was
 * linted before publication, so the DTO itself is public-safe; we attach
 * the active claim token so the caller can render the claim CTA/QR.
 * 404 if no published report exists.
 *
 * The full read is the claim incentive — unclaimed seeds get
 * 403 claim_required; the free teaser lives on /report/preview.
 */
router.get('/marketing/seed/:seedId/report', async (req: Request, res: Response) => {
  const { seedId } = req.params;

  try {
    const report = await reportService.getLatestPublishedReport(seedId);
    if (!report || !isPubliclyEligibleReport(report)) {
      return res.status(404).json({ error: 'no_published_report' });
    }

    if (!(await resolveSeedClaimed(seedId))) {
      return res.status(403).json({ error: 'claim_required' });
    }

    const ctaEligible = canExposeClaimCta(report);
    const [claim, pendingCategories, auditHighlights] = ctaEligible
      ? await Promise.all([
          resolveClaimToken(seedId),
          resolvePendingCategories(seedId, report.market_classification?.category),
          evidenceService.getSeedAuditHighlights(seedId),
        ])
      : [{ token: null, shortCode: null }, [], null];

    res.json({
      success: true,
      data: {
        ...report,
        // The DTO's claim_summary is baked at build time — normalize to
        // the live claim state so stale pre-claim versions read correctly.
        claim_summary: { ...report.claim_summary, claim_status: 'claimed' },
        // Merchant-voice the generated signal copy — DTOs published before
        // the divergence signal was merchant-voiced carry the analyst basis.
        intelligence_signals: {
          ...report.intelligence_signals,
          signals: (report.intelligence_signals?.signals ?? []).map((s: any) => ({
            ...s,
            ...merchantSignalDisplay(s.code, s.label, s.basis),
          })),
        },
        claim_token: claim.token,
        claim_short_code: claim.shortCode,
        listing_preview: { secondary_categories: pendingCategories },
        audit_highlights: auditHighlights,
      },
    });
  } catch (error: any) {
    logger.error('[GET /api/public/marketing/seed/:seedId/report] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/marketing/seed/:seedId/report/pdf
 *
 * Renders the latest published report as a PDF download — claim-gated like
 * the full read (403 claim_required while unclaimed). Operator kits build
 * the PDF through SeedReportPdfService directly, not this route.
 */
router.get('/marketing/seed/:seedId/report/pdf', async (req: Request, res: Response) => {
  const { seedId } = req.params;

  try {
    if (!(await resolveSeedClaimed(seedId))) {
      return res.status(403).json({ error: 'claim_required' });
    }

    const { generateSeedReportPdf } = await import(
      '../services/intelligence/SeedReportPdfService.js'
    );
    const { pdfBuffer, filename } = await generateSeedReportPdf({ seedId });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.send(pdfBuffer);
  } catch (error: any) {
    if (error?.message?.includes('No published report')) {
      return res.status(404).json({ error: 'no_published_report' });
    }
    logger.error('[GET /api/public/marketing/seed/:seedId/report/pdf] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/marketing/seed/:seedId/report/preview
 *
 * Returns the latest published report for a seed. 404 if no published
 * report exists.
 *
 * access:'preview' (unclaimed) — the free teaser: business name/locale,
 * the signal count, one unlocked opportunity, and a locked_sections
 * manifest naming what claiming unlocks. access:'full' (claimed) — the
 * complete section payload.
 */
router.get('/marketing/seed/:seedId/report/preview', async (req: Request, res: Response) => {
  const { seedId } = req.params;

  try {
    const report = await reportService.getLatestPublishedReport(seedId);
    if (!report || !isPubliclyEligibleReport(report)) {
      return res.status(404).json({ error: 'no_published_report' });
    }

    // Resolve the active claim token, stored secondary shelf filings, and
    // merchant-facing audit highlights only when the report's eligibility
    // gate allows a public claim CTA — all three are claim teasers.
    const ctaEligible = canExposeClaimCta(report);
    const [claimed, auditLane, fullAuditRequest, [claim, pendingCategories, auditHighlights]] = await Promise.all([
      resolveSeedClaimed(seedId),
      evidenceService.resolveSeedAuditLane(seedId),
      evidenceService.getLatestFullAuditRequest(seedId),
      ctaEligible
        ? Promise.all([
            resolveClaimToken(seedId),
            resolvePendingCategories(seedId, report.market_classification?.category),
            evidenceService.getSeedAuditHighlights(seedId),
          ] as const)
        : Promise.resolve([{ token: null, shortCode: null }, [] as string[], null] as const),
    ]);

    // The visibility grade is the page's headline read — computed from
    // the same inputs on both shapes so the locked teaser and the full
    // report never disagree.
    const visibilityGrade = resolveVisibilityGrade(report, auditHighlights, auditLane);

    if (!claimed) {
      // Locked preview — enough to confirm the business is theirs and
      // want the rest: identity basics, a real taste (sources checked,
      // the shelf the listing is filed under + the staged extras by
      // name, one merchant-voiced signal, one unlocked opportunity),
      // and the manifest of what claiming unlocks.
      const signals = report.intelligence_signals?.signals ?? [];
      const firstSignal = signals[0]
        ? merchantSignalDisplay(signals[0].code, signals[0].label, signals[0].basis)
        : null;
      const preview = {
        access: 'preview' as const,
        report_id: report.report_id,
        seed_id: report.seed_id,
        version: report.version,
        status: report.status,
        generated_at: report.generated_at,
        claim_token: claim.token,
        claim_short_code: claim.shortCode,
        audit_lane: auditLane,
        // 'partial' lane = scan-only seed (no real business_analysis audit
        // yet) — the page offers "Request the full audit"; requested_at
        // shows the request state after the click.
        full_audit: {
          lane: auditLane,
          requested_at: fullAuditRequest?.requested_at ?? null,
        },
        visibility_grade: visibilityGrade,
        business_identity: {
          business_name: report.business_identity.business_name,
          city: report.business_identity.city,
          state: report.business_identity.state,
        },
        teaser: {
          sources_checked: report.source_summary?.sources_checked_count ?? 0,
          signal_count: signals.length,
          // One unlocked signal — concrete "what we noticed", merchant-voiced.
          signal: firstSignal,
          // The shelf the listing is filed under + the staged extras by
          // name — the claim preview the owner can act on (empty when
          // the CTA gate is closed).
          category: report.market_classification?.category ?? null,
          pending_shelves: pendingCategories,
          opportunity: auditHighlights?.growth_opportunities?.items?.[0] ?? null,
        },
        locked_sections: buildLockedSections(report, pendingCategories, auditHighlights),
        claim_summary: {
          claim_status: 'unclaimed',
          claim_benefits: report.claim_summary.claim_benefits,
        },
        next_actions: {
          primary_cta: report.next_actions.primary_cta,
          cta_eligible: report.next_actions.cta_eligible,
          cta_disabled_reason: report.next_actions.cta_disabled_reason,
        },
      };
      return res.json({ success: true, data: preview });
    }

    // Full shape — subset of the full DTO for public consumption.
    // Strips internal fields (source observation IDs, lint findings,
    // unresolved details) that are operator-only.
    const preview = {
      access: 'full' as const,
      report_id: report.report_id,
      seed_id: report.seed_id,
      version: report.version,
      status: report.status,
      generated_at: report.generated_at,
      claim_token: claim.token,
      claim_short_code: claim.shortCode,
      audit_lane: auditLane,
      full_audit: {
        lane: auditLane,
        requested_at: fullAuditRequest?.requested_at ?? null,
      },
      visibility_grade: visibilityGrade,
      business_identity: {
        business_name: report.business_identity.business_name,
        address: report.business_identity.address,
        phone: report.business_identity.phone,
        city: report.business_identity.city,
        state: report.business_identity.state,
        website: report.business_identity.website,
      },
      // Tier-C-safe narrative assembled from audit + enrichment fragments
      // (vetting happens at build time; absent on reports generated before
      // the narrative section existed).
      narrative: report.narrative ?? null,
      source_summary: {
        sources_checked_count: report.source_summary.sources_checked_count,
        sources_with_evidence_count: report.source_summary.sources_with_evidence_count,
        source_types: report.source_summary.source_types,
        name_variants_count: report.source_summary.name_variants_count,
        address_variants_count: report.source_summary.address_variants_count,
        discovery_attribution: report.source_summary.discovery_attribution ?? [],
      },
      identity_reconciliation: {
        canonical_candidate: report.identity_reconciliation.canonical_candidate,
        identity_confidence: report.identity_reconciliation.identity_confidence,
      },
      market_classification: {
        category: report.market_classification.category,
        subcategory: report.market_classification.subcategory,
        category_fit: report.market_classification.category_fit,
        location_status: report.market_classification.location_status,
        category_profile_context: report.market_classification.category_profile_context ?? null,
        operational_signals: report.market_classification.operational_signals ?? [],
        recommended_categories: report.market_classification.recommended_categories ?? [],
      },
      // Live listing facts surfaced as a claim preview — the seed's stored
      // secondary shelf filings are claim-gated on /directory, so the free
      // report lists them here to show the owner what claiming unlocks.
      listing_preview: {
        secondary_categories: pendingCategories,
      },
      // Merchant-facing audit highlights (growth opportunities + signal
      // checklist) — live from the priority BA audit, not the DTO, so
      // already-published reports pick them up without regeneration.
      audit_highlights: auditHighlights,
      platform_presence: {
        platforms: (report.platform_presence?.platforms ?? []).map((p) => ({
          platform: p.platform,
          presence: p.presence,
          claimed_status: p.claimed_status,
          source_url: p.source_url,
        })),
      },
      intelligence_signals: {
        signals: report.intelligence_signals.signals.map((s) => ({
          code: s.code,
          // Merchant-voice the generated copy — DTOs published before the
          // divergence signal was merchant-voiced carry the analyst basis.
          ...merchantSignalDisplay(s.code, s.label, s.basis),
        })),
      },
      claim_summary: {
        // The DTO bakes claim_status at build time — this branch only runs
        // claimed, so normalize to the live state.
        claim_status: 'claimed',
        claim_benefits: report.claim_summary.claim_benefits,
      },
      next_actions: {
        primary_cta: report.next_actions.primary_cta,
        cta_eligible: report.next_actions.cta_eligible,
        cta_disabled_reason: report.next_actions.cta_disabled_reason,
      },
    };

    res.json({ success: true, data: preview });
  } catch (error: any) {
    logger.error('[GET /api/public/marketing/seed/:seedId/report/preview] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/public/marketing/seed/:seedId/report/request-full-audit
 *
 * The prospect's "request the full audit" hand-raise on the free report
 * page. Seeds on the 'partial' audit lane (scan-only — no real
 * business_analysis audit in the link family) get a thinner report; this
 * click records buying intent on the seed's claim_activity ledger and
 * raises a platform-scope CRM alert, so it becomes part of the claim
 * pitch (announce draft, call script, seed detail).
 *
 * Idempotent: a repeat click inside the request window returns
 * already_requested instead of duplicating the event + alert.
 */
router.post('/marketing/seed/:seedId/report/request-full-audit', async (req: Request, res: Response) => {
  const { seedId } = req.params;

  try {
    const report = await reportService.getLatestPublishedReport(seedId);
    if (!report || !isPubliclyEligibleReport(report)) {
      return res.status(404).json({ error: 'no_published_report' });
    }

    const auditLane = await evidenceService.resolveSeedAuditLane(seedId);
    const reqCtx = (req as any).ctx ?? {
      region: 'us-east-1',
      userId: (req as any).user?.id,
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    };
    const result = await evidenceService.recordFullAuditRequest(
      seedId,
      { report_id: report.report_id, version: report.version },
      auditLane,
      reqCtx,
    );

    res.json({
      success: true,
      data: {
        requested: true,
        already_requested: result.already_requested,
        requested_at: result.requested_at,
      },
    });
  } catch (error: any) {
    logger.error('[POST /api/public/marketing/seed/:seedId/report/request-full-audit] Error:', undefined, {
      error: { name: error?.name || 'Error', message: error?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
