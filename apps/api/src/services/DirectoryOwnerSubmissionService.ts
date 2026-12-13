/**
 * DirectoryOwnerSubmissionService — owner-driven "Add my business" submissions.
 *
 * Creates a directory_presence_seed in 'draft' status from an owner's own input.
 * If the submitter is not authenticated as a customer, a verification token is
 * sent to the owner email and the seed is created only after they confirm.
 *
 * If the submitter is authenticated as a customer, the seed is created immediately
 * (customer account substitutes for email verification).
 */

import { randomBytes } from 'crypto';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { emailService } from './email-service';
import DirectoryPresenceSeedService, { CreateSeedInput } from './DirectoryPresenceSeedService';
import { generateDirectoryPresenceSubmissionVerificationId } from '../lib/id-generator';
import { PLATFORM_SCOPE, PLATFORM_CRM_PROJECT_ID } from '../lib/platform-scope';
import CrmTicketService from './CrmTicketService';
import CrmTicketMessageService from './CrmTicketMessageService';
import MarketingProspectQueueService from './MarketingProspectQueueService';
import { describeSourcePage } from './DirectorySuggestionService';
import { legalAcceptanceSchema, validateLegalAcceptance, buildLegalAcceptanceRecord } from '../lib/legal-documents';
import { z } from 'zod';

export const ownerSubmissionInputSchema = z.object({
  businessName: z.string().min(1).max(255),
  address: z.string().min(1).max(255),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(50),
  zipCode: z.string().max(20).optional(),
  phone: z.string().max(40).optional(),
  primaryCategory: z.string().min(1).max(120),
  website: z.string().url().max(255).optional().or(z.literal('')),
  ownerName: z.string().min(1).max(255),
  ownerEmail: z.string().email().max(255),
  ownerPhone: z.string().max(40).optional(),
  // "OK to contact me back" — owner identity is collected for the listing but
  // operators should only use it as an outreach route when this is true.
  contactConsent: z.boolean().optional(),
  // Terms/Privacy acceptance — same contract as the claim page (migration
  // 404). Optional at the schema level; the service-layer validator turns
  // absence/staleness into legal_acceptance_required / version_mismatch.
  legalAcceptance: legalAcceptanceSchema.optional(),
  submitterComment: z.string().max(1000).optional(),
  sourcePage: z.string().max(500).optional(),
  honeyPot: z.string().optional(),
});

export type OwnerSubmissionInput = z.infer<typeof ownerSubmissionInputSchema>;

export interface DuplicateMatch {
  id: string;
  businessName: string;
  slug: string | null;
  city: string | null;
  state: string | null;
  isPublished: boolean;
  seedStatus: string | null;
}

export interface SubmissionContext {
  actorType: 'customer' | 'user';
  actorId: string;
  ip?: string;
  userAgent?: string;
}

interface OwnerSubmissionResult {
  seed?: any;
  pending?: any;
  duplicate?: DuplicateMatch;
  error?: string;
  statusCode: number;
}

