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
import {
  merchantSignalDisplay,
  resolveVisibilityGrade,
  buildLockedSections,
  buildFocusTeasers,
} from '../lib/seed-report-teaser';
import {
  isClaimStatusSignal,
  isClaimStatusText,
} from '../lib/claim-status-filter';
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
      // Claim-status gate — the unclaimed preview is the public lane:
      // "profile is unclaimed / claim state unverifiable" findings would
      // advertise a hijackable profile before the merchant ever sees the
      // report, so they never lead a teaser or benefit line. They stay in
      // the full (post-claim) payload and keep counting toward locked
      // counts — the manifest stays honest about what's behind the wall.
      const firstPublicSignal = signals.find((s) => !isClaimStatusSignal(s));
      const firstSignal = firstPublicSignal
        ? merchantSignalDisplay(
            firstPublicSignal.code,
            firstPublicSignal.label,
            firstPublicSignal.basis,
          )
        : null;
      // Focus-area teasers — the report's own chapters. The 1–2 richest
      // domains each unlock one item; the rest of each domain stays
      // behind the claim wall via locked_sections. Platform rows feed the
      // visibility domain (a found-on-two-platforms seed has content even
      // without directory signals).
      const focus = buildFocusTeasers(
        signals,
        report.platform_presence?.platforms,
        2,
        (s) => !isClaimStatusSignal(s),
      );
      // Same gate on the one unlocked opportunity — a "claim your Yelp
      // listing" title is the claim-status finding in pitch form.
      const teaserOpportunity =
        auditHighlights?.growth_opportunities?.items?.find(
          (item: { title?: string | null; description?: string | null }) =>
            !isClaimStatusText(`${item?.title ?? ''} ${item?.description ?? ''}`),
        ) ?? null;
      // Shelf-expansion benefit — live-resolved like the shelf teaser;
      // appended to the DTO's frozen claim_benefits so every published
      // version promises it (mirrors the PDF's shelfBenefit line).
      const shelfBenefit =
        pendingCategories.length > 0
          ? `Go live on ${pendingCategories.length} more director${
              pendingCategories.length === 1 ? 'y shelf' : 'y shelves'
            } — ${pendingCategories.slice(0, 3).join(', ')}${
              pendingCategories.length > 3 ? ` and ${pendingCategories.length - 3} more` : ''
            }`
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
          // Focus-area teasers — the 1–2 richest report chapters, each
          // with one unlocked signal (supersedes `signal` on the page).
          focus: focus.entries,
          // The shelf the listing is filed under + the staged extras by
          // name — the claim preview the owner can act on (empty when
          // the CTA gate is closed).
          category: report.market_classification?.category ?? null,
          pending_shelves: pendingCategories,
          opportunity: teaserOpportunity,
        },
        locked_sections: buildLockedSections(
          report,
          pendingCategories,
          auditHighlights,
          focus,
          teaserOpportunity,
        ),
        claim_summary: {
          claim_status: 'unclaimed',
          claim_benefits: [
            ...report.claim_summary.claim_benefits.filter(
              (b: string | null | undefined) => !isClaimStatusText(b),
            ),
            ...(shelfBenefit ? [shelfBenefit] : []),
          ],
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
