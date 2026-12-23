/**
 * Recovery Intake Public Routes (Recovery Engine Sprint 2)
 *
 * Public, token-gated endpoints for the Recovery Management dispute intake
 * portal. No auth required — the access_token IS the trust boundary, mirring
 * mkt_deliverable_preview_tokens / marketing-ops-public.ts.
 *
 * Routes:
 *   GET  /api/public/recovery/intake               — resolve token → context header
 *   POST /api/public/recovery/intake/submit        — validate + persist + transition
 *   POST /api/public/recovery/intake/reissue       — request new link
 *   POST /api/public/recovery/intake/attachments   — upload (multipart)
 *   GET  /api/public/recovery/intake/attachments/:id — token-scoped download
 *
 * Never log the raw token param. Errors go through logger.error (Sentry
 * transport is on the logger, not imported directly in handlers).
 */

import express from 'express';
import multer from 'multer';
import { logger } from '../logger';
import { asyncErrorWrapper } from '../middleware/errorHandler';
import disputeIntakeService from '../services/DisputeIntakeService';
import {
  intakeSubmitSchema,
  reissueSchema,
  validateAttachment,
} from '../validators/recovery-intake.schema';
import {
  profileRepairIntakeSubmitSchema,
  validateEvidenceForIssueType,
} from '../validators/profile-repair-intake.schema';
import { unifiedConfig } from '../config/unifiedConfig';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import type { QrSurfaceType } from '../services/QrAnalyticsService';

const router = express.Router();

// Multipart upload config — memory storage, size cap from unifiedConfig.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: unifiedConfig.recoveryMaxAttachmentBytes },
});

// ====================
// GET /api/public/recovery/intake — resolve token → context
// ====================

router.get(
  '/public/recovery/intake',
  asyncErrorWrapper(async (req, res) => {
    const token = req.query.token as string;
    if (!token) {
      return res.status(400).json({ success: false, error: 'token is required' });
    }

    const result = await disputeIntakeService.resolveIntake(token, req.ctx);

    if (result === null) {
      return res.status(404).json({ success: false, error: 'Invalid token' });
    }

    if ('expired' in result && result.expired) {
      return res.json({ success: true, data: { expired: true } });
    }

    return res.json({ success: true, data: result });
  }),
);

// ====================
// POST /api/public/recovery/intake/submit
// ====================

router.post(
  '/public/recovery/intake/submit',
  asyncErrorWrapper(async (req, res) => {
    // Dispatch on intake_kind: profile_repair intakes have a different
    // schema (evidence payload + issue type) vs dispute intakes.
    // Registry-driven kinds (gbp_optimization, review_response_setup, ...)
    // go through submitRegistryIntake with dynamic Zod validation.
    const token = req.body?.token as string;
    if (!token) {
      return res.status(400).json({ success: false, error: 'token is required' });
    }

    // Resolve the intake to determine the kind. We don't expose the full
    // context here — just need the kind to pick the right schema.
    let intakeKind: string = 'dispute';
    try {
      const resolved = await disputeIntakeService.resolveIntake(token, req.ctx);
      if (resolved && 'intakeKind' in resolved && resolved.intakeKind) {
        intakeKind = resolved.intakeKind;
      }
    } catch {
      // If resolve fails, fall through to the dispute schema which will
      // produce a clearer token-invalid error.
    }

    // Registry-driven kinds: dynamic validation + write-behind adapters
    if (intakeKind !== 'dispute' && intakeKind !== 'profile_repair') {
      try {
        const result = await disputeIntakeService.submitRegistryIntake(req.body, req.ctx);
        return res.json({ success: true, data: result });
      } catch (error) {
        const msg = (error as Error).message;
        if (msg.includes('expired') || msg.includes('Invalid') || msg.includes('Validation failed') || msg.includes('No active intake definition')) {
          return res.status(400).json({ success: false, error: msg });
        }
        logger.error('[recovery-intake-public] POST /submit (registry) error', req.ctx, { error: msg, intakeKind });
        return res.status(500).json({ success: false, error: 'Failed to submit intake' });
      }
    }

    if (intakeKind === 'profile_repair') {
      const parsed = profileRepairIntakeSubmitSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          error: 'invalid_payload',
          details: parsed.error.flatten(),
        });
      }

      // Issue-type-specific evidence validation
      const evidenceErrors = validateEvidenceForIssueType(parsed.data.issueType, parsed.data.evidencePayload);
      if (Object.keys(evidenceErrors).length > 0) {
        return res.status(400).json({
          success: false,
          error: 'missing_evidence',
          details: evidenceErrors,
        });
      }

      try {
        const result = await disputeIntakeService.submitProfileRepairIntake(parsed.data, req.ctx);
        return res.json({ success: true, data: result });
      } catch (error) {
        const msg = (error as Error).message;
        if (msg.includes('expired') || msg.includes('Invalid')) {
          return res.status(400).json({ success: false, error: msg });
        }
        logger.error('[recovery-intake-public] POST /submit (profile_repair) error', req.ctx, { error: msg });
        return res.status(500).json({ success: false, error: 'Failed to submit profile repair intake' });
      }
    }

    // Default: dispute intake
    const parsed = intakeSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'invalid_payload',
        details: parsed.error.flatten(),
      });
    }

    try {
      const result = await disputeIntakeService.submitIntake(parsed.data, req.ctx);
      return res.json({ success: true, data: result });
    } catch (error) {
      const msg = (error as Error).message;
      if (msg.includes('expired') || msg.includes('Invalid')) {
        return res.status(400).json({ success: false, error: msg });
      }
      logger.error('[recovery-intake-public] POST /submit error', req.ctx, { error: msg });
      return res.status(500).json({ success: false, error: 'Failed to submit intake' });
    }
  }),
);

