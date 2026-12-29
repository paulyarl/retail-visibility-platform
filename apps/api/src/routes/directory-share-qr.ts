/**
 * Directory Share QR — resolve + track backend for the /d/{shortCode} short
 * link encoded by the "Scan to Share" QR on /directory/{slug} entry pages.
 *
 *   GET /api/public/qr/listing-scan/:shortCode
 *
 * The share QR encodes /d/{shortCode} instead of the raw /directory/{slug}
 * URL — a shorter payload means fewer QR modules and a more legible code at
 * small print sizes (the same reason the report CTA encodes /rc/{code}).
 *
 * Resolves the 6-char short code (directory_claim_tokens.short_code — the
 * permanent code→seed mapping shared with the report/claim families) to the
 * seed's published listing slug, records a qr_scan_events row with surface
 * 'directory' — the same surface the client-side useQrScanTracking hook
 * writes for ?source=qr visits, so share scans land in the same analytics
 * bucket — then returns { slug } so the Next.js redirect page can send the
 * visitor to /directory/{slug}.
 *
 * Resolution ignores token expiry/consumption (same rule as /r/report-scan:
 * a printed QR keeps landing on the listing after the claim token dies),
 * but requires the listing to be published and the seed not suppressed —
 * the same visibility filter the directory entry page itself applies.
 * The scan is recorded even if the code doesn't resolve (warm-lead
 * analytics), then 404s so the page can notFound().
 *
 * Mirrors the seed-report-qr.ts resolve+track pattern.
 */

import { Router, Request, Response } from 'express';
import { prisma } from '../prisma';
import { trackQrScanEvent, scanGeoFromRequest } from '../services/QrAnalyticsService';
import { logger } from '../logger';

const router = Router();

router.get('/qr/listing-scan/:shortCode', async (req: Request, res: Response) => {
  const { shortCode } = req.params;

  let slug: string | null = null;
  let tenantId = 'platform';
  let seedId: string | null = null;

  try {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT dll.slug, dps.id AS seed_id, dps.tenant_id
      FROM directory_claim_tokens dct
      JOIN directory_presence_seeds dps ON dps.id = dct.seed_id
      JOIN directory_listings_list dll ON dll.id = dps.listing_id
      WHERE dct.short_code = ${shortCode}
        AND dll.is_published = true
        AND dps.status <> 'suppressed'
      ORDER BY dct.created_at DESC
      LIMIT 1
    `;
    if (rows[0]) {
      slug = rows[0].slug;
      seedId = rows[0].seed_id;
      tenantId = rows[0].tenant_id || 'platform';
    }
  } catch {
    // Resolution failure — still record the scan
  }

  try {
    await trackQrScanEvent({
      tenantId,
      surface: 'directory',
      consumer: 'merchant',
      productId: seedId ?? undefined, // §5.4 — seed attribution, same as report scans
      source: 'qr_code_share',
      referrer: req.get('referer') ?? undefined,
      userAgent: req.get('user-agent') ?? undefined,
      ...scanGeoFromRequest(req),
      ip: req.ip ?? undefined,
    });
  } catch (error) {
    logger.error('[GET /api/public/qr/listing-scan/:shortCode] scan tracking error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
      shortCode,
    });
  }

  if (!slug) {
    return res.status(404).json({ success: false, error: 'not_found' });
  }

  res.json({ success: true, slug });
});

export default router;