class DirectoryOwnerSubmissionService {
  /**
   * Submit a business as its owner. Authenticated customers get an immediate
   * draft seed; anonymous owners receive an email verification token first.
   */
  async submit(input: OwnerSubmissionInput, ctx: SubmissionContext): Promise<OwnerSubmissionResult> {
    if (input.honeyPot && input.honeyPot.trim().length > 0) {
      return { error: 'suspected_bot', statusCode: 400 };
    }

    // Legal consent gate (migration 404) — the owner attests authorization +
    // accepts the Terms/Privacy before any record is created.
    const legalError = validateLegalAcceptance(input.legalAcceptance);
    if (legalError) {
      return { error: legalError.error, statusCode: legalError.error === 'legal_acceptance_version_mismatch' ? 409 : 400 };
    }

    const duplicate = await this.findDuplicate(input.businessName, input.city, input.state);
    if (duplicate) {
      return { duplicate, statusCode: 409 };
    }

    const seedInput = this.buildSeedInput(input, ctx);

    // Authenticated customer: create seed immediately
    if (ctx.actorType === 'customer') {
      const seed = await DirectoryPresenceSeedService.createSeed(seedInput, {
        actorType: 'customer',
        actorId: ctx.actorId,
        ip: ctx.ip,
        userAgent: ctx.userAgent,
      });
      logger.info('[DirectoryOwnerSubmissionService] Customer submitted business', undefined, {
        seedId: seed.id,
        businessName: input.businessName,
        customerId: ctx.actorId,
      });
      await this.notifyNewSeed(seed, input);
      await this.mirrorIntoQueue(seed, input);
      return { seed, statusCode: 201 };
    }

    // Anonymous owner: create a verification token and send email
    const verification = await this.createVerification(input, seedInput, ctx);
    await this.sendVerificationEmail(input.ownerEmail.trim().toLowerCase(), verification.token, input.businessName);

    logger.info('[DirectoryOwnerSubmissionService] Anonymous owner submission pending verification', undefined, {
      verificationId: verification.id,
      businessName: input.businessName,
      ownerEmail: input.ownerEmail,
    });

    return { pending: verification, statusCode: 202 };
  }

