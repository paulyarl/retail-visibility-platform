/**
 * PostalPacketPdfService — renders the letter-size merchant packet PDF from
 * a PostalPacketPayload: a cover letter (same copy + QR as the postcard)
 * followed by a Search-Console demand report and an engagement-brief
 * findings/opportunities report when those sections resolve.
 */
import QRCode from 'qrcode';
import { brandingLogoDataUri, loadPlatformBranding } from './MarketingReceiptPdfService';
import type { PostalPacketPayload } from './PostalPacketService';

export interface GeneratedPacket {
  pdfBuffer: Buffer;
  filename: string;
}

type Branding = Awaited<ReturnType<typeof loadPlatformBranding>>;

const PAGE_W = 8.5;
const PAGE_H = 11;
const MARGIN = 0.9;
const CONTENT_W = PAGE_W - 2 * MARGIN;
const FOOTER_Y = PAGE_H - 0.55;

interface Cursor {
  y: number;
  page: number;
}

/** Add a page (with a light continuation header) when a block won't fit. */
function ensureSpace(
  doc: any,
  cursor: Cursor,
  needed: number,
  payload: PostalPacketPayload,
  branding: Branding,
): void {
  if (cursor.y + needed <= FOOTER_Y) return;
  doc.addPage();
  cursor.page += 1;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(150, 150, 150);
  doc.text(
    `${branding.platformName} · ${payload.businessName}`,
    MARGIN,
    0.55,
  );
  doc.setDrawColor(220, 220, 220);
  doc.line(MARGIN, 0.68, PAGE_W - MARGIN, 0.68);
  cursor.y = 0.9;
}

function wrappedText(
  doc: any,
  cursor: Cursor,
  text: string,
  opts: { size?: number; style?: string; color?: [number, number, number]; lineH?: number; indent?: number } = {},
  payload: PostalPacketPayload,
  branding: Branding,
): void {
  const size = opts.size ?? 11;
  const lineH = opts.lineH ?? size * 0.0165;
  const indent = opts.indent ?? 0;
  doc.setFont('helvetica', opts.style ?? 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...(opts.color ?? [40, 40, 40]));
  const lines: string[] = doc.splitTextToSize(text, CONTENT_W - indent);
  for (const line of lines) {
    ensureSpace(doc, cursor, lineH, payload, branding);
    doc.text(line, MARGIN + indent, cursor.y);
    cursor.y += lineH;
  }
}

function sectionTitle(doc: any, cursor: Cursor, text: string, branding: Branding): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(branding.primaryColor);
  doc.text(text, MARGIN, cursor.y);
  cursor.y += 0.32;
}

function subsectionTitle(doc: any, cursor: Cursor, text: string): void {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text(text, MARGIN, cursor.y);
  cursor.y += 0.24;
}

/**
 * Generate the packet PDF. Always ≥1 page (the letter); the demand report
 * and findings report each start a fresh page when present.
 */