// ====================
// POST /api/public/recovery/intake/reissue
// ====================

router.post(
  '/public/recovery/intake/reissue',
  asyncErrorWrapper(async (req, res) => {
    const parsed = reissueSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: 'invalid_payload',
        details: parsed.error.flatten(),
      });
    }

    try {
      const intakeKind = parsed.data.intakeKind || 'dispute';
      const result = await disputeIntakeService.reissueLink(parsed.data.campaignId, intakeKind, req.ctx);
      return res.json({ success: true, data: result });
    } catch (error) {
      logger.error('[recovery-intake-public] POST /reissue error', req.ctx, {
        error: (error as Error).message,
      });
      return res.status(500).json({ success: false, error: 'Failed to reissue link' });
    }
  }),
);

// ====================
// POST /api/public/recovery/intake/attachments — multipart upload
// ====================

router.post(
  '/public/recovery/intake/attachments',
  upload.single('file'),
  asyncErrorWrapper(async (req, res) => {
    const token = req.body.token as string;
    if (!token) {
      return res.status(400).json({ success: false, error: 'token is required' });
    }
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'No file uploaded' });
    }

    // Validate mime + size (multer already enforces size, but double-check mime)
    const validation = validateAttachment({
      mimetype: req.file.mimetype,
      size: req.file.size,
      originalname: req.file.originalname,
    });
    if (!validation.valid) {
      return res.status(400).json({ success: false, error: validation.error });
    }

    try {
      const result = await disputeIntakeService.uploadAttachment(
        token,
        {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          size: req.file.size,
          originalname: req.file.originalname,
        },
        req.ctx,
      );
      return res.json({ success: true, data: result });
    } catch (error) {
      const msg = (error as Error).message;
      if (msg.includes('expired') || msg.includes('Invalid') || msg.includes('after submission')) {
        return res.status(400).json({ success: false, error: msg });
      }
      logger.error('[recovery-intake-public] POST /attachments error', req.ctx, { error: msg });
      return res.status(500).json({ success: false, error: 'Failed to upload attachment' });
    }
  }),
);

// ====================
// GET /api/public/recovery/intake/options — dynamic option source for form fields
// ====================
// Returns option lists for fields that reference options_source (e.g.,
// gbp_categories, gbp_attribute_definitions). Token-gated — the token
// resolves the intake + tenant context for tenant-scoped option queries.

router.get(
  '/public/recovery/intake/options',
  asyncErrorWrapper(async (req, res) => {
    const token = req.query.token as string;
    const source = req.query.source as string;
    if (!token) {
      return res.status(400).json({ success: false, error: 'token is required' });
    }
    if (!source) {
      return res.status(400).json({ success: false, error: 'source is required' });
    }

    // Resolve the intake to get the tenant context
    const resolved = await disputeIntakeService.resolveIntake(token, req.ctx);
    if (!resolved || 'expired' in resolved) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }
    if (!('campaignId' in resolved)) {
      return res.status(404).json({ success: false, error: 'Invalid or expired token' });
    }

    try {
      const { prisma } = await import('../prisma');
      let options: Array<{ value: string; label: string }> = [];

      switch (source) {
        case 'gbp_categories': {
          // Global GBP category list (not tenant-scoped)
          const categories = await prisma.gbp_categories_list.findMany({
            select: { id: true, display_name: true },
            orderBy: { display_name: 'asc' },
          });
          options = categories.map((c: any) => ({
            value: c.id,
            label: c.display_name || c.id,
          }));
          break;
        }

        case 'gbp_attribute_definitions': {
          // Attribute definitions for the tenant's GBP category
          // For now, return a flat list of known attributes
          // (future: filter by tenant's primary category)
          const tenantId = (resolved as any).tenantId || null;
          if (tenantId) {
            const existing = await prisma.gbp_attributes.findMany({
              where: { tenant_id: tenantId },
              select: { attribute_id: true, value_type: true, value_enum: true },
            });
            options = existing.map((a: any) => ({
              value: a.attribute_id,
              label: a.attribute_id,
            }));
          }
          break;
        }

        case 'campaign_recommended_attributes': {
          // Per-campaign options for the attribute_verification intake —
          // the campaign's latest business audit's recommended_attributes.
          const auditCandidates = await prisma.mkt_audits_list.findMany({
            where: { campaign_id: (resolved as any).campaignId, platform: 'business_analysis' },
            orderBy: { created_at: 'desc' },
            take: 10,
            select: { audit_data: true },
          });
          const audit = auditCandidates.find((a) => !isStubBusinessAnalysisAudit(a));
          const recs = (audit?.audit_data as any)?.recommended_attributes;
          if (Array.isArray(recs)) {
            const seen = new Set<string>();
            for (const r of recs) {
              const key = String(r?.key ?? '').trim().toLowerCase();
              const label = String(r?.label ?? r?.key ?? '').trim();
              if (!key || !label || seen.has(key)) continue;
              seen.add(key);
              options.push({
                value: key,
                label: r?.platform ? `${label} (${r.platform})` : label,
              });
            }
          }
          break;
        }

        default:
          return res.status(400).json({ success: false, error: `Unknown option source: ${source}` });
      }

      return res.json({ success: true, data: { options } });
    } catch (error) {
      logger.error('[recovery-intake-public] GET /options error', req.ctx, {
        error: (error as Error).message,
        source,
      });
      return res.status(500).json({ success: false, error: 'Failed to load options' });
    }
  }),
);

