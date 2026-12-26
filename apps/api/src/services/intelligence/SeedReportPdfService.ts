/**
 * SeedReportPdfService — Seed Intelligence Report PDF renderer (spec §14.2).
 *
 * Reuses the jsPDF pattern from MarketIntelReportPdfService. Two render
 * modes from the published SeedIntelligenceReport DTO:
 *
 *   preview — the locked teaser the unclaimed recipient sees on
 *             /seed-report/:id (grade, one unlocked signal/opportunity,
 *             the locked_sections manifest, claim QR). The shareable
 *             outreach artifact.
 *   full    — the complete report, organized around the platform's focus
 *             areas and fed by the audit's signal families (OX_* outreach
 *             machinery never renders):
 *               1. Your Business Details (identity facts + state markers)
 *               2. How We Found You (sources)
 *               3. How Your Grade Was Scored — the visibility-grade inputs
 *               4. Where You Show Up        — platform presence + DS/CP
 *               5. Your Website             — WC_* signals
 *               6. Your Reputation          — RA_* signals
 *               7. Your Showcase            — VP_* signals
 *               8. What Else We Noticed     — INT_* + other market reads
 *               9. Your Business Across Sources (reconciliation)
 *              10. Your Category & Market   — classification + fit
 *              11. What We've Confirmed (verification events)
 *              12. Growth Opportunities    — audit findings
 *              13. Claiming Your Listing
 *              14. Recommended Next Steps
 *              15. About This Report        — authority disclaimer readout
 *             plus the "Questions? Talk to us" contact + policy block.
 *
 * Input: seed_id + published report version (or latest published).
 * Output: PDF buffer.
 */
import { prisma } from '../../prisma';
import { brandingLogoDataUri, loadPlatformBranding } from '../marketing/MarketingReceiptPdfService';
import { unifiedConfig } from '../../config/unifiedConfig';
import { SeedReportEvidenceService } from './SeedReportEvidenceService';
import type { SeedAuditHighlights } from './SeedReportEvidenceService';
import {
  merchantSignalDisplay,
  resolveVisibilityGrade,
  buildLockedSections,
  buildFocusTeasers,
  bucketSignalsByDomain,
} from '../../lib/seed-report-teaser';
import {
  isClaimStatusSignal,
  isClaimStatusText,
} from '../../lib/claim-status-filter';
import type { SeedIntelligenceReport, ReportFact } from '../../validators/seed-report-dto.schema';

export interface SeedReportPdfInput {
  seedId: string;
  /** Specific version to render. Defaults to latest published. */
  version?: number;
  /** 'preview' renders the locked teaser the unclaimed recipient sees;
   *  'full' (default) renders the complete 15-section report. */
  mode?: 'preview' | 'full';
}

export interface GeneratedSeedReportPdf {
  pdfBuffer: Buffer;
  filename: string;
  reportVersion: number;
  reportStatus: string;
}

const PUBLIC_REPORT_STATUSES = new Set(['provisional', 'complete', 'claimed']);

/**
 * Generate a Seed Intelligence Report PDF.
 *
 * Usage:
 *   const { pdfBuffer, filename } = await generateSeedReportPdf({ seedId });
 *   res.setHeader('Content-Type', 'application/pdf');
 *   res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
 *   res.send(pdfBuffer);
 */