  /**
   * Confirm an owner submission by token. Creates the directory_presence_seed
   * and marks the verification as consumed.
   */
  async verifyToken(token: string): Promise<OwnerSubmissionResult> {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, submitter_email, business_name, payload, legal_acceptance,
             verified, expires_at, created_at
      FROM directory_presence_submission_verifications
      WHERE token = ${token}
      LIMIT 1
    `;

    if (!rows[0]) {
      return { error: 'token_not_found', statusCode: 404 };
    }

    const v = rows[0];
    if (v.verified) {
      return { error: 'token_already_verified', statusCode: 410 };
    }

    const now = new Date();
    const expiresAt = new Date(v.expires_at);
    if (expiresAt < now) {
      return { error: 'token_expired', statusCode: 410 };
    }

    const seedInput: CreateSeedInput = v.payload;
    // Claim-activity history (migration 404): the origin event baked at
    // submit time gets its truthful timestamp (the verification row's
    // created_at), and the inbox-confirmation is its own event. The
    // row-level legal_acceptance column is the durable pre-seed consent
    // record; the event details carry it into the seed's history.
    const activity = Array.isArray(seedInput.claimActivity) ? seedInput.claimActivity : [];
    for (const e of activity) {
      if (e.event === 'owner_submission.created' && !e.at) e.at = v.created_at;
    }
    seedInput.claimActivity = [
      ...activity,
      {
        event: 'owner_submission.email_verified',
        actor: 'anonymous',
        actorType: 'user',
        details: { verificationId: v.id, submitterEmail: v.submitter_email },
      },
    ];
    const seed = await DirectoryPresenceSeedService.createSeed(seedInput, {
      actorType: 'user',
      actorId: 'anonymous',
      ip: undefined,
      userAgent: undefined,
    });

    await prisma.$executeRaw`
      UPDATE directory_presence_submission_verifications
      SET verified = TRUE, verified_at = now(), updated_at = now()
      WHERE id = ${v.id}
    `;

    logger.info('[DirectoryOwnerSubmissionService] Verified owner submission', undefined, {
      verificationId: v.id,
      seedId: seed.id,
      businessName: v.business_name,
    });

    // Reconstruct the submission fields for the ticket description — the
    // verified payload is a CreateSeedInput (camelCase keys on seedInput).
    const reconstructed = {
      businessName: v.business_name,
      ownerName: seedInput.ownerName,
      ownerEmail: seedInput.ownerEmail,
      ownerPhone: seedInput.ownerPhone,
      primaryCategory: seedInput.primaryCategory,
      city: seedInput.city,
      state: seedInput.state,
      address: seedInput.address,
      zipCode: seedInput.zipCode,
      phone: seedInput.phone,
      website: seedInput.website,
      contactConsent: seedInput.ownerContactConsent,
      submitterComment: seedInput.notes,
      sourcePage: 'email_verify',
    } as OwnerSubmissionInput;
    await this.notifyNewSeed(seed, reconstructed);
    await this.mirrorIntoQueue(seed, reconstructed);

    return { seed, statusCode: 201 };
  }

  /**
   * Mirror the owner-submitted draft seed into the prospect queue's intake
   * lane (Migration 310) — one intake inbox for all public-sourced prospects.
   * The queue entry is pre-linked to the seed (seed_id) so the funnel reads
   * queue → seed; graduating/dismissing the entry is independent of the
   * seed's own draft → publish lifecycle. Non-fatal.
   */
  private async mirrorIntoQueue(seed: any, input: OwnerSubmissionInput): Promise<void> {
    try {
      const result = await MarketingProspectQueueService.addToQueue({
        business_name: input.businessName.trim(),
        title: input.businessName.trim(),
        category: input.primaryCategory?.trim() || undefined,
        city: input.city?.trim() || undefined,
        state: input.state?.trim() || undefined,
        source_kind: 'owner_submission',
        scope: 'business',
        seed_id: seed.id,
        note: `Owner-submitted draft seed ${seed.id} (Add Your Business)${input.sourcePage ? ` (source: ${input.sourcePage})` : ''}${input.submitterComment ? `\nOwner comment: ${input.submitterComment}` : ''}`,
        business_snapshot: {
          seed_id: seed.id,
          owner_submission: true,
          contact_consent: input.contactConsent === true,
          phone: input.phone?.trim() || undefined,
          website: input.website?.trim() || undefined,
          owner_name: input.ownerName?.trim() || undefined,
          // Owner identity is collected for the listing; it's an outreach
          // route only when they opted in.
          email: input.contactConsent ? input.ownerEmail?.trim().toLowerCase() : undefined,
          submitter_email: input.ownerEmail?.trim().toLowerCase() || undefined,
          address: input.address?.trim() || undefined,
          address_city: input.city?.trim() || undefined,
          address_state: input.state?.trim() || undefined,
          address_zip: input.zipCode?.trim() || undefined,
        },
        initial_status: 'intake',
      });

      // Linkage: a matching queue row that already existed (dedup merge) may
      // lack the seed link — stamp it so the funnel reads queue → seed.
      const entry = (result as any).entry;
      if (entry && !entry.seed_id) {
        await prisma.mkt_prospect_queue.update({
          where: { id: entry.id },
          data: { seed_id: seed.id },
        });
      }
    } catch (err) {
      logger.error('[DirectoryOwnerSubmissionService] Queue mirror failed (non-fatal)', undefined, {
        error: (err as Error).message,
        seedId: seed?.id,
      });
    }
  }

  /**
   * File a Requests-Hub ticket so the owner-submitted draft seed is visible
   * to operators (Requests Hub SOP — see AGENTS.md). Linked via
   * inquiry_id = seed.id; auto-resolved by publishSeed/deleteSeed. Non-fatal.
   */
  private async notifyNewSeed(seed: any, input: OwnerSubmissionInput): Promise<void> {
    try {
      const ticket = await CrmTicketService.getInstance().create({
        project_id: PLATFORM_CRM_PROJECT_ID,
        title: `Owner-submitted business needs review: ${input.businessName}`,
        description: `A business owner submitted their business for the directory (Add Your Business). The draft seed awaits publish or delete.

Business: ${input.businessName}
Owner: ${input.ownerName} <${input.ownerEmail}>${input.ownerPhone ? ` ${input.ownerPhone}` : ''}
OK to contact owner: ${input.contactConsent ? 'YES' : 'no'}
Category: ${input.primaryCategory || '—'}
Location: ${[input.city, input.state].filter(Boolean).join(', ') || '—'}
Comment: ${input.submitterComment || '—'}
Seed ID: ${seed.id}
Source: ${describeSourcePage(input.sourcePage)}

Review at the seed detail page.`,
        priority: 'medium',
        category: 'directory_owner_submission',
        inquiry_id: seed.id,
        reply_to_email: input.ownerEmail,
      });

      await CrmTicketMessageService.getInstance().create({
        ticket_id: ticket.id,
        author_id: 'system',
        author_type: 'platform',
        author_name: 'Directory Intake',
        content_blocks: {
          version: '1',
          blocks: [
            { type: 'paragraph', text: `${input.businessName} was submitted by its owner and created a draft seed.` },
            { type: 'paragraph', text: `Seed: ${seed.id} · Owner: ${input.ownerEmail}` },
            { type: 'button', label: 'Review the seed', url: `/settings/admin/directory/presence-seeds/${seed.id}`, variant: 'primary' },
          ],
        },
      });

      // Engagement log — the inbound submission itself is a contact event on
      // the seed's outreach timeline (same channel/outcome the /place claim
      // contact form logs).
      await DirectoryPresenceSeedService.addOutreachTouch(seed.id, {
        channel: 'form',
        outcome: 'form_submitted',
        notes: `Inbound owner submission via ${input.sourcePage || 'add-business form'}: "${input.businessName}" — ${input.ownerName} <${input.ownerEmail}>${input.ownerPhone ? ` ${input.ownerPhone}` : ''}. Contact consent: ${input.contactConsent ? 'yes' : 'no'}.`,
      }, {
        actorType: 'customer',
        actorId: input.ownerEmail,
      });
    } catch (err) {
      logger.error('[DirectoryOwnerSubmissionService] CRM ticket create failed (non-fatal)', undefined, {
        error: (err as Error).message,
        seedId: seed?.id,
      });
    }
  }

  private buildSeedInput(input: OwnerSubmissionInput, ctx?: SubmissionContext): CreateSeedInput {
    return {
      businessName: input.businessName.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.trim(),
      zipCode: input.zipCode?.trim(),
      phone: input.phone?.trim(),
      website: input.website?.trim() || undefined,
      primaryCategory: input.primaryCategory.trim(),
      seedBatch: 'owner-submitted',
      identityConfidence: 'medium',
      categoryFit: 'probable',
      notes: input.submitterComment?.trim() || undefined,
      ownerName: input.ownerName.trim(),
      ownerEmail: input.ownerEmail.trim().toLowerCase(),
      ownerPhone: input.ownerPhone?.trim(),
      ownerContactConsent: input.contactConsent === true,
      listingOrigin: 'owner_submitted',
      publicDisclaimer: 'Submitted by the owner. Pending review before publishing.',
      provenance: this.buildProvenance(input),
      // Consent-of-record minted atomically with the seed (migration 404):
      // the origin event carries the owner's legal acceptance + contact
      // consent into claim_activity — the audit trail for "who agreed to
      // what, when, from where".
      claimActivity: [{
        event: 'owner_submission.created',
        actor: ctx?.actorId ?? null,
        actorType: ctx?.actorType ?? 'user',
        ip: ctx?.ip ?? null,
        userAgent: ctx?.userAgent ?? null,
        details: {
          legalAcceptance: input.legalAcceptance
            ? buildLegalAcceptanceRecord(input.legalAcceptance, ctx)
            : null,
          contactConsent: input.contactConsent === true,
          ownerEmail: input.ownerEmail.trim().toLowerCase(),
        },
      }],
    };
  }

  private buildProvenance(input: OwnerSubmissionInput): CreateSeedInput['provenance'] {
    const submittedAt = new Date();
    const base = [
      { fieldKey: 'name', value: input.businessName.trim(), sourceName: 'owner_submission', confidence: 'high' as const, showOnPublic: false },
      { fieldKey: 'address', value: input.address.trim(), sourceName: 'owner_submission', confidence: 'high' as const, showOnPublic: false },
      { fieldKey: 'phone', value: input.phone?.trim(), sourceName: 'owner_submission', confidence: 'high' as const, showOnPublic: false },
      { fieldKey: 'primary_category', value: input.primaryCategory.trim(), sourceName: 'owner_submission', confidence: 'high' as const, showOnPublic: false },
    ];

    return base.map((p) => ({
      fieldKey: p.fieldKey,
      value: p.value,
      sourceName: p.sourceName,
      accessedAt: submittedAt,
      confidence: p.confidence,
      showOnPublic: p.showOnPublic,
    }));
  }

  private async findDuplicate(
    businessName: string,
    city: string,
    state: string,
  ): Promise<DuplicateMatch | null> {
    const result = await prisma.$queryRaw<DuplicateMatch[]>`
      SELECT
        dll.id,
        dll.business_name as "businessName",
        dll.slug,
        dll.city,
        dll.state,
        dll.is_published as "isPublished",
        dps.status as "seedStatus"
      FROM directory_listings_list dll
      LEFT JOIN directory_presence_seeds dps ON dps.listing_id = dll.id
      WHERE LOWER(dll.business_name) = LOWER(${businessName.trim()})
        AND LOWER(dll.city) = LOWER(${city.trim()})
        AND LOWER(dll.state) = LOWER(${state.trim()})
      LIMIT 1
    `;

    return result[0] || null;
  }

  private async createVerification(
    input: OwnerSubmissionInput,
    seedInput: CreateSeedInput,
    ctx: SubmissionContext,
  ) {
    const id = generateDirectoryPresenceSubmissionVerificationId();
    const token = randomBytes(32).toString('hex');
    const email = input.ownerEmail.trim().toLowerCase();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    await prisma.$executeRaw`
      INSERT INTO directory_presence_submission_verifications (
        id, token, submitter_email, business_name, payload, legal_acceptance,
        verified, expires_at, created_at, updated_at
      ) VALUES (
        ${id},
        ${token},
        ${email},
        ${input.businessName.trim()},
        ${JSON.stringify(seedInput)}::jsonb,
        ${input.legalAcceptance
          ? JSON.stringify(buildLegalAcceptanceRecord(input.legalAcceptance, ctx))
          : null}::jsonb,
        FALSE,
        ${expiresAt}::timestamptz,
        now(),
        now()
      )
    `;

    return { id, token, email, businessName: input.businessName };
  }

  private async sendVerificationEmail(to: string, token: string, businessName: string) {
    const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
    const verifyUrl = `${baseUrl}/directory/add-business/verify?token=${encodeURIComponent(token)}`;

    const html = `
      <h1>Verify your business submission</h1>
      <p>You submitted <strong>${businessName}</strong> to be added to the directory.</p>
      <p>Click the link below to confirm your email and submit the listing for review:</p>
      <p><a href="${verifyUrl}" style="padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; display: inline-block;">Confirm my submission</a></p>
      <p>Or copy and paste this URL into your browser:</p>
      <p><code>${verifyUrl}</code></p>
      <p>This link expires in 24 hours.</p>
    `;

    const text = `Verify your submission for ${businessName}: ${verifyUrl} (expires in 24 hours)`;

    try {
      const { unifiedConfig } = await import('../config/unifiedConfig');
      await emailService.sendEmail({
        to,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Claims',
        replyTo: unifiedConfig.emailReplyTo,
        subject: 'Confirm your business submission',
        html,
        text,
      });
    } catch (error) {
      logger.error('[DirectoryOwnerSubmissionService] Failed to send verification email:', undefined, {
        error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
        to,
        token,
      });
      throw new Error('failed_to_send_verification_email');
    }
  }
}

export default new DirectoryOwnerSubmissionService();