// ====================
// GET /api/public/intake-scan/:shortCode — tracked /i/{code} resolve
// ====================
// Profile Repair Fulfillment Sprint W4c. The /i/{shortCode} frontend page
// calls this once: resolves the 6-char code to the CURRENT access token
// (short codes survive token reissue), records a qr_scan_events row for
// surface attribution, and returns { token, intakeKind } so the page can
// redirect to /recovery/intake?token=….
//
// surface param maps to the qr_scan_events surface:
//   sms|email|qr|call → 'intake_link_{surface}'
// Unknown / missing surface → 400 (reject, do NOT silently default — a typo
// would cross-contaminate per-surface scan attribution). Mirrors the
// claim-scan route in directory-claim-qr.ts.

const INTAKE_SCAN_SURFACES = {
  sms: 'intake_link_sms',
  email: 'intake_link_email',
  qr: 'intake_link_qr',
  call: 'intake_link_call',
} as const satisfies Record<string, QrSurfaceType>;

router.get(
  '/public/intake-scan/:shortCode',
  asyncErrorWrapper(async (req, res) => {
    const { shortCode } = req.params;
    const surfaceParam = (req.query.surface as string) || '';
    const surface = INTAKE_SCAN_SURFACES[surfaceParam as keyof typeof INTAKE_SCAN_SURFACES];
    if (!surface) {
      return res.status(400).json({ success: false, error: 'invalid_surface' });
    }

    let token: string | null = null;
    let intakeKind: string | null = null;
    let tenantId = 'platform';

    try {
      const resolved = await disputeIntakeService.resolveShortCode(shortCode, req.ctx);
      if (resolved) {
        token = resolved.token;
        intakeKind = resolved.intakeKind;
        tenantId = resolved.tenantId;
      }
    } catch {
      // Short-code lookup failure — still record the scan with platform tenant
    }

    // Scan tracking is best-effort — never block the redirect on it.
    try {
      const { trackQrScanEvent, scanGeoFromRequest } = await import('../services/QrAnalyticsService.js');
      await trackQrScanEvent({
        tenantId,
        surface,
        consumer: 'merchant',
        source: 'intake_link',
        referrer: req.headers.referer || undefined,
        userAgent: req.headers['user-agent'] || undefined,
        ...scanGeoFromRequest(req),
        ip: req.ip ?? undefined,
      });
    } catch (error) {
      logger.error('[recovery-intake-public] GET /intake-scan/:shortCode tracking error', req.ctx, {
        error: (error as Error).message,
        shortCode,
        surface,
      });
    }

    if (!token) {
      return res.status(404).json({ success: false, error: 'intake_link_not_found' });
    }

    return res.json({ success: true, data: { token, intakeKind } });
  }),
);

// ====================
// GET /api/public/recovery/intake/attachments/:id — token-scoped download
// ====================

router.get(
  '/public/recovery/intake/attachments/:id',
  asyncErrorWrapper(async (req, res) => {
    const token = req.query.token as string;
    const attachmentId = req.params.id;
    if (!token) {
      return res.status(400).json({ success: false, error: 'token is required' });
    }

    const result = await disputeIntakeService.downloadAttachment(token, attachmentId, req.ctx);
    if (!result) {
      return res.status(404).json({ success: false, error: 'Attachment not found or token invalid' });
    }

    const contentTypeMap: Record<string, string> = {
      pdf: 'application/pdf',
      png: 'image/png',
      jpeg: 'image/jpeg',
    };
    const contentType = contentTypeMap[result.fileType] || 'application/octet-stream';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${result.fileName}"`);
    return res.send(result.buffer);
  }),
);

export default router;
