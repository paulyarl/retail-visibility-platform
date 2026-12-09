/**
 * Directory Enrichment Public Routes (Sprint 3)
 *
 * Public, token-gated endpoints for the directory seed enrichment form.
 * No auth required — the enrichment token IS the trust boundary, mirroring
 * the recovery intake portal pattern.
 *
 * Routes:
 *   GET  /api/public/directory/enrich/:token          — resolve token → seed context + intake definition
 *   POST /api/public/directory/enrich/:token/submit   — validate + write-behind + update seed
 *   POST /api/public/directory/enrich/:token/attachments — multipart photo upload (stub for now)
 *   GET  /api/public/directory/enrich/:token/options  — dynamic option sources (stub for now)
 *   POST /api/public/directory/lead-gen               — "Get listed" CTA → prospect queue
 */
import { Router, Request, Response } from 'express';
import multer from 'multer';
import DirectoryPresenceSeedService from '../services/DirectoryPresenceSeedService';
import intakeDefinitionService from '../services/intake/IntakeDefinitionService';
import { executeFieldMappings } from '../services/intake/writeBehindAdapters';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const ENRICHMENT_INTAKE_KIND = 'directory_presence_enrichment';

/**
 * GET /api/public/directory/enrich/:token
 * Resolve enrichment token → seed context + intake definition.
 */