export async function generatePacketPdf(payload: PostalPacketPayload): Promise<GeneratedPacket> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'in', format: 'letter' });
  const branding = await loadPlatformBranding();
  const qrDataUrl =
    payload.qrImageDataUrl ??
    (await QRCode.toDataURL(payload.qrUrl, { width: 400, margin: 1, errorCorrectionLevel: 'M' }));

  const cursor: Cursor = { y: 0, page: 1 };

  // ── Page 1 header: platform brand ─────────────────────────────────────
  let logoWidth = 0;
  const logoHeight = 0.34;
  if (branding.logoUrl) {
    try {
      const logo = await brandingLogoDataUri(branding.logoUrl);
      if (logo) {
        const imgProps = doc.getImageProperties(logo.dataUri);
        const aspectRatio = imgProps.width / imgProps.height;
        logoWidth = logoHeight * aspectRatio;
        doc.addImage(logo.dataUri, logo.format, MARGIN, 0.6, logoWidth, logoHeight, undefined, 'SLOW');
      }
    } catch {
      // Continue without logo
    }
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(branding.primaryColor);
  doc.text(branding.platformName, MARGIN + (logoWidth > 0 ? logoWidth + 0.07 : 0), 0.82);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(120, 120, 120);
  doc.text(
    new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }),
    PAGE_W - MARGIN,
    0.82,
    { align: 'right' },
  );

  doc.setDrawColor(220, 220, 220);
  doc.line(MARGIN, 1.12, PAGE_W - MARGIN, 1.12);

  // ── Recipient block ───────────────────────────────────────────────────
  cursor.y = 1.45;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(40, 40, 40);
  for (const line of payload.addressLines) {
    doc.text(line, MARGIN, cursor.y);
    cursor.y += 0.18;
  }
  cursor.y += 0.25;

  // ── Headline + letter body ────────────────────────────────────────────
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(0, 0, 0);
  const headlineLines: string[] = doc.splitTextToSize(payload.headline, CONTENT_W);
  for (const line of headlineLines) {
    doc.text(line, MARGIN, cursor.y);
    cursor.y += 0.26;
  }
  cursor.y += 0.12;

  wrappedText(doc, cursor, payload.body, { size: 11, lineH: 0.185 }, payload, branding);
  cursor.y += 0.15;

  if (payload.demand) {
    wrappedText(
      doc,
      cursor,
      `In the last 28 days, ${payload.businessName}'s free ${branding.platformName} listing appeared at least ${payload.demand.impressions28d} times in Google search results — ${payload.demand.clicks28d} visits came from them. The details are on page 2.`,
      { size: 11, lineH: 0.185 },
      payload,
      branding,
    );
    cursor.y += 0.2;
  } else if (payload.seedTraffic) {
    wrappedText(
      doc,
      cursor,
      `In the last 30 days, shoppers have already visited ${payload.businessName}'s free ${branding.platformName} listing ${payload.seedTraffic.views30d} times — before this letter was mailed. The details are on page 2.`,
      { size: 11, lineH: 0.185 },
      payload,
      branding,
    );
    cursor.y += 0.2;
  }

  // ── QR + CTA ──────────────────────────────────────────────────────────
  ensureSpace(doc, cursor, 1.9, payload, branding);
  const qrSize = 1.25;
  const qrX = (PAGE_W - qrSize) / 2;
  doc.addImage(qrDataUrl, 'PNG', qrX, cursor.y, qrSize, qrSize, undefined, 'SLOW');
  cursor.y += qrSize + 0.12;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(branding.primaryColor);
  doc.text(payload.ctaLabel, PAGE_W / 2, cursor.y, { align: 'center' });
  cursor.y += 0.2;
  // Typed fallback — a merchant without a scanner still has a path.
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 110);
  doc.text(`or visit ${payload.qrUrl}`, PAGE_W / 2, cursor.y, { align: 'center' });
  cursor.y += 0.3;

  // ── Sign-off + contact channels ───────────────────────────────────────
  ensureSpace(doc, cursor, 2.0, payload, branding);
  wrappedText(doc, cursor, `— The ${branding.platformName} team`, { size: 11 }, payload, branding);
  cursor.y += 0.18;

  // The QR is only one door — list every way the merchant can reach back.
  const digits = (s?: string | null) => (s ?? '').replace(/\D/g, '');
  const sameNumber =
    !!branding.contactWhatsapp &&
    digits(branding.contactWhatsapp) === digits(branding.contactPhone);
  const channels: Array<[string, string]> = [];
  if (branding.contactEmail) channels.push(['Email', branding.contactEmail]);
  if (branding.contactPhone) {
    channels.push([
      sameNumber ? 'Phone / WhatsApp' : 'Phone',
      branding.contactPhone,
    ]);
  }
  if (branding.contactWhatsapp && !sameNumber) {
    channels.push(['WhatsApp', branding.contactWhatsapp]);
  }
  if (branding.contactAddress) channels.push(['Mail', branding.contactAddress]);
  if (branding.contactWebsite) channels.push(['Web', branding.contactWebsite]);

  if (channels.length) {
    ensureSpace(doc, cursor, 0.35 + channels.length * 0.19 + 0.15, payload, branding);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 0, 0);
    doc.text('Prefer not to scan? Reach us:', MARGIN, cursor.y);
    cursor.y += 0.24;
    for (const [label, value] of channels) {
      ensureSpace(doc, cursor, 0.19, payload, branding);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(80, 80, 80);
      doc.text(label, MARGIN + 0.1, cursor.y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(40, 40, 40);
      doc.text(value, MARGIN + 1.4, cursor.y);
      cursor.y += 0.19;
    }
  }

  // ── About the platform — a cold merchant has never heard of us. Print
  //    variant of the /why-visibleshelf tl;dr, kept to a bottom band. ────
  ensureSpace(doc, cursor, 1.0, payload, branding);
  cursor.y += 0.14;
  doc.setDrawColor(220, 220, 220);
  doc.line(MARGIN, cursor.y, PAGE_W - MARGIN, cursor.y);
  cursor.y += 0.22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(110, 110, 110);
  doc.text(`ABOUT ${branding.platformName.toUpperCase()}`, MARGIN, cursor.y);
  cursor.y += 0.18;
  wrappedText(
    doc,
    cursor,
    `Shoppers nearby search for products, not store names. ${branding.platformName} puts your real inventory where they look — starting with a free listing, no card required. From there it grows with you: a designed website, Google Search, Shopping, and Maps, your own storefront, review replies, deposits, and pickup orders at your counter — for one store or every location you run.`,
    { size: 9, color: [90, 90, 90], lineH: 0.155 },
    payload,
    branding,
  );
  if (branding.contactWebsite) {
    cursor.y += 0.04;
    wrappedText(
      doc,
      cursor,
      `More: ${branding.contactWebsite.replace(/\/+$/, '')}/why-visibleshelf`,
      { size: 8.5, style: 'italic', color: [130, 130, 130] },
      payload,
      branding,
    );
  }

  // ── Page 2: demand report ─────────────────────────────────────────────
  // Renders when either proof exists: measured shopper views on the listing
  // (seedTraffic) or the GSC query rollup (demand).
  if (payload.demand || payload.seedTraffic) {
    doc.addPage();
    cursor.page += 1;
    cursor.y = 0.9;
  }

  if (payload.seedTraffic) {
    sectionTitle(doc, cursor, 'Shoppers are already visiting your listing', branding);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(120, 120, 120);
    doc.text(`Measured on your ${branding.platformName} listing · last 30 days`, MARGIN, cursor.y);
    cursor.y += 0.32;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(
      `${payload.seedTraffic.views30d} views · ${payload.seedTraffic.sessions30d} shopper sessions`,
      MARGIN,
      cursor.y,
    );
    cursor.y += 0.3;
    wrappedText(
      doc,
      cursor,
      'These are real visits we counted on the listing itself — people who found your page before we ever contacted you. Claiming it is free, and it lets you control what those shoppers see.',
      { size: 9.5, color: [90, 90, 90], lineH: 0.17 },
      payload,
      branding,
    );
    cursor.y += 0.3;
  }

  if (payload.demand) {
    sectionTitle(doc, cursor, 'People are already searching for you on Google', branding);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(120, 120, 120);
    doc.text('From Google search results · last 28 days', MARGIN, cursor.y);
    cursor.y += 0.32;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(0, 0, 0);
    doc.text(
      `${payload.demand.impressions28d} times shown · ${payload.demand.clicks28d} clicks · ${payload.demand.queryCount} different searches`,
      MARGIN,
      cursor.y,
    );
    cursor.y += 0.38;

    // Table header
    const colShown = PAGE_W - MARGIN - 2.1;
    const colVisits = PAGE_W - MARGIN - 1.15;
    const colPos = PAGE_W - MARGIN;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(90, 90, 90);
    doc.text('SEARCH TERM', MARGIN, cursor.y);
    doc.text('TIMES SHOWN', colShown, cursor.y, { align: 'right' });
    doc.text('CLICKS', colVisits, cursor.y, { align: 'right' });
    doc.text('AVG. RANK', colPos, cursor.y, { align: 'right' });
    cursor.y += 0.08;
    doc.setDrawColor(180, 180, 180);
    doc.line(MARGIN, cursor.y, PAGE_W - MARGIN, cursor.y);
    cursor.y += 0.16;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(40, 40, 40);
    for (const q of payload.demand.topQueries) {
      ensureSpace(doc, cursor, 0.2, payload, branding);
      const label = q.query.length > 52 ? `${q.query.slice(0, 51)}…` : q.query;
      doc.text(label, MARGIN, cursor.y);
      doc.text(String(q.impressions28d), colShown, cursor.y, { align: 'right' });
      doc.text(String(q.clicks28d), colVisits, cursor.y, { align: 'right' });
      doc.text(q.position28d != null ? q.position28d.toFixed(1) : '—', colPos, cursor.y, {
        align: 'right',
      });
      cursor.y += 0.2;
    }
    cursor.y += 0.2;

    if (payload.demand.topPage) {
      wrappedText(doc, cursor, `The page people found: ${payload.demand.topPage}`, { size: 9.5, color: [90, 90, 90] }, payload, branding);
      cursor.y += 0.1;
    }
    wrappedText(
      doc,
      cursor,
      'Google withholds some searches for privacy, so real interest in your business is higher than the itemized rows above.',
      { size: 8.5, style: 'italic', color: [130, 130, 130] },
      payload,
      branding,
    );
  }

  // ── Page 3: findings + opportunities ──────────────────────────────────
  if (payload.brief && (payload.brief.pains.length > 0 || payload.brief.capabilityFits.length > 0)) {
    doc.addPage();
    cursor.page += 1;
    cursor.y = 0.9;

    sectionTitle(doc, cursor, 'What we found — and what your page can do next', branding);

    if (payload.brief.pains.length > 0) {
      subsectionTitle(doc, cursor, 'Gaps we found');
      for (const pain of payload.brief.pains) {
        ensureSpace(doc, cursor, 0.4, payload, branding);
        wrappedText(doc, cursor, `• ${pain.consequence}`, { size: 10.5, lineH: 0.175, indent: 0.08 }, payload, branding);
        if (pain.fix) {
          wrappedText(doc, cursor, `→ ${pain.fix}`, { size: 9.5, style: 'italic', color: [110, 110, 110], lineH: 0.165, indent: 0.3 }, payload, branding);
        }
        cursor.y += 0.08;
      }
      cursor.y += 0.15;
    }

    if (payload.brief.capabilityFits.length > 0) {
      ensureSpace(doc, cursor, 0.6, payload, branding);
      subsectionTitle(doc, cursor, 'What your free listing can do next');
      for (const fit of payload.brief.capabilityFits) {
        ensureSpace(doc, cursor, 0.4, payload, branding);
        wrappedText(doc, cursor, `• ${fit.capability}`, { size: 10.5, style: 'bold', lineH: 0.175, indent: 0.08, color: [0, 0, 0] }, payload, branding);
        if (fit.whyItFits) {
          wrappedText(doc, cursor, fit.whyItFits, { size: 9.5, color: [90, 90, 90], lineH: 0.165, indent: 0.3 }, payload, branding);
        }
        cursor.y += 0.08;
      }
      cursor.y += 0.15;
    }

    if (payload.brief.benefits.length > 0) {
      ensureSpace(doc, cursor, 0.6, payload, branding);
      subsectionTitle(doc, cursor, 'Why this matters');
      for (const benefit of payload.brief.benefits) {
        ensureSpace(doc, cursor, 0.3, payload, branding);
        wrappedText(doc, cursor, `• ${benefit}`, { size: 10, lineH: 0.17, indent: 0.08 }, payload, branding);
        cursor.y += 0.05;
      }
    }

    // Offers — effective-priority order from the offer ladder (operator
    // priority applied, evidence-gated). Primary gets a full block, the
    // runner-up gets a one-line "also" note.
    if (payload.offers.length > 0) {
      const [primary, secondary] = payload.offers;
      ensureSpace(doc, cursor, 1.5, payload, branding);
      cursor.y += 0.12;
      doc.setDrawColor(180, 180, 180);
      doc.line(MARGIN, cursor.y, PAGE_W - MARGIN, cursor.y);
      cursor.y += 0.24;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(branding.primaryColor);
      doc.text(primary.name, MARGIN, cursor.y);
      cursor.y += 0.24;
      wrappedText(doc, cursor, primary.blurb, { size: 10, lineH: 0.17 }, payload, branding);
      wrappedText(
        doc,
        cursor,
        `${primary.priceLabel}${primary.siteCareLabel ? ` · optional Site Care ${primary.siteCareLabel} keeps it current` : ''}`,
        { size: 10.5, style: 'bold', lineH: 0.18 },
        payload,
        branding,
      );
      if (branding.contactWebsite) {
        wrappedText(
          doc,
          cursor,
          `Ask us about it — mention ${primary.name} when you scan the code, or see ${branding.contactWebsite.replace(/\/+$/, '')}${primary.linkPath}`,
          { size: 9, color: [110, 110, 110], lineH: 0.155 },
          payload,
          branding,
        );
      }
      if (secondary) {
        cursor.y += 0.06;
        wrappedText(doc, cursor, `Also worth a look: ${secondary.postcardLine}`, {
          size: 9.5,
          color: [90, 90, 90],
          lineH: 0.16,
        }, payload, branding);
      }
      cursor.y += 0.18;
    }

    // Repeat CTA — the merchant shouldn't have to flip back to page 1.
    ensureSpace(doc, cursor, 1.5, payload, branding);
    cursor.y = Math.max(cursor.y, FOOTER_Y - 1.5);
    doc.addImage(qrDataUrl, 'PNG', MARGIN, cursor.y, 0.9, 0.9, undefined, 'SLOW');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(branding.primaryColor);
    doc.text(payload.ctaLabel, MARGIN + 1.1, cursor.y + 0.42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(120, 120, 120);
    doc.text(payload.qrUrl, MARGIN + 1.1, cursor.y + 0.62);
    const reach = [branding.contactEmail, branding.contactPhone]
      .filter(Boolean)
      .join(' · ');
    if (reach) {
      doc.text(`or reach us: ${reach}`, MARGIN + 1.1, cursor.y + 0.78);
    }
  }

  // ── Page footers ──────────────────────────────────────────────────────
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text(branding.contactWebsite ?? branding.platformName, MARGIN, PAGE_H - 0.35);
    doc.text(`Page ${i} of ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 0.35, { align: 'right' });
  }

  const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
  return { pdfBuffer, filename: payload.filename };
}