export async function generateSeedReportPdf(
  input: SeedReportPdfInput,
): Promise<GeneratedSeedReportPdf> {
  const { seedId, version, mode = 'full' } = input;

  const report = await loadReportVersion(seedId, version);
  if (!report || !PUBLIC_REPORT_STATUSES.has(report.status)) {
    throw new Error('No published report found for this seed');
  }

  // Resolve claim token for the embedded claim QR only when the report's
  // eligibility gate allows a public claim CTA. The stored secondary shelf
  // filings and merchant-facing audit highlights ride the same gate — they
  // are claim teasers (shelves are claim-gated on /directory until
  // listing_origin flips).
  const ctaEligible = report.next_actions?.cta_eligible === true;
  const evidenceService = SeedReportEvidenceService.getInstance();
  const [claimToken, pendingCategories, auditHighlights, auditLane]: [
    { token: string; shortCode: string | null } | null,
    string[],
    SeedAuditHighlights | null,
    'full' | 'partial',
  ] = await Promise.all([
    ctaEligible ? resolveClaimToken(seedId) : Promise.resolve(null),
    ctaEligible
      ? resolvePendingCategories(seedId, report.market_classification?.category)
      : Promise.resolve([]),
    ctaEligible
      ? evidenceService.getSeedAuditHighlights(seedId)
      : Promise.resolve(null),
    evidenceService.resolveSeedAuditLane(seedId),
  ]);
  const isClaimed = report.claim_summary?.claim_status === 'claimed';
  // Shelf-expansion claim benefit — live-resolved like the pending-category
  // teaser (stored filings go live on claim). Appended to the DTO's frozen
  // claim_benefits so every published version promises it.
  const shelfBenefit =
    !isClaimed && pendingCategories.length > 0
      ? `Go live on ${pendingCategories.length} more director${
          pendingCategories.length === 1 ? 'y shelf' : 'y shelves'
        } — ${pendingCategories.slice(0, 3).join(', ')}${
          pendingCategories.length > 3 ? ` and ${pendingCategories.length - 3} more` : ''
        }`
      : null;
  // Same inputs as the public report page — the PDF's grade read can
  // never disagree with what the recipient saw online.
  const visibilityGrade = resolveVisibilityGrade(report, auditHighlights, auditLane);

  const branding = await loadPlatformBranding();
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  let yPos = 20;

  // Hallmark palette — every colour below flows from these tokens.
  // One accent (platform brand), ink for headings, body/muted/faint for the
  // text ramp, hair for hairlines, and the evidence-state marker colours.
  const palette = {
    accent: branding.primaryColor,
    ink: [40, 40, 40],
    body: [60, 60, 60],
    muted: [90, 90, 90],
    faint: [130, 130, 130],
    hair: [210, 210, 210],
    confirmed: [34, 130, 80],
    corrected: [200, 120, 0],
    conflict: [210, 150, 40],
  } as const;

  // ── Helpers ────────────────────────────────────────────────────────────

  const ensureSpace = (needed: number) => {
    if (yPos + needed > pageHeight - 30) {
      doc.addPage();
      yPos = 20;
    }
  };

  const sectionHeading = (num: number, title: string) => {
    ensureSpace(26);
    yPos += 9;
    doc.setFontSize(13);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.ink);
    doc.text(`${num}. ${title}`, margin, yPos);
    yPos += 3;
    // hairline under the heading — structure by rule, not box
    doc.setDrawColor(...palette.hair);
    doc.setLineWidth(0.2);
    doc.line(margin, yPos, pageWidth - margin, yPos);
    yPos += 6;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
  };

  const bodyText = (text: string, indent = 0) => {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
    const lines = doc.splitTextToSize(merchantVoice(text), pageWidth - 2 * margin - indent);
    for (const line of lines) {
      ensureSpace(6);
      doc.text(line, margin + indent, yPos);
      yPos += 5;
    }
  };

  const bullet = (text: string, indent = 0) => {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
    // Wrapped like bodyText — long values (URLs, platform slugs) used to
    // run straight off the right margin. Continuation lines align under
    // the text, not the bullet.
    const lines = doc.splitTextToSize(
      merchantVoice(text),
      pageWidth - 2 * margin - indent - 4,
    );
    let first = true;
    for (const line of lines) {
      ensureSpace(6);
      doc.text(first ? `• ${line}` : `  ${line}`, margin + indent, yPos);
      yPos += 5;
      first = false;
    }
  };

  // Evidence-state marker — a small vector glyph after the fact's value
  // (the [observed] text badge was noise). Legend renders under section 1.
  const stateMarker = (x: number, y: number, state?: string) => {
    const s = state ?? 'observed';
    if (s === 'confirmed' || s === 'owner_confirmed') {
      doc.setFillColor(...palette.confirmed);
      doc.circle(x, y, 1.1, 'F');
    } else if (s === 'owner_corrected') {
      doc.setFillColor(...palette.corrected);
      doc.rect(x - 1.1, y - 1.1, 2.2, 2.2, 'F');
    } else if (s === 'conflicting') {
      doc.setFillColor(...palette.conflict);
      doc.triangle(x, y - 1.3, x - 1.3, y + 1, x + 1.3, y + 1, 'F');
    } else if (s === 'not_found_during_discovery' || s === 'not_checked') {
      doc.setDrawColor(...palette.faint);
      doc.circle(x, y, 1.1, 'D');
      doc.line(x - 0.7, y, x + 0.7, y);
    } else {
      // observed / probable — found in public sources
      doc.setDrawColor(...palette.faint);
      doc.circle(x, y, 1.1, 'D');
    }
    doc.setTextColor(...palette.body);
  };

  // Confidence marker — same glyph grammar as the evidence states:
  // filled = stronger read. high → filled green, medium → filled amber,
  // low → hollow gray. Legend renders under section 9 when used.
  const confidenceMarker = (x: number, y: number, confidence?: string | null) => {
    if (confidence === 'high') {
      doc.setFillColor(...palette.confirmed);
      doc.circle(x, y, 1.1, 'F');
    } else if (confidence === 'medium') {
      doc.setFillColor(...palette.conflict);
      doc.circle(x, y, 1.1, 'F');
    } else {
      doc.setDrawColor(...palette.faint);
      doc.circle(x, y, 1.1, 'D');
    }
    doc.setTextColor(...palette.body);
  };

  const factLine = (label: string, fact: ReportFact | undefined, indent = 0) => {
    if (!fact || fact.value === null || fact.value === undefined) return;
    ensureSpace(6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.ink);
    doc.text(`${label}:`, margin + indent, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
    const valStr = merchantVoice(String(fact.value));
    const labelWidth = doc.getTextWidth(`${label}: `);
    const valLines = doc.splitTextToSize(valStr, pageWidth - 2 * margin - indent - labelWidth - 5);
    doc.text(valLines[0], margin + indent + labelWidth + 2, yPos);
    const markerX = margin + indent + labelWidth + 2 + doc.getTextWidth(valLines[0]) + 2.5;
    stateMarker(markerX, yPos - 1.4, fact.state);
    yPos += 5;
    for (let i = 1; i < valLines.length; i++) {
      ensureSpace(6);
      doc.text(valLines[i], margin + indent + labelWidth + 2, yPos);
      yPos += 5;
    }
  };

  const strFactLine = (label: string, value: string | null | undefined, indent = 0) => {
    if (!value) return;
    ensureSpace(6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.ink);
    doc.text(`${label}:`, margin + indent, yPos);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
    const labelWidth = doc.getTextWidth(`${label}: `);
    const valLines = doc.splitTextToSize(merchantVoice(value), pageWidth - 2 * margin - indent - labelWidth - 5);
    doc.text(valLines[0], margin + indent + labelWidth + 2, yPos);
    yPos += 5;
    for (let i = 1; i < valLines.length; i++) {
      ensureSpace(6);
      doc.text(valLines[i], margin + indent + labelWidth + 2, yPos);
      yPos += 5;
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  // HEADER
  // ════════════════════════════════════════════════════════════════════════

  let logoWidth = 0;
  const logoHeight = 15;
  if (branding.logoUrl) {
    try {
      const logo = await brandingLogoDataUri(branding.logoUrl);
      if (logo) {
        const imgProps = doc.getImageProperties(logo.dataUri);
        const aspectRatio = imgProps.width / imgProps.height;
        logoWidth = logoHeight * aspectRatio;
        doc.addImage(logo.dataUri, logo.format, margin, yPos - 5, logoWidth, logoHeight, undefined, 'SLOW');
        yPos += 12;
      }
    } catch {
      // Continue without logo
    }
  }

  doc.setFontSize(20);
  doc.setTextColor(...[palette.accent]);
  const textX = logoWidth > 0 ? margin + logoWidth + 5 : margin;
  doc.text(branding.platformName, textX, yPos);

  doc.setFontSize(14);
  doc.setTextColor(...palette.ink);
  doc.text(
    mode === 'preview' ? 'Free Report Preview' : 'Free Business Visibility Report',
    pageWidth - margin,
    20,
    { align: 'right' },
  );

  // Business name + version + date
  yPos = 38;
  doc.setFontSize(12);
  doc.setTextColor(...palette.muted);
  const businessName =
    (report.business_identity?.business_name?.value as string) ?? 'Your business';
  doc.text(businessName, margin, yPos);
  yPos += 6;
  doc.setFontSize(9);
  doc.setTextColor(...palette.faint);
  doc.text(
    `Report v${report.version} • Generated ${new Date(report.generated_at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}`,
    margin,
    yPos,
  );

  // Visibility grade — the headline read, computed from the same inputs
  // as the public report page so the PDF never disagrees with it.
  yPos += 9;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...palette.muted);
  doc.text('Your visibility grade', margin, yPos);
  yPos += 7;
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...[palette.accent]);
  doc.text(visibilityGrade.label, margin, yPos);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  yPos += 5;
  doc.setFontSize(9);
  doc.setTextColor(...palette.muted);
  const captionLines = doc.splitTextToSize(visibilityGrade.caption, pageWidth - 2 * margin);
  doc.text(captionLines, margin, yPos);
  yPos += captionLines.length * 3.5 + 1;
  const pitchLines = doc.splitTextToSize(
    `${visibilityGrade.improvement.offering} — ${visibilityGrade.improvement.pitch}`,
    pageWidth - 2 * margin,
  );
  doc.text(pitchLines, margin, yPos);
  yPos += pitchLines.length * 3.5 + 2;

  // Authority disclaimer — the grade is an internal read, never an external
  // rating/certification. Renders in both preview and full modes.
  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...palette.faint);
  doc.text(
    "VisibleShelf's own judgment — 'About This Report' at the end explains what this read does and doesn't mean.",
    margin,
    yPos,
  );
  doc.setFont('helvetica', 'normal');
  yPos += 4;

  // Divider
  yPos += 4;
  doc.setDrawColor(...palette.hair);
  doc.line(margin, yPos, pageWidth - margin, yPos);
  yPos += 6;

  // ════════════════════════════════════════════════════════════════════════
  // INTRODUCTION (spec §10.1 — narrative hook, no unsupported claims)
  // ════════════════════════════════════════════════════════════════════════

  doc.setFontSize(9);
  doc.setTextColor(...palette.muted);
  const introText =
    'Visibility is part of how customers discover, evaluate, and choose a business. ' +
    'Customers encounter businesses across search, maps, directories, social platforms, ' +
    'local sources, and category-specific marketplaces — and those sources may not all ' +
    'represent the business the same way. We researched the public signals associated ' +
    'with this business and assembled them into a free business listing. This report shows ' +
    'what we found, where it came from, what appears consistent, and what still needs ' +
    'confirmation. The goal is to make the available intelligence visible, start a ' +
    'useful conversation, and give the business the opportunity to verify and claim ' +
    'the record that represents it.';
  const introLines = doc.splitTextToSize(introText, pageWidth - 2 * margin);
  doc.text(introLines, margin, yPos);
  yPos += introLines.length * 4 + 4;

  if (mode === 'preview') {
    // ══════════════════════════════════════════════════════════════════════
    // PREVIEW — the locked teaser the unclaimed recipient sees on
    // /seed-report/:id (access:'preview'). Same data contract as the web
    // preview payload: a real taste, the locked_sections manifest, claim.
    // ══════════════════════════════════════════════════════════════════════

    const teaserHeading = (title: string) => {
      ensureSpace(18);
      yPos += 4;
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...[palette.accent]);
      doc.text(title, margin, yPos);
      yPos += 6;
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...palette.body);
    };

    // ── A taste of what we found ──────────────────────────────────────────
    teaserHeading('A taste of what we found');
    const ss = report.source_summary;
    const signals = report.intelligence_signals?.signals ?? [];
    bodyText(
      `We checked ${ss?.sources_checked_count ?? 0} public sources and found ` +
        `${signals.length} signal${signals.length !== 1 ? 's' : ''} about this business and its market.`,
    );
    // Focus-area teasers — the same 1–2 richest chapters the web preview
    // unlocks, each with one item; the rest of each domain stays locked.
    // Platform rows feed the visibility domain here too. The preview is a
    // public lane — claim-status findings ("unclaimed profile") never
    // lead; they stay locked like everything else behind the claim wall.
    const focus = buildFocusTeasers(
      signals,
      report.platform_presence?.platforms,
      2,
      (s) => !isClaimStatusSignal(s),
    );
    for (const f of focus.entries) {
      if (!f.signal) continue;
      yPos += 2;
      doc.setFontSize(8);
      doc.setTextColor(...palette.faint);
      doc.text(f.title, margin + 5, yPos);
      yPos += 4;
      doc.setFontSize(10);
      doc.setTextColor(...palette.body);
      bullet(f.signal.label);
      if (f.signal.basis) {
        bodyText(f.signal.basis, 5);
      }
      if (f.signal_count > 1) {
        doc.setFontSize(8);
        doc.setTextColor(...palette.faint);
        doc.text(
          `+${f.signal_count - 1} more in the full report`,
          margin + 5,
          yPos,
        );
        yPos += 4;
        doc.setFontSize(10);
        doc.setTextColor(...palette.body);
      }
    }
    const category = report.market_classification?.category;
    if (category) {
      bodyText(
        `Filed under: ${category}` +
          (pendingCategories.length > 0
            ? ` — also staged on ${pendingCategories.join(', ')}`
            : ''),
      );
    }
    const opportunity = auditHighlights?.growth_opportunities?.items?.find(
      (item: { title?: string | null; description?: string | null }) =>
        !isClaimStatusText(`${item?.title ?? ''} ${item?.description ?? ''}`),
    );
    if (opportunity) {
      bodyText(
        `One thing worth doing: ${opportunity.title}` +
          (opportunity.description ? ` — ${opportunity.description}` : ''),
      );
    }

    // ── What claiming unlocks ─────────────────────────────────────────────
    const lockedSections = buildLockedSections(
      report,
      pendingCategories,
      auditHighlights,
      focus,
      opportunity,
    );
    if (lockedSections.length > 0) {
      teaserHeading('What claiming unlocks');
      for (const s of lockedSections) {
        bullet(`${s.title} — ${s.blurb}`);
      }
    }

    // ── Claim ─────────────────────────────────────────────────────────────
    const benefits = (report.claim_summary?.claim_benefits ?? []).filter(
      (b: string | null | undefined) => !isClaimStatusText(b),
    );
    if (benefits.length > 0 || shelfBenefit) {
      teaserHeading('Claiming is free');
      for (const b of benefits) {
        bullet(b);
      }
      if (shelfBenefit) bullet(shelfBenefit);
    }
    if (ctaEligible && claimToken) {
      ensureSpace(55);
      yPos += 5;
      const claimUrl = claimUrlFor(claimToken);
      try {
        const qrBuffer = await generateClaimQrPng(claimToken);
        if (qrBuffer) {
          const qrSize = 40;
          const qrX = pageWidth - margin - qrSize;
          doc.addImage(qrBuffer, 'PNG', qrX, yPos, qrSize, qrSize, undefined, 'SLOW');
          doc.setFontSize(8);
          doc.setTextColor(...palette.faint);
          doc.text('Scan to claim', qrX + qrSize / 2, yPos + qrSize + 5, { align: 'center' });
        }
      } catch {
        // QR generation is best-effort — the claim URL text still works.
      }
      doc.setFontSize(10);
      doc.setTextColor(...palette.body);
      bodyText('Claim this listing — it is already yours to take:');
      doc.setFontSize(9);
      doc.setTextColor(...[palette.accent]);
      const urlLines = doc.splitTextToSize(claimUrl, pageWidth - 2 * margin - 45);
      doc.text(urlLines, margin, yPos);
      yPos += Math.max(urlLines.length * 3.5 + 6, 50);
    } else if (report.next_actions?.cta_disabled_reason) {
      bodyText('Claiming is not open for this listing right now — ask us and we will set it up.');
    }

    // ── The other door — the report circulates beyond its subject ─────────
    yPos += 4;
    doc.setFontSize(9);
    doc.setTextColor(...palette.faint);
    const hint =
      'Not your business — or prefer a fresh start? ' +
      `Sign up for your own free report: ${unifiedConfig.frontendUrl}/j/seed-report/${seedId}`;
    const hintLines = doc.splitTextToSize(hint, pageWidth - 2 * margin);
    doc.text(hintLines, margin, yPos);
    yPos += hintLines.length * 3.5 + 4;
  } else {

  // ════════════════════════════════════════════════════════════════════════
  // NARRATIVE — Tier-C-safe audit narrative + market summary (§4.7)
  // ════════════════════════════════════════════════════════════════════════

  const narrative = report.narrative;
  if (
    narrative &&
    (narrative.public_narrative ||
      narrative.market_summary ||
      narrative.metro_context ||
      (narrative.notable_areas?.length ?? 0) > 0)
  ) {
    ensureSpace(20);
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...[palette.accent]);
    doc.text('About this business', margin, yPos);
    yPos += 6;
    doc.setFont('helvetica', 'normal');
    if (narrative.public_narrative) {
      bodyText(narrative.public_narrative);
      yPos += 2;
    }
    if (narrative.market_summary) {
      bodyText(narrative.market_summary);
      yPos += 2;
    }
    if (narrative.metro_context) {
      bodyText(narrative.metro_context);
      yPos += 2;
    }
    if (narrative.notable_areas && narrative.notable_areas.length > 0) {
      bodyText(`Notable areas in this market: ${narrative.notable_areas.join(', ')}`);
      yPos += 2;
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // 1. BUSINESS IDENTITY
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(1, 'Your Business Details');
  // Icon legend — the marker after each fact says where it came from.
  {
    doc.setFontSize(8);
    doc.setTextColor(...palette.faint);
    const legend: Array<[string, string]> = [
      ['confirmed', 'confirmed by the owner'],
      ['owner_corrected', 'corrected by the owner'],
      ['observed', 'found in public sources'],
      ['conflicting', 'sources disagree'],
    ];
    let lx = margin;
    for (const [state, label] of legend) {
      stateMarker(lx + 1.1, yPos - 1.1, state);
      doc.setFontSize(8);
      doc.setTextColor(...palette.faint);
      doc.text(label, lx + 3.5, yPos);
      lx += 3.5 + doc.getTextWidth(label) + 6;
    }
    doc.setFontSize(10);
    doc.setTextColor(...palette.body);
    yPos += 6;
  }
  const bi = report.business_identity;
  if (bi) {
    factLine('Name', bi.business_name);
    factLine('Address', bi.address);
    factLine('City', bi.city);
    factLine('State', bi.state);
    factLine('Phone', bi.phone);
    factLine('Website', bi.website);
    factLine('Owner', bi.owner_name);
    factLine('Ownership', bi.ownership_type);
  } else {
    bodyText('We have not confirmed the business details yet.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 2. HOW WE FOUND YOU (Source Summary)
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(2, 'How We Found You');
  const ss = report.source_summary;
  if (ss) {
    bodyText(
      `We checked ${ss.sources_checked_count} source${ss.sources_checked_count !== 1 ? 's' : ''} and found ` +
        `${ss.identity_signals_count} detail${ss.identity_signals_count !== 1 ? 's' : ''}.`,
    );
    if (ss.source_types.length > 0) {
      yPos += 2;
      for (const src of ss.source_types) {
        bullet(`${src.label ?? humanizeKey(src.source_name ?? src.source_type ?? 'source')}: ${src.observation_count} detail${src.observation_count !== 1 ? 's' : ''} found`);
      }
    }
    if (ss.name_variants_count > 1 || ss.address_variants_count > 1) {
      yPos += 2;
      bodyText(
        `Different versions found: ${ss.name_variants_count} name${ss.name_variants_count !== 1 ? 's' : ''}, ` +
          `${ss.address_variants_count} address${ss.address_variants_count !== 1 ? 'es' : ''}.`,
      );
    }
    if (ss.unresolved_count > 0) {
      bodyText(`${ss.unresolved_count} detail${ss.unresolved_count !== 1 ? 's' : ''} still need${ss.unresolved_count !== 1 ? '' : 's'} your confirmation.`);
    }
    // Discovery attribution (§7.4) — why this business surfaced in
    // emerging-lane research. The catalog label is the business-facing
    // reason text; basis adds the causal detail. reason_key stays in the
    // DTO as provenance and never renders raw (last resort is humanized).
    if (ss.discovery_attribution && ss.discovery_attribution.length > 0) {
      yPos += 2;
      bodyText('Why this business appeared in our research:');
      for (const attr of ss.discovery_attribution) {
        const head = attr.label ?? attr.basis ?? humanizeKey(attr.reason_key);
        bullet(attr.label && attr.basis ? `${head} — ${attr.basis}` : head);
      }
    }
    // Report limitation language (spec §15.3)
    yPos += 2;
    doc.setFontSize(8);
    doc.setTextColor(...palette.faint);
    const limitation =
      'This report reflects information available in the sources checked on the generation date. ' +
      '"Not found during discovery" means the information was not located in those sources — ' +
      'it does not mean the information does not exist.';
    const limLines = doc.splitTextToSize(limitation, pageWidth - 2 * margin);
    doc.text(limLines, margin, yPos);
    yPos += limLines.length * 3.5 + 2;
    doc.setFontSize(10);
    doc.setTextColor(...palette.body);
  } else {
    bodyText('We do not have the source detail yet.');
  }

  // ── Focus areas — the platform's own chapters (visibility, website,
  // reputation, showcase), each fed by the signal families the audit
  // produces. Shared bucketing with the preview route/lib — OX_* outreach
  // signals are operator machinery and drop out inside the helper.
  const bucketed = bucketSignalsByDomain(report.intelligence_signals?.signals ?? []);
  type SignalItem = (typeof bucketed)['market'][number];

  const signalList = (items: SignalItem[]) => {
    for (const sig of items) {
      // Merchant-voice the generated copy — DTOs published before the
      // divergence signal was merchant-voiced carry the analyst basis.
      const display = merchantSignalDisplay(sig.code, sig.label, sig.basis);
      bullet(display.label);
      if (display.basis) {
        bodyText(display.basis, 5);
      }
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  // 3. HOW YOUR GRADE WAS SCORED — the headline read's justification: the
  //    weighted inputs (checklist, platforms, identity, evidence yield) with
  //    the band the blend landed in.
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(3, 'How Your Grade Was Scored');
  if (visibilityGrade.components.length) {
    bodyText(
      `Your grade blends ${visibilityGrade.components.length} inputs from this report — ` +
        'the strongest evidence counts most:',
    );
    yPos += 1;
    for (const c of visibilityGrade.components) {
      bullet(`${c.label} — ${c.detail} (${Math.round(c.weight * 100)}% of the read)`);
    }
    yPos += 1;
    bodyText(
      `Bands: Strong 75+, Established 50+, Emerging 25, Hidden below — ` +
        `your read: ${Math.round(visibilityGrade.score * 100)} — ${visibilityGrade.label}.`,
    );
  }
  if (visibilityGrade.provisional) {
    bodyText(
      'Early read — the category-signals input waits on the full audit; ' +
        'when it lands, this grade sharpens.',
    );
  }
  // Authority disclaimer — the compact line here; §15 'About This Report'
  // carries the full readout (internal judgment + our-offerings bias).
  doc.setFontSize(8);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...palette.faint);
  doc.text(
    "VisibleShelf's own judgment — see 'About This Report' for what this read does and doesn't mean.",
    margin,
    yPos,
  );
  doc.setFont('helvetica', 'normal');
  yPos += 4;

  // ════════════════════════════════════════════════════════════════════════
  // 4. WHERE YOU SHOW UP — Local Visibility (platform presence + DS/CP signals)
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(4, 'Where You Show Up');
  const pp = report.platform_presence;
  if (pp && pp.platforms.length > 0) {
    for (const p of pp.platforms) {
      const statusLabel =
        p.presence === 'observed'
          ? 'Found'
          : p.presence === 'not_found_during_discovery'
            ? 'Not found in the sources checked'
            : 'Not checked';
      bullet(`${p.platform}: ${statusLabel}${p.source_url ? ` — ${p.source_url}` : ''}`);
      if (p.business_name) {
        bodyText(`Listed as: ${p.business_name}`, 5);
      }
    }
  }
  if (bucketed.visibility.length > 0) {
    if (pp && pp.platforms.length > 0) yPos += 2;
    signalList(bucketed.visibility);
  }
  if ((!pp || pp.platforms.length === 0) && bucketed.visibility.length === 0) {
    bodyText('Little presence showed up in the sources we checked.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 5. YOUR WEBSITE — Designed Website (WC_* website-crawl signals)
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(5, 'Your Website');
  if (bucketed.website.length > 0) {
    signalList(bucketed.website);
  } else {
    bodyText('No website issues flagged.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 6. YOUR REPUTATION — RA_* reputation signals
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(6, 'Your Reputation');
  if (bucketed.reputation.length > 0) {
    signalList(bucketed.reputation);
  } else {
    bodyText('No reputation issues flagged.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 7. YOUR SHOWCASE — VP_* storefront/social showcase signals
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(7, 'Your Showcase');
  if (bucketed.showcase.length > 0) {
    signalList(bucketed.showcase);
  } else {
    bodyText('No showcase gaps flagged.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 8. WHAT ELSE WE NOTICED — cross-cutting market reads (INT_* and others)
  // ════════════════════════════════════════════════════════════════════════

  if (bucketed.market.length > 0) {
    sectionHeading(8, 'What Else We Noticed');
    signalList(bucketed.market);
  }

  // ════════════════════════════════════════════════════════════════════════
  // 9. YOUR BUSINESS ACROSS SOURCES (identity reconciliation)
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(9, 'Your Business Across Sources');
  const ir = report.identity_reconciliation;
  if (ir) {
    if (ir.canonical_candidate) {
      bodyText(`Your business on file: ${ir.canonical_candidate.business_name ?? 'N/A'}`);
    }
    if (ir.alternate_names.length > 0) {
      yPos += 2;
      bodyText('Other names we found:');
      for (const name of ir.alternate_names) {
        bullet(name);
      }
    }
    if (ir.alternate_addresses.length > 0) {
      yPos += 2;
      bodyText('Other addresses we found:');
      for (const addr of ir.alternate_addresses) {
        bullet(addr);
      }
    }
    if (ir.conflicts.length > 0) {
      yPos += 2;
      bodyText('Where sources disagree:');
      for (const c of ir.conflicts) {
        bullet(`${c.field}: ${c.values.map((v) => v.value).join(' vs. ')}`);
      }
    }
    bullet(`Our confidence this is you: ${ir.identity_confidence}`);
  } else {
    bodyText('Source comparison not available yet.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 10. YOUR CATEGORY & MARKET — classification + fit merged
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(10, 'Your Category & Market');
  const mc = report.market_classification;
  if (mc) {
    strFactLine('Category', mc.category);
    strFactLine('Subcategory', mc.subcategory);
    strFactLine('Market', mc.location_status ? humanizeKey(mc.location_status) : mc.location_status);
    strFactLine('Ownership', mc.ownership_type ? humanizeKey(mc.ownership_type) : mc.ownership_type);
    if (mc.category_profile_context) {
      bodyText(mc.category_profile_context);
    }
    if (mc.operational_signals.length > 0) {
      yPos += 2;
      bodyText('What we noticed about how it operates:');
      for (const s of mc.operational_signals) {
        bullet(s);
      }
    }
    // Analyst candidates minus the shelves already filed (those render
    // below as the claim-gated teaser — listing them twice reads redundant).
    const pendingSet = new Set(pendingCategories.map((c) => c.toLowerCase()));
    const suggestedCategories = (mc.recommended_categories ?? []).filter(
      (c) => !pendingSet.has(c.category.toLowerCase()),
    );
    if (suggestedCategories.length > 0) {
      yPos += 2;
      bodyText('Other shelves this business could appear on:');
      // Confidence legend — same marker grammar as the evidence states in
      // section 1: the dot after each shelf says how sure the analysis is.
      {
        doc.setFontSize(8);
        doc.setTextColor(...palette.faint);
        const legend: Array<[string, string]> = [
          ['high', 'high confidence'],
          ['medium', 'medium confidence'],
          ['low', 'low confidence'],
        ];
        let lx = margin + 5;
        for (const [level, label] of legend) {
          confidenceMarker(lx + 1.1, yPos - 1.1, level);
          doc.setFontSize(8);
          doc.setTextColor(...palette.faint);
          doc.text(label, lx + 3.5, yPos);
          lx += 3.5 + doc.getTextWidth(label) + 6;
        }
        doc.setFontSize(10);
        doc.setTextColor(...palette.body);
        yPos += 6;
      }
      for (const c of suggestedCategories) {
        const lineY = yPos;
        bullet(c.category);
        confidenceMarker(
          margin + doc.getTextWidth(`• ${merchantVoice(c.category)}`) + 2.5,
          lineY - 1.1,
          c.confidence,
        );
      }
    }
  } else {
    bodyText('Category and market detail not available yet.');
  }
  const cf = report.category_fit;
  if (cf && cf.basis.length > 0) {
    yPos += 2;
    bodyText('Why it fits:');
    for (const b of cf.basis) {
      bullet(b);
    }
  }

  // Stored secondary shelf filings — claim-gated on the directory while
  // the seed is unclaimed; listed here as a preview of what claiming
  // unlocks (live listing read, not part of the immutable DTO).
  if (pendingCategories.length > 0) {
    ensureSpace(14);
    yPos += 2;
    bodyText(
      isClaimed
        ? 'This listing is also filed under:'
        : 'This listing is also filed under these shelves — they go live on the directory when you claim:',
    );
    for (const c of pendingCategories) {
      bullet(c);
    }
  }

  // Audit highlights — merchant-facing growth opportunities + the category
  // signal checklist from the priority business_analysis audit (live read;
  // the first opportunities ship unlocked, the rest promise the full
  // analysis on claim).
  if (auditHighlights) {
    const sc = auditHighlights.signal_checklist;
    if (sc && sc.total > 0) {
      ensureSpace(14);
      yPos += 2;
      bodyText(`Category signals we check — this business meets ${sc.met} of ${sc.total}:`);
      for (const s of sc.signals) {
        bullet(
          `${s.signal} — ${s.met === true ? 'met' : s.met === false ? 'not met yet' : 'not verified'}`,
        );
      }
    }
  }

  // ════════════════════════════════════════════════════════════════════════
  // 11. VERIFICATION ACTIVITY
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(11, "What We've Confirmed");
  // The touches table doubles as the outreach ledger — the same rows carry
  // automation events (claim_qr_generated, report_delivered, report_viewed)
  // that are operator machinery, not contact. Only real contact outcomes
  // and owner verifications belong on a merchant-facing artifact.
  const va = report.verification_activity;
  const contactEvents = (va?.events ?? []).filter(
    (e) =>
      e.channel === 'owner_claim' ||
      (e.contact_outcome != null && CONTACT_OUTCOME_LABELS[e.contact_outcome] !== undefined),
  );
  if (contactEvents.length > 0) {
    // Owner-contact language (spec §15.4): owner responses are shown
    // separately from public-source observations.
    doc.setFontSize(8);
    doc.setTextColor(...palette.faint);
    const ownerContactNote =
      'We contacted this business to verify specific facts. Responses are shown ' +
      'separately from public-source observations so it is clear what was ' +
      'discovered and what was confirmed directly.';
    const ocLines = doc.splitTextToSize(ownerContactNote, pageWidth - 2 * margin);
    doc.text(ocLines, margin, yPos);
    yPos += ocLines.length * 3.5 + 3;
    doc.setFontSize(10);
    doc.setTextColor(...palette.body);

    for (const e of contactEvents) {
      ensureSpace(15);
      doc.setFont('helvetica', 'bold');
      const when = e.date && !isNaN(Date.parse(e.date))
        ? new Date(e.date).toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })
        : (e.date ?? '');
      doc.text(`${when} — ${humanizeKey(e.channel ?? 'contact')}`, margin, yPos);
      yPos += 5;
      doc.setFont('helvetica', 'normal');
      if (e.purpose) {
        bodyText(`Purpose: ${humanizeKey(e.purpose)}`, 5);
      }
      if (e.contact_outcome) {
        bodyText(
          `Outcome: ${CONTACT_OUTCOME_LABELS[e.contact_outcome] ?? humanizeKey(e.contact_outcome)}`,
          5,
        );
      }
      if (e.facts_confirmed.length > 0) {
        bodyText(`Confirmed: ${e.facts_confirmed.join(', ')}`, 5);
      }
      if (e.facts_corrected.length > 0) {
        bodyText(`Corrected: ${e.facts_corrected.join(', ')}`, 5);
      }
      if (e.next_action) {
        bodyText(`Next: ${e.next_action}`, 5);
      }
      yPos += 2;
    }
  } else {
    bodyText('No direct confirmations on file yet.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 12. GROWTH OPPORTUNITIES — the audit's payoff block, staged right before
  // the claim pitch: findings → proof → opportunity → claim.
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(12, 'Growth Opportunities');
  // Merchant-facing growth opportunities from the priority business_analysis
  // audit (live read; the first opportunities ship unlocked, the rest
  // promise the full analysis on claim).
  if (auditHighlights) {
    const go = auditHighlights.growth_opportunities;
    if (go.total > 0) {
      bodyText(
        `We spotted ${go.total} growth ${go.total === 1 ? 'opportunity' : 'opportunities'}` +
          (go.locked_count > 0
            ? ` — the rest unlock when you claim your listing`
            : '') +
          ':',
      );
      for (const o of go.items) {
        bullet(`${o.title}${o.description ? ` — ${o.description}` : ''}`);
      }
    } else {
      bodyText('No growth opportunities flagged from this audit.');
    }
    const capabilityOpps = auditHighlights.capability_opportunities ?? [];
    if (capabilityOpps.length > 0) {
      ensureSpace(14);
      yPos += 2;
      bodyText('Your listing can do more:');
      for (const o of capabilityOpps) {
        bullet(`${o.title} — ${o.description}`);
      }
    }
  } else {
    bodyText('Growth opportunities appear here once the full audit runs.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 13. CLAIM SUMMARY
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(13, 'Claiming Your Listing');
  const cs = report.claim_summary;
  if (cs) {
    strFactLine('Status', cs.claim_status === 'claimed' ? 'Claimed' : 'Not claimed yet');
    if (cs.claim_url) {
      bullet(`Claim link: ${cs.claim_url}`);
    }
    if (cs.claim_benefits.length > 0 || shelfBenefit) {
      yPos += 2;
      bodyText('Benefits of claiming:');
      for (const b of cs.claim_benefits) {
        bullet(b);
      }
      if (shelfBenefit) bullet(shelfBenefit);
    }
    if (cs.owner_confirmation_count > 0) {
      bullet(`${cs.owner_confirmation_count} detail${cs.owner_confirmation_count !== 1 ? 's' : ''} confirmed by the owner`);
    }
    if (cs.owner_correction_count > 0) {
      bullet(`${cs.owner_correction_count} detail${cs.owner_correction_count !== 1 ? 's' : ''} corrected by the owner`);
    }

    // Claim QR — pre-claim reports embed a QR the owner can scan to claim.
    // Post-claim reports skip it (the listing is already claimed).
    if (!isClaimed && claimToken) {
      try {
        const qrBuffer = await generateClaimQrPng(claimToken);
        if (qrBuffer) {
          ensureSpace(55);
          yPos += 5;
          const qrSize = 40;
          const qrX = pageWidth - margin - qrSize;
          doc.addImage(qrBuffer, 'PNG', qrX, yPos, qrSize, qrSize, undefined, 'SLOW');
          doc.setFontSize(8);
          doc.setTextColor(...palette.faint);
          doc.text('Scan to claim', qrX + qrSize / 2, yPos + qrSize + 5, { align: 'center' });
          yPos += qrSize + 10;
        }
      } catch {
        // QR generation is best-effort — the claim URL text still works.
      }
    }
  } else {
    bodyText('Claim details not available yet.');
  }

  // ════════════════════════════════════════════════════════════════════════
  // 14. NEXT ACTIONS
  // ════════════════════════════════════════════════════════════════════════

  sectionHeading(14, 'Recommended Next Steps');
  const na = report.next_actions;
  if (na) {
    if (na.cta_eligible && na.primary_cta) {
      bodyText('Recommended action: Claim your listing to verify and update your business information.');
      // primary_cta is a CTA label, not a URL — the real link comes from
      // the live claim token (the QR's target), never the DTO string.
      if (claimToken) {
        bullet(`Claim link: ${claimUrlFor(claimToken)}`);
      }
    } else if (na.cta_disabled_reason) {
      bodyText('Claiming is not open for this listing right now — ask us and we will set it up.');
    }
    // suggested_actions carries operator-work items (review_intelligence_signals
    // = "please review our internal data") — only the owner-actionable rows
    // belong on this artifact.
    const ownerActions = na.suggested_actions.filter(
      (a) => a.action === 'review_unresolved_fields',
    );
    if (ownerActions.length > 0) {
      yPos += 2;
      bodyText('Suggested actions:');
      for (const a of ownerActions) {
        const n = parseInt(a.description, 10);
        bullet(
          Number.isFinite(n)
            ? `${n} detail${n !== 1 ? 's' : ''} are waiting on your confirmation — claiming lets you set them right.`
            : a.description,
        );
      }
    }
    if (!na.cta_eligible && na.suggested_actions.length === 0) {
      bodyText('Nothing to do right now.');
    }
  } else {
    bodyText('Nothing to do right now.');
  }
  }

  // ════════════════════════════════════════════════════════════════════════
  // ABOUT THIS REPORT — the authority disclaimer as a real readout:
  //     internal judgment, biased toward our own offerings, no external
  //     authority. Shared tail — renders on BOTH artifacts (the preview
  //     asserts the same grade + recommendations, so it carries the same
  //     disclaimer); numbered §15 on the full report, unnumbered heading on
  //     the preview (which has no numbered sections).
  // ════════════════════════════════════════════════════════════════════════

  if (mode === 'preview') {
    ensureSpace(26);
    yPos += 9;
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...palette.ink);
    doc.text('About this report', margin, yPos);
    yPos += 3;
    doc.setDrawColor(...palette.hair);
    doc.setLineWidth(0.2);
    doc.line(margin, yPos, pageWidth - margin, yPos);
    yPos += 6;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...palette.body);
  } else {
    sectionHeading(15, 'About This Report');
  }
  bodyText(ABOUT_THIS_REPORT_INTRO);
  yPos += 1;
  for (const point of ABOUT_THIS_REPORT_POINTS) {
    bullet(point);
  }

  // ════════════════════════════════════════════════════════════════════════
  // PLATFORM CONTACT — the artifact circulates as a shareable document;
  // the recipient needs a way back to the platform, not just a logo.
  // ════════════════════════════════════════════════════════════════════════

  ensureSpace(50);
  yPos += 8;
  doc.setDrawColor(...palette.hair);
  doc.line(margin, yPos, pageWidth - margin, yPos);
  yPos += 8;
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...[palette.accent]);
  doc.text('Questions? Talk to us', margin, yPos);
  yPos += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...palette.muted);
  const contactLines = [
    branding.contactWebsite ? `Web: ${branding.contactWebsite}` : null,
    branding.contactEmail ? `Email: ${branding.contactEmail}` : null,
    branding.contactPhone ? `Phone: ${branding.contactPhone}` : null,
    branding.contactWhatsapp ? `WhatsApp: ${branding.contactWhatsapp}` : null,
    `Support: ${unifiedConfig.frontendUrl}/support`,
    branding.contactAddress ? branding.contactAddress : null,
  ].filter(Boolean) as string[];
  for (const line of contactLines) {
    // contact_address is stored multi-line — advance per rendered line so
    // nothing below collides with the wrapped rows.
    for (const part of String(line).split(/\r?\n/)) {
      ensureSpace(5);
      doc.text(part, margin, yPos);
      yPos += 4.5;
    }
  }
  // Policy pointers — the artifact circulates beyond its subject; terms
  // and privacy belong on it for convenience.
  ensureSpace(5);
  doc.setFontSize(8);
  doc.setTextColor(...palette.faint);
  doc.text(
    `Terms: ${unifiedConfig.frontendUrl}/terms   •   Privacy: ${unifiedConfig.frontendUrl}/privacy`,
    margin,
    yPos,
  );
  yPos += 4;

  // ════════════════════════════════════════════════════════════════════════
  // FOOTER (on every page)
  // ════════════════════════════════════════════════════════════════════════

  const docTitle = mode === 'preview' ? 'Free Report Preview' : 'Free Business Visibility Report';
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(...palette.faint);
    doc.text(
      `${branding.platformName} — ${docTitle} v${report.version} — ${businessName}`,
      margin,
      pageHeight - 10,
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
  }

  const slug = businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'business';
  const filename = mode === 'preview'
    ? `report-preview-v${report.version}-${slug}.pdf`
    : `business-visibility-report-v${report.version}-${slug}.pdf`;
  const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
  return { pdfBuffer, filename, reportVersion: report.version, reportStatus: report.status };
}

// ─── Internal helpers ────────────────────────────────────────────────────

/** Authority disclaimer readout — shared by §15 of the full report and the
 *  end of the preview artifact (and mirrored on the report web page). */
const ABOUT_THIS_REPORT_INTRO =
  'This report was assembled by VisibleShelf from public sources checked on the generation date. ' +
  'Three honest things to know about it:';

const ABOUT_THIS_REPORT_POINTS: string[] = [
  "It is our judgment — the visibility grade, the signal reads, and the recommendations weigh " +
    "evidence on our platform's terms. They reflect no external standard.",
  'It favors what we sell — the recommendations point at VisibleShelf offerings: our products, ' +
    'services, tiers, and capabilities. They are our pitch, not independent advice.',
  'It carries no external authority — nothing here is a rating, certification, accreditation, ' +
    'or endorsement by Google, any directory, or any other authority.',
];

/**
 * Contact-outcome vocabulary — the touches ledger records real contact
 * outcomes alongside automation markers (claim_qr_generated,
 * report_delivered, report_viewed) that are operator machinery. Events
 * whose outcome is not in this map are filtered off the merchant-facing
 * artifact (owner_claim events always render — they are real owner
 * verifications, not touches).
 */
const CONTACT_OUTCOME_LABELS: Record<string, string> = {
  connected: 'Reached',
  no_response: 'No response',
  no_answer: 'No answer',
  no_reply: 'No reply',
  voicemail: 'Left a voicemail',
  unreachable: 'Could not reach',
  wrong_business: 'Wrong business',
  interested: 'Interested',
  not_interested: 'Not interested',
  follow_up: 'Follow-up planned',
  fact_confirmed: 'Confirmed',
  fact_corrected: 'Corrected',
  identity_confirmed: 'Identity confirmed',
};

/**
 * Re-voice internal vocabulary leaking through DTO content — the §17 lint
 * covers generated narrative at build time, but chrome strings and older
 * immutable versions still carry analyst terms ("resolved seed category",
 * "intelligence signal(s) detected", "operator override"). Swept at render
 * so every published version reads cleanly without regeneration.
 */
function merchantVoice(text: string): string {
  return text
    .replace(/\bseeds?\b/gi, (m) => (m[0] === 'S' ? 'Listing' : 'listing') + (m.length > 4 ? 's' : ''))
    .replace(/\bintelligence signals?\b/gi, 'signals')
    .replace(/\bintelligence profile\b/gi, 'our research')
    .replace(/\boperator override\b/gi, 'verified by our team')
    .replace(/\boperator\b/gi, 'our team');
}

/** Last-resort display for an internal snake_case key (e.g. a bronze
    reason_key with no catalog label and no basis). */
function humanizeKey(key: string): string {
  const h = key.replace(/[_-]+/g, ' ').trim();
  return h ? h.charAt(0).toUpperCase() + h.slice(1) : key;
}

async function loadReportVersion(
  seedId: string,
  version?: number,
): Promise<SeedIntelligenceReport | null> {
  if (version !== undefined) {
    const row = await prisma.$queryRaw<any[]>`
      SELECT report_data, version, status
      FROM mkt_seed_intelligence_reports
      WHERE seed_id = ${seedId} AND version = ${version}
      LIMIT 1
    `;
    if (!row[0]) return null;
    return row[0].report_data as SeedIntelligenceReport;
  }

  // Latest published
  const row = await prisma.$queryRaw<any[]>`
    SELECT report_data, version, status
    FROM mkt_seed_intelligence_reports
    WHERE seed_id = ${seedId} AND published_at IS NOT NULL
    ORDER BY version DESC
    LIMIT 1
  `;
  if (!row[0]) return null;
  return row[0].report_data as SeedIntelligenceReport;
}

/**
 * Resolve the seed's stored secondary shelf filings — claim-gated on
 * /directory while the seed is unclaimed; rendered on the free report as a
 * preview of the shelves claiming unlocks. Read live from the listing row
 * so operator edits between report versions stay accurate (mirrors the
 * resolver in routes/seed-report-public.ts).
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

async function resolveClaimToken(seedId: string): Promise<{ token: string; shortCode: string | null } | null> {
  const rows = await prisma.$queryRaw<any[]>`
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
  if (!rows[0]?.token) return null;
  return { token: rows[0].token, shortCode: rows[0].short_code ?? null };
}

/** The URL the owner lands on — the short-code redirect when it exists so
 *  the scan/click is tracked, else the raw claim page. */
function claimUrlFor(claimToken: { token: string; shortCode: string | null }): string {
  const frontendUrl = unifiedConfig.frontendUrl;
  return claimToken.shortCode
    ? `${frontendUrl}/q/${claimToken.shortCode}`
    : `${frontendUrl}/place/claim/${claimToken.token}`;
}

/**
 * Generate a QR code PNG for the claim URL. Uses the same `qrcode` library
 * as ClaimInviteQrKitService. Returns a Buffer for doc.addImage().
 */
async function generateClaimQrPng(claimToken: { token: string; shortCode: string | null }): Promise<Buffer | null> {
  try {
    const QRCode = await import('qrcode');
    const buffer = await QRCode.toBuffer(claimUrlFor(claimToken), {
      type: 'png',
      width: 256,
      margin: 1,
      errorCorrectionLevel: 'M',
    });
    return buffer;
  } catch {
    return null;
  }
}