router.get('/enrich/:token', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token) return res.status(400).json({ error: 'token_required' });

    const context = await DirectoryPresenceSeedService.resolveEnrichmentToken(token);
    if (!context) {
      return res.status(404).json({ error: 'token_not_found' });
    }

    if (context.isExpired) {
      return res.json({ success: true, expired: true });
    }

    // Load the intake definition
    const definition = await intakeDefinitionService.getByKind(ENRICHMENT_INTAKE_KIND);

    res.json({
      success: true,
      context: {
        seedId: context.seedId,
        tenantId: context.tenantId,
        slug: context.slug,
        businessName: context.businessName,
        category: context.category,
        city: context.city,
        state: context.state,
      },
      definition,
    });
  } catch (error) {
    logger.error('[GET /api/public/directory/enrich/:token] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/public/directory/enrich/:token/submit
 * Submit the enrichment form. Validates against the intake definition's
 * dynamic Zod schema, runs write-behind adapters, and updates the seed.
 */
router.post('/enrich/:token/submit', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token) return res.status(400).json({ error: 'token_required' });

    const tokenContext = await DirectoryPresenceSeedService.resolveEnrichmentToken(token);
    if (!tokenContext) {
      return res.status(404).json({ error: 'token_not_found' });
    }
    if (tokenContext.isExpired) {
      return res.status(410).json({ error: 'token_expired' });
    }

    const definition = await intakeDefinitionService.getByKind(ENRICHMENT_INTAKE_KIND);
    if (!definition) {
      return res.status(500).json({ error: 'intake_definition_not_found' });
    }

    // Build Zod schema and validate
    const schema = intakeDefinitionService.buildSubmitSchema(definition);
    const parseResult = schema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({
        error: 'validation_failed',
        details: parseResult.error.issues,
      });
    }

    const validated = parseResult.data as any;
    const evidencePayload = validated.evidencePayload || {};

    const ownerName = evidencePayload.owner_name || null;
    const ownerEmail = validated.ownerEmail || null;
    const ownerPhone = validated.ownerPhone || null;

    // If submission_review_required is true, hold the submission for operator review
    if (tokenContext.submissionReviewRequired) {
      // Store the evidence payload on the seed's outreach_notes for operator review
      // (lightweight — no separate review table for now)
      const reviewPayload = JSON.stringify({
        evidencePayload,
        ownerEmail,
        ownerPhone,
        submittedAt: new Date().toISOString(),
      });

      await DirectoryPresenceSeedService.updateOutreachStatus(
        tokenContext.seedId,
        {
          status: 'enrichment_pending_review',
          notes: reviewPayload,
          ownerName,
          ownerEmail,
          ownerPhone,
        },
      );

      // Mark token consumed
      await prisma.$executeRaw`
        UPDATE directory_enrichment_tokens
        SET consumed_at = now()
        WHERE token = ${token} AND consumed_at IS NULL
      `;

      audit({
        actorType: 'customer',
        action: 'directory_enrichment.submit_pending_review',
        payload: {
          seedId: tokenContext.seedId,
          tenantId: tokenContext.tenantId,
          fields: Object.keys(evidencePayload),
        },
      });

      logger.info('Directory enrichment submitted (pending review)', undefined, {
        seedId: tokenContext.seedId,
        tenantId: tokenContext.tenantId,
      });

      return res.json({
        success: true,
        status: 'pending_review',
        seedId: tokenContext.seedId,
        tenantId: tokenContext.tenantId,
        businessName: tokenContext.businessName,
        slug: tokenContext.slug,
      });
    }

    // No review required — run write-behind adapters immediately
    await executeFieldMappings(
      definition.field_mappings,
      evidencePayload,
      {
        intakeId: ENRICHMENT_INTAKE_KIND,
        campaignId: '',
        tenantId: tokenContext.tenantId,
      },
    );

    // Update seed: outreach_status = 'enriched', owner info if provided
    await DirectoryPresenceSeedService.updateOutreachStatus(
      tokenContext.seedId,
      {
        status: 'enriched',
        ownerName,
        ownerEmail,
        ownerPhone,
      },
    );

    // Mark token consumed (multi-use tokens just record the submission time)
    await prisma.$executeRaw`
      UPDATE directory_enrichment_tokens
      SET consumed_at = now()
      WHERE token = ${token} AND consumed_at IS NULL
    `;

    audit({
      actorType: 'customer',
      action: 'directory_enrichment.submit',
      payload: {
        seedId: tokenContext.seedId,
        tenantId: tokenContext.tenantId,
        fields: Object.keys(evidencePayload),
      },
    });

    logger.info('Directory enrichment submitted', undefined, {
      seedId: tokenContext.seedId,
      tenantId: tokenContext.tenantId,
    });

    res.json({
      success: true,
      status: 'enriched',
      seedId: tokenContext.seedId,
      tenantId: tokenContext.tenantId,
      businessName: tokenContext.businessName,
      slug: tokenContext.slug,
    });
  } catch (error) {
    logger.error('[POST /api/public/directory/enrich/:token/submit] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/public/directory/enrich/:token/attachments
 * Multipart photo upload. Stub — stores in memory for now; full Supabase
 * upload can be added when photo_assets integration is wired.
 */
router.post('/enrich/:token/attachments', upload.array('files', 5), async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token) return res.status(400).json({ error: 'token_required' });

    const tokenContext = await DirectoryPresenceSeedService.resolveEnrichmentToken(token);
    if (!tokenContext) {
      return res.status(404).json({ error: 'token_not_found' });
    }
    if (tokenContext.isExpired) {
      return res.status(410).json({ error: 'token_expired' });
    }

    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: 'no_files' });
    }

    // Stub: return file metadata. Full upload to Supabase/photo_assets
    // will be wired when the photo storage integration is connected.
    const attachments = files.map((f) => ({
      filename: f.originalname,
      size: f.size,
      mimeType: f.mimetype,
    }));

    res.json({ success: true, attachments });
  } catch (error) {
    logger.error('[POST /api/public/directory/enrich/:token/attachments] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * GET /api/public/directory/enrich/:token/options
 * Dynamic option sources for the enrichment form. Stub for now.
 */
router.get('/enrich/:token/options', async (req: Request, res: Response) => {
  try {
    const { token } = req.params;
    if (!token) return res.status(400).json({ error: 'token_required' });

    const tokenContext = await DirectoryPresenceSeedService.resolveEnrichmentToken(token);
    if (!tokenContext) {
      return res.status(404).json({ error: 'token_not_found' });
    }

    // No dynamic option sources needed for the initial enrichment form
    res.json({ success: true, options: [] });
  } catch (error) {
    logger.error('[GET /api/public/directory/enrich/:token/options] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

/**
 * POST /api/public/directory/lead-gen
 * "Get listed" CTA from the public directory. Creates a prospect queue entry.
 */
router.post('/lead-gen', async (req: Request, res: Response) => {
  try {
    const { businessName, name, category, city, state, phone, posSystem, email, note, captcha_answer, captcha_seed, website_hp } = req.body || {};

    // Honeypot — bots that fill the invisible 'website' field are silently
    // dropped with a fake success so they don't adapt (same pattern as the
    // help-desk intake).
    if (website_hp !== undefined && website_hp !== '') {
      return res.json({ success: true, message: 'prospect_queued' });
    }

    // Intake challenge — ALTCHA proof-of-work preferred, math CAPTCHA during
    // the transition window (see AltchaService). Required: this endpoint is
    // unauthenticated and sends emails, so it must not be an open relay.
    const { verifyIntakeChallenge } = await import('../services/AltchaService');
    if (!(await verifyIntakeChallenge(req.body))) {
      return res.status(400).json({ error: 'captcha_failed', message: 'Verification failed. Please try again.' });
    }

    if (!businessName || typeof businessName !== 'string') {
      return res.status(400).json({ error: 'business_name_required' });
    }

    // Minimum substance — a lead is only actionable if it's contactable and
    // says something. Empty/intake-probe submissions are rejected outright.
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ error: 'email_required', message: 'An email address is required so we can follow up.' });
    }
    // Length bar accounts for the composed shape (subject line + message) —
    // 25 chars means the message portion carries real content, not just the
    // subject prefix.
    if (!note || typeof note !== 'string' || note.trim().length < 25) {
      return res.status(400).json({ error: 'message_required', message: 'Please tell us a little about what you need.' });
    }

    const leadIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || 'unknown';

    // Dynamically import to avoid circular deps
    const { default: MarketingProspectQueueService } = await import('../services/MarketingProspectQueueService');

    const result = await MarketingProspectQueueService.addToQueue({
      title: businessName,
      business_name: businessName,
      category: category || undefined,
      city: city || undefined,
      state: state || undefined,
      source_kind: 'directory_lead_gen' as any,
      scope: 'business',
      business_snapshot: {
        name,
        phone,
        pos_system: posSystem,
        email,
        note,
        ip: leadIp,
        source: 'directory_lead_gen',
      },
      priority: 'normal',
    });

    // Acknowledge the submission — fire-and-forget, never fails the intake.
    if (email && typeof email === 'string' && email.includes('@')) {
      const { default: LeadIntakeEmailService } = await import('../services/email/LeadIntakeEmailService');
      LeadIntakeEmailService.sendLeadAcknowledgement({ to: email, name, businessName }).catch(() => {});
    }

    // Requests-Hub ticket so the lead lands in the CRM activity inbox
    // (/settings/admin/crm/requests), same surface owner submissions file to.
    const entryId = (result as any)?.entry?.id;
    try {
      const { PLATFORM_CRM_PROJECT_ID } = await import('../lib/platform-scope');
      const { default: CrmTicketService } = await import('../services/CrmTicketService');
      const { default: CrmTicketMessageService } = await import('../services/CrmTicketMessageService');
      const ticket = await CrmTicketService.getInstance().create({
        project_id: PLATFORM_CRM_PROJECT_ID,
        title: `Lead intake: ${businessName}`,
        description: `A merchant submitted the public lead-intake form.

Business: ${businessName}
Contact: ${name || '—'} ${email ? `<${email}>` : ''}${phone ? ` ${phone}` : ''}
POS: ${posSystem || '—'}
Note: ${note || '—'}
IP: ${leadIp}
Queue entry: ${entryId || '—'}`,
        priority: 'medium',
        category: 'directory_lead_gen',
        inquiry_id: entryId || undefined,
        reply_to_email: typeof email === 'string' && email.includes('@') ? email : undefined,
      });
      await CrmTicketMessageService.getInstance().create({
        ticket_id: ticket.id,
        author_id: 'system',
        author_type: 'platform',
        author_name: 'Lead Intake',
        content_blocks: {
          version: '1',
          blocks: [
            { type: 'paragraph', text: `${businessName} submitted the lead-intake form and was queued for prospecting.` },
          ],
        },
      });
    } catch (ticketErr) {
      logger.error('[POST /api/public/directory/lead-gen] Ticket create failed (non-fatal)', undefined, {
        error: { name: (ticketErr as any)?.name || 'Error', message: (ticketErr as any)?.message || String(ticketErr) },
      });
    }

    audit({
      actorType: 'customer',
      action: 'directory_lead_gen.submit',
      payload: { businessName, category, city, created: 'created' in result ? result.created : false },
    });

    res.json({ success: true, message: 'prospect_queued' });
  } catch (error) {
    logger.error('[POST /api/public/directory/lead-gen] Error:', undefined, {
      error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
    });
    res.status(500).json({ error: 'internal_error' });
  }
});

export default router;
