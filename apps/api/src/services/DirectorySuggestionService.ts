/**
 * DirectorySuggestionService — public suggestion queue for missing directory businesses.
 *
 * Phase 1 (public suggestions):
 *   - Accept public submissions with rate limiting and honeypot bot detection.
 *   - Deduplicate against existing directory listings and presence seeds.
 *   - Provide admin list/get/update-status for the operator review queue.
 *
 * Suggestions are never published directly; an operator must convert an
 * approved suggestion into a directory_presence_seed.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { generateDirectoryPresenceSuggestionId } from '../lib/id-generator';
import { PLATFORM_CRM_PROJECT_ID } from '../lib/platform-scope';
import CrmTicketService from './CrmTicketService';
import CrmTicketMessageService from './CrmTicketMessageService';
import DirectoryPresenceSeedService, { CreateSeedInput } from './DirectoryPresenceSeedService';
import MarketingProspectQueueService from './MarketingProspectQueueService';
import { legalAcceptanceSchema, validateLegalAcceptance, buildLegalAcceptanceRecord } from '../lib/legal-documents';
import { audit } from '../audit';
import { z } from 'zod';

const additionalLocationSchema = z.object({
  businessName: z.string().max(255).optional(),
  address: z.string().max(255).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(50).optional(),
  zipCode: z.string().max(20).optional(),
  phone: z.string().max(40).optional(),
});

export const suggestionInputSchema = z.object({
  businessName: z.string().min(1).max(255),
  address: z.string().max(255).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(50).optional(),
  zipCode: z.string().max(20).optional(),
  phone: z.string().max(40).optional(),
  primaryCategory: z.string().max(120).optional(),
  // A chain carries every location in ONE submission — each entry becomes a
  // sibling suggestion row under a shared submission_group, so a chain never
  // needs N submissions (and one rate-limit slot covers them all).
  additionalLocations: z.array(additionalLocationSchema).max(24).optional(),
  submitterEmail: z.string().email().max(255).optional().or(z.literal('')),
  submitterComment: z.string().max(1000).optional(),
  // "OK to contact me about this" — false/absent = fire-and-forget; the
  // operator should not treat the submitter email as an outreach route.
  contactConsent: z.boolean().optional(),
  // Terms/Privacy acceptance — same contract as the claim page (migration
  // 404). The suggester attests to the documents, not to ownership.
  legalAcceptance: legalAcceptanceSchema.optional(),
  sourcePage: z.string().max(500).optional(),
  honeyPot: z.string().optional(),
});

export type SuggestionInput = z.infer<typeof suggestionInputSchema>;

/**
 * Render a raw sourcePage URL as "url (surface)" for operator contexts.
 * The CTAs pass the full referring URL; the path prefix identifies which
 * intake surface it came from.
 */
export function describeSourcePage(sourcePage?: string | null): string {
  const url = sourcePage?.trim();
  if (!url) return 'unknown';
  const path = url.replace(/^https?:\/\/[^/]+/i, '');
  let surface = 'other';
  if (path.startsWith('/place/')) surface = 'place entry';
  else if (path.includes('/location/')) surface = 'location page';
  else if (path.includes('/category/') || path.includes('/city/')) surface = 'category/city page';
  else if (path.startsWith('/directory/suggest') || path.startsWith('/directory/add-business')) surface = 'direct form';
  else if (path.startsWith('/directory')) surface = 'directory';
  return `${url} (${surface})`;
}

/**
 * Plain-text email body → paragraph HTML — the same conversion the
 * announce/composer sends use for operator-edited copy.
 */
function suggestionReplyTextToHtml(body: string): string {
  const escaped = body
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\n{2,}/)
    .map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

export interface SuggestionRecord {
  id: string;
  businessName: string;
  address: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  phone: string | null;
  primaryCategory: string | null;
  submitterEmail: string | null;
  submitterIp: string | null;
  submitterComment: string | null;
  sourcePage: string | null;
  /** Submitter opted in to being contacted about the suggestion. */
  contactConsent?: boolean;
  status: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  seedId: string | null;
  // Prospect-queue back-link (queue entry's business_snapshot->>'suggestion_id').
  queueEntryId?: string | null;
  queueEntryStatus?: string | null;
  queueCampaignId?: string | null;
  /** Terms/Privacy consent snapshot (migration 404) — carried into the
   *  seed's claim_activity on approve. */
  legalAcceptance?: Record<string, any> | null;
  /** Operator chain tag (migration 441) — on approve, the new seed gets a
   *  'distinct_chain' verdict against this target + joins its group. */
  linkToSeedId?: string | null;
  /** Submission group (migration 453) — sibling rows from one multi-location
   *  submission, or same-email submissions associated on intake. The queue's
   *  "Approve as chain" cluster key. */
  submissionGroup?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface DuplicateMatch {
  id: string;
  businessName: string;
  slug: string | null;
  city: string | null;
  state: string | null;
  isPublished: boolean;
  seedStatus: string | null;
}

interface ListFilters {
  status?: string;
  city?: string;
  state?: string;
  primaryCategory?: string;
  limit?: number;
  offset?: number;
}

class DirectorySuggestionService {
  /**
   * Submit a public suggestion. Performs honeypot, rate, and duplicate checks.
   * Returns the created suggestion or the duplicate match that blocked it.
   */
  async createSuggestion(input: SuggestionInput, submitterIp?: string): Promise<{
    suggestion?: SuggestionRecord;
    siblings?: SuggestionRecord[];
    skippedDuplicates?: DuplicateMatch[];
    duplicate?: DuplicateMatch;
    error?: string;
    statusCode: number;
  }> {
    // Honeypot: if the hidden field is filled, treat as bot
    if (input.honeyPot && input.honeyPot.trim().length > 0) {
      return { error: 'suspected_bot', statusCode: 400 };
    }

    // Legal consent gate (migration 404) — the submitter accepts the
    // Terms/Privacy before the suggestion is recorded.
    const legalError = validateLegalAcceptance(input.legalAcceptance);
    if (legalError) {
      return { error: legalError.error, statusCode: legalError.error === 'legal_acceptance_version_mismatch' ? 409 : 400 };
    }

    const normalizedEmail = input.submitterEmail?.trim().toLowerCase() || null;
    const normalizedIp = this.normalizeIp(submitterIp);

    // Rate limits: 5 per hour per IP, 3 per hour per email — counted per
    // SUBMISSION, so a chain's multi-location payload uses one slot.
    const rateCheck = await this.checkRateLimits({ email: normalizedEmail, ip: normalizedIp });
    if (rateCheck.exceeded) {
      return { error: 'rate_limit_exceeded', statusCode: 429 };
    }

    // One submission may carry a chain's locations — every location becomes
    // a sibling row so the queue can approve them as a chain. A location
    // without its own name carries the chain's business name.
    const entries = [
      {
        businessName: input.businessName,
        address: input.address,
        city: input.city,
        state: input.state,
        zipCode: input.zipCode,
        phone: input.phone,
      },
      ...(input.additionalLocations ?? []).filter(
        (l) => l.businessName || l.address || l.city || l.state || l.zipCode || l.phone,
      ),
    ];

    // Deduplicate each location where city/state are provided (otherwise too
    // fuzzy). An already-listed location is skipped, not fatal — the rest of
    // the chain still lands. Everything duped = the old 409 behavior.
    const kept: Array<{
      businessName: string;
      address?: string;
      city?: string;
      state?: string;
      zipCode?: string;
      phone?: string;
    }> = [];
    const skippedDuplicates: DuplicateMatch[] = [];
    for (const entry of entries) {
      const name = (entry.businessName || input.businessName).trim();
      if (entry.city && entry.state) {
        const duplicate = await this.findDuplicate(name, entry.city, entry.state);
        if (duplicate) {
          skippedDuplicates.push(duplicate);
          continue;
        }
      }
      kept.push({ ...entry, businessName: name });
    }
    if (!kept.length) {
      return { duplicate: skippedDuplicates[0], statusCode: 409 };
    }

    // Same-submitter association (migration 453): pending suggestions from
    // this email share a submission_group — a returning chain keeps landing
    // in its own cluster. Reuse the existing group when one is stamped, and
    // backfill older rows that predate the column.
    let submissionGroup: string | null = null;
    let priorGroupIds: string[] = [];
    if (normalizedEmail) {
      const prior = await prisma.$queryRaw<{ id: string; submission_group: string | null }[]>`
        SELECT id, submission_group
        FROM directory_presence_suggestions
        WHERE lower(submitter_email) = lower(${normalizedEmail})
          AND status IN ('submitted', 'under_review')
      `;
      priorGroupIds = prior.map((p) => p.id);
      submissionGroup = prior.find((p) => p.submission_group)?.submission_group ?? null;
    }
    if (!submissionGroup && (kept.length > 1 || priorGroupIds.length > 0)) {
      submissionGroup = `dsg-${generateDirectoryPresenceSuggestionId()}`;
    }

    const legalJson = input.legalAcceptance
      ? JSON.stringify(buildLegalAcceptanceRecord(input.legalAcceptance, { ip: normalizedIp }))
      : null;

    const created: SuggestionRecord[] = [];
    for (const entry of kept) {
      const id = generateDirectoryPresenceSuggestionId();
      const result = await prisma.$queryRaw<SuggestionRecord[]>`
        INSERT INTO directory_presence_suggestions (
          id, business_name, address, city, state, zip_code, phone,
          primary_category, submitter_email, submitter_ip, submitter_comment, source_page,
          contact_consent, legal_acceptance, submission_group, status, created_at, updated_at
        ) VALUES (
          ${id},
          ${entry.businessName.trim()},
          ${entry.address?.trim() || null},
          ${entry.city?.trim() || null},
          ${entry.state?.trim() || null},
          ${entry.zipCode?.trim() || null},
          ${entry.phone?.trim() || null},
          ${input.primaryCategory?.trim() || null},
          ${normalizedEmail},
          ${normalizedIp},
          ${input.submitterComment?.trim() || null},
          ${input.sourcePage?.trim() || null},
          ${input.contactConsent === true},
          ${legalJson}::jsonb,
          ${submissionGroup},
          'submitted',
          NOW(),
          NOW()
        )
        RETURNING
          id, business_name as "businessName", address, city, state, zip_code as "zipCode",
          phone, primary_category as "primaryCategory", submitter_email as "submitterEmail",
          submitter_ip as "submitterIp", submitter_comment as "submitterComment",
          source_page as "sourcePage", contact_consent as "contactConsent",
          legal_acceptance as "legalAcceptance", status,
          reviewed_by as "reviewedBy", reviewed_at as "reviewedAt",
          seed_id as "seedId", link_to_seed_id as "linkToSeedId", submission_group as "submissionGroup",
          created_at as "createdAt", updated_at as "updatedAt"
      `;
      created.push(result[0]);
    }
    const suggestion = created[0];
    const siblings = created.slice(1);

    // Backfill the group onto earlier same-email rows that predate it — one
    // group per submitter keeps the queue cluster unambiguous.
    if (submissionGroup && priorGroupIds.length) {
      await prisma.$executeRaw`
        UPDATE directory_presence_suggestions
        SET submission_group = ${submissionGroup}, updated_at = NOW()
        WHERE id = ANY(${priorGroupIds}::text[])
          AND submission_group IS DISTINCT FROM ${submissionGroup}
      `;
    }

    logger.info('[DirectorySuggestionService] Public suggestion submitted', undefined, {
      suggestionId: suggestion.id,
      businessName: input.businessName,
      city: input.city,
      state: input.state,
      sourcePage: input.sourcePage,
      locations: created.length,
      submissionGroup,
      skippedDuplicates: skippedDuplicates.length || undefined,
    });

    // One intake ticket for the whole submission; each location still parks
    // its own queue entry (they are separate prospects to graduate).
    await this.notifyNewSuggestion(suggestion, created.length);
    for (const row of created) {
      await this.autoEnqueueSuggestion(row);
    }

    return { suggestion, siblings, skippedDuplicates: skippedDuplicates.length ? skippedDuplicates : undefined, statusCode: 201 };
  }

  /**
   * Park every accepted suggestion in the prospect queue's intake lane
   * (Migration 310) — a draft record the operator graduates (→ queued /
   * verify_then_outreach) or dismisses, instead of a dead-end CRM message.
   * The suggestion flips to 'under_review' once parked (the queue owns the
   * workflow; the intake ticket stays open until the operator decides).
   * Non-fatal: the suggestion row + ticket already exist, and the admin
   * Queue/Verify buttons remain as the manual fallback.
   */
  private async autoEnqueueSuggestion(suggestion: SuggestionRecord): Promise<void> {
    try {
      const result = await MarketingProspectQueueService.addToQueue({
        business_name: suggestion.businessName,
        title: suggestion.businessName,
        category: suggestion.primaryCategory ?? undefined,
        city: suggestion.city ?? undefined,
        state: suggestion.state ?? undefined,
        source_kind: 'public_suggestion',
        scope: 'business',
        note: `Public directory suggestion ${suggestion.id}${suggestion.sourcePage ? ` (source: ${suggestion.sourcePage})` : ''}${suggestion.submitterComment ? `\nSubmitter: ${suggestion.submitterComment}` : ''}`,
        business_snapshot: {
          suggestion_id: suggestion.id,
          contact_consent: suggestion.contactConsent === true,
          phone: suggestion.phone ?? undefined,
          // Submitter email is only an outreach route when they opted in.
          email: suggestion.contactConsent ? suggestion.submitterEmail ?? undefined : undefined,
          submitter_email: suggestion.submitterEmail ?? undefined,
          address: suggestion.address ?? undefined,
          address_city: suggestion.city ?? undefined,
          address_state: suggestion.state ?? undefined,
          address_zip: suggestion.zipCode ?? undefined,
        },
        initial_status: 'intake',
      });

      if (result.kind === 'campaign_exists') {
        // Already in the pipeline — leave the suggestion 'submitted' so an
        // operator can Dup/reject it by hand.
        logger.info('[DirectorySuggestionService] Auto-enqueue skipped — campaign exists', undefined, {
          suggestionId: suggestion.id,
          campaignId: result.campaignId,
        });
        return;
      }

      await prisma.$executeRaw`
        UPDATE directory_presence_suggestions
        SET status = 'under_review',
            reviewed_by = COALESCE(reviewed_by, 'system'),
            reviewed_at = COALESCE(reviewed_at, NOW()),
            updated_at = NOW()
        WHERE id = ${suggestion.id}
          AND status = 'submitted'
      `;
    } catch (err) {
      logger.error('[DirectorySuggestionService] Auto-enqueue failed (non-fatal)', undefined, {
        error: (err as Error).message,
        suggestionId: suggestion.id,
      });
    }
  }

  /**
   * File a Requests-Hub ticket for the operator (Requests Hub SOP —
   * public-surface intake → platform-scope crm_support_tickets, see
   * AGENTS.md). Non-fatal: the suggestion row is already persisted.
   */
  private async notifyNewSuggestion(suggestion: SuggestionRecord, locationCount = 1): Promise<void> {
    try {
      const location = [suggestion.city, suggestion.state].filter(Boolean).join(', ');
      const ticket = await CrmTicketService.getInstance().create({
        project_id: PLATFORM_CRM_PROJECT_ID,
        title: `Directory suggestion: ${suggestion.businessName}${location ? ` (${location})` : ''}${locationCount > 1 ? ` +${locationCount - 1} more` : ''}`,
        description: `A visitor suggested a missing business for the directory.

Business: ${suggestion.businessName}
Address: ${[suggestion.address, location, suggestion.zipCode].filter(Boolean).join(', ') || '—'}
Phone: ${suggestion.phone || '—'}
Category: ${suggestion.primaryCategory || '—'}
Submitter email: ${suggestion.submitterEmail || '—'}
OK to contact submitter: ${suggestion.contactConsent ? 'YES' : 'no — fire-and-forget'}
Comment: ${suggestion.submitterComment || '—'}
Locations in this submission: ${locationCount}${locationCount > 1 ? ' (sibling suggestions created for each — approve as chain)' : ''}
Source: ${describeSourcePage(suggestion.sourcePage)}

Review at Settings → Directory → Suggestions.`,
        priority: 'medium',
        category: 'directory_suggestion',
        inquiry_id: suggestion.id,
      });

      await CrmTicketMessageService.getInstance().create({
        ticket_id: ticket.id,
        author_id: 'system',
        author_type: 'platform',
        author_name: 'Directory Intake',
        content_blocks: {
          version: '1',
          blocks: [
            { type: 'paragraph', text: `${suggestion.businessName}${location ? ` (${location})` : ''} was suggested for the directory.` },
            { type: 'button', label: 'Review in Suggestions queue', url: '/settings/admin/directory/suggestions', variant: 'primary' },
          ],
        },
      });
    } catch (err) {
      logger.error('[DirectorySuggestionService] CRM ticket create failed (non-fatal)', undefined, {
        error: (err as Error).message,
        suggestionId: suggestion.id,
      });
    }
  }

  /**
   * Resolve the suggestion's intake ticket once an operator decides
   * (approve / under_review / rejected / duplicate) — keeps the Requests
   * Hub self-cleaning.
   */
  private async resolveIntakeTicket(suggestionId: string): Promise<void> {
    try {
      await prisma.$executeRaw`
        UPDATE crm_support_tickets
        SET status = 'resolved', resolved_at = now(), updated_at = now()
        WHERE project_id = ${PLATFORM_CRM_PROJECT_ID}
          AND inquiry_id = ${suggestionId}
          AND category = 'directory_suggestion'
          AND status IN ('open', 'in_progress', 'waiting')
      `;
    } catch (err) {
      logger.error('[DirectorySuggestionService] CRM ticket resolve failed (non-fatal)', undefined, {
        error: (err as Error).message,
        suggestionId,
      });
    }
  }

  /**
   * List suggestions for the admin queue with optional filters and pagination.
   */
  async listSuggestions(filters: ListFilters = {}): Promise<{
    suggestions: SuggestionRecord[];
    total: number;
  }> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    if (filters.status) {
      conditions.push(`s.status = $${paramIdx++}`);
      params.push(filters.status);
    }
    if (filters.city) {
      conditions.push(`s.city ILIKE $${paramIdx++}`);
      params.push(`%${filters.city}%`);
    }
    if (filters.state) {
      conditions.push(`s.state ILIKE $${paramIdx++}`);
      params.push(`%${filters.state}%`);
    }
    if (filters.primaryCategory) {
      conditions.push(`s.primary_category ILIKE $${paramIdx++}`);
      params.push(`%${filters.primaryCategory}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countQuery = `SELECT COUNT(*) as total FROM directory_presence_suggestions s ${whereClause}`;
    const limit = Math.min(100, Math.max(1, filters.limit || 50));
    const offset = Math.max(0, filters.offset || 0);
    const countResult = await prisma.$queryRawUnsafe<{ total: number }[]>(countQuery, ...params);
    const total = parseInt(String(countResult[0]?.total || 0), 10);

    // Lateral join surfaces the prospect-queue entry a suggestion was parked
    // in (business_snapshot->>'suggestion_id' back-link) so the queue row can
    // render "in queue (status)" instead of offering Queue/Verify again.
    const dataQuery = `
      SELECT
        s.id, s.business_name as "businessName", s.address, s.city, s.state, s.zip_code as "zipCode",
        s.phone, s.primary_category as "primaryCategory", s.submitter_email as "submitterEmail",
        s.submitter_ip as "submitterIp", s.submitter_comment as "submitterComment",
        s.source_page as "sourcePage", s.contact_consent as "contactConsent",
        s.legal_acceptance as "legalAcceptance", s.status,
        s.reviewed_by as "reviewedBy",
        s.reviewed_at as "reviewedAt", s.seed_id as "seedId", s.link_to_seed_id as "linkToSeedId",
        s.submission_group as "submissionGroup", s.created_at as "createdAt", s.updated_at as "updatedAt",
        q.id as "queueEntryId", q.status as "queueEntryStatus", q.processed_campaign_id as "queueCampaignId"
      FROM directory_presence_suggestions s
      LEFT JOIN LATERAL (
        SELECT id, status, processed_campaign_id, created_at FROM mkt_prospect_queue q
        WHERE q.business_snapshot->>'suggestion_id' = s.id
        ORDER BY q.created_at DESC
        LIMIT 1
      ) q ON true
      ${whereClause}
      ORDER BY s.created_at DESC
      LIMIT $${paramIdx++} OFFSET $${paramIdx++}
    `;
    params.push(limit, offset);

    const suggestions = await prisma.$queryRawUnsafe<SuggestionRecord[]>(dataQuery, ...params);

    return { suggestions, total };
  }

  /**
   * Get a single suggestion by ID.
   */
  async getSuggestion(id: string): Promise<SuggestionRecord | null> {
    const result = await prisma.$queryRaw<SuggestionRecord[]>`
      SELECT
        id, business_name as "businessName", address, city, state, zip_code as "zipCode",
        phone, primary_category as "primaryCategory", submitter_email as "submitterEmail",
        submitter_ip as "submitterIp", submitter_comment as "submitterComment",
        source_page as "sourcePage", contact_consent as "contactConsent",
        legal_acceptance as "legalAcceptance", status, reviewed_by as "reviewedBy",
        reviewed_at as "reviewedAt", seed_id as "seedId", link_to_seed_id as "linkToSeedId",
        submission_group as "submissionGroup", created_at as "createdAt", updated_at as "updatedAt"
      FROM directory_presence_suggestions
      WHERE id = ${id}
      LIMIT 1
    `;
    return result[0] || null;
  }

  /**
   * Shared seed-create + suggestion-mark block for approve() and
   * approveAsChain(). Creates the seed from the suggestion and stamps the
   * suggestion row approved — does NOT mint or email (callers pick the
   * invite path).
   */
  private async createSeedForSuggestion(
    suggestion: SuggestionRecord,
    actorId: string,
  ): Promise<any> {
    const seedInput: CreateSeedInput = {
      businessName: suggestion.businessName.trim(),
      address: suggestion.address?.trim() || '',
      city: suggestion.city?.trim() || '',
      state: suggestion.state?.trim() || '',
      zipCode: suggestion.zipCode?.trim() || undefined,
      phone: suggestion.phone?.trim() || undefined,
      primaryCategory: suggestion.primaryCategory?.trim() || 'Local Business',
      seedBatch: 'public_suggestion',
      identityConfidence: 'medium',
      categoryFit: 'probable',
      notes: suggestion.submitterComment?.trim() || undefined,
      ownerEmail: suggestion.contactConsent ? suggestion.submitterEmail?.trim().toLowerCase() : undefined,
      listingOrigin: 'public_suggestion',
      publicDisclaimer: 'Suggested by a visitor. Owner may claim and verify this listing.',
      provenance: this.buildProvenance(suggestion),
      // Claim-activity history (migration 404): the suggestion's legal
      // acceptance rides into the seed's history — submitted at the original
      // timestamp, approved now by the operator.
      claimActivity: [
        {
          event: 'public_suggestion.submitted',
          actor: suggestion.submitterEmail ?? null,
          actorType: 'user',
          details: {
            suggestionId: suggestion.id,
            legalAcceptance: suggestion.legalAcceptance ?? null,
            contactConsent: suggestion.contactConsent === true,
          },
          at: suggestion.createdAt,
        },
        {
          event: 'public_suggestion.approved',
          actor: actorId,
          actorType: 'user',
          details: { suggestionId: suggestion.id },
        },
      ],
    };

    const seed = await DirectoryPresenceSeedService.createSeed(seedInput, {
      actorType: 'user',
      actorId,
    });

    await prisma.$executeRaw`
      UPDATE directory_presence_suggestions
      SET
        status = 'approved',
        reviewed_by = ${actorId},
        reviewed_at = NOW(),
        seed_id = ${seed.id},
        updated_at = NOW()
      WHERE id = ${suggestion.id}
    `;

    // Lineage: if this suggestion was parked in the prospect queue, stamp the
    // queue entry with the minted seed so the funnel reads suggestion → queue
    // → campaign → seed.
    await prisma.$executeRaw`
      UPDATE mkt_prospect_queue
      SET seed_id = ${seed.id}, updated_at = now()
      WHERE business_snapshot->>'suggestion_id' = ${suggestion.id}
        AND seed_id IS NULL
    `;

    // Operator chain tag (migration 441): the suggestion was pointed at an
    // existing seed — link the new seed into that group the same gesture
    // spawnSeed uses, BEFORE any invite fires downstream of this call.
    if (suggestion.linkToSeedId && suggestion.linkToSeedId !== seed.id) {
      try {
        const { default: ProvingGroundDedupService } = await import('./ProvingGroundDedupService');
        const { default: DirectoryChainService } = await import('./DirectoryChainService');
        try {
          await ProvingGroundDedupService.recordVerdict(
            {
              seedIds: [suggestion.linkToSeedId, seed.id],
              matchKey: 'name_city',
              verdict: 'distinct_chain',
              rationale: `Chain tag: suggestion ${suggestion.id} → seed ${suggestion.linkToSeedId}`,
            },
            { userId: actorId, actorType: 'user' } as any,
          );
        } catch (verdictErr: any) {
          logger.warn('createSeedForSuggestion: chain-tag verdict failed (link still attempted)', undefined, {
            suggestionId: suggestion.id,
            seedId: seed.id,
            error: { name: verdictErr?.name || 'Error', message: verdictErr?.message || String(verdictErr) },
          });
        }
        const chainGroup = await DirectoryChainService.linkFromVerdict({
          seedIds: [suggestion.linkToSeedId, seed.id],
          resolvedBy: actorId,
        });
        (seed as any).chainGroup = chainGroup;
      } catch (linkErr: any) {
        logger.warn('createSeedForSuggestion: chain-tag link failed', undefined, {
          suggestionId: suggestion.id,
          seedId: seed.id,
          targetSeedId: suggestion.linkToSeedId,
          error: { name: linkErr?.name || 'Error', message: linkErr?.message || String(linkErr) },
        });
      }
    }

    await this.resolveIntakeTicket(suggestion.id);

    return seed;
  }

  /**
   * Operator chain tag (migration 441) — point a pending suggestion at an
   * existing seed. Consumed by createSeedForSuggestion: the minted seed is
   * verdicted + linked into the target's chain group before the invite
   * fires. Pass null to clear.
   */
  async setChainTag(
    id: string,
    seedId: string | null,
    actorId: string,
  ): Promise<{ success: boolean; error?: string }> {
    const rows = await prisma.$queryRaw<{ status: string; seed_id: string | null }[]>`
      SELECT status, seed_id FROM directory_presence_suggestions WHERE id = ${id} LIMIT 1
    `;
    const suggestion = rows[0];
    if (!suggestion) return { success: false, error: 'suggestion_not_found' };
    if (suggestion.status !== 'submitted' && suggestion.status !== 'under_review') {
      return { success: false, error: 'suggestion_not_pending' };
    }
    if (seedId) {
      const target = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM directory_presence_seeds WHERE id = ${seedId} AND status IS DISTINCT FROM 'suppressed' LIMIT 1
      `;
      if (!target[0]) return { success: false, error: 'target_seed_not_found' };
    }
    await prisma.$executeRaw`
      UPDATE directory_presence_suggestions
      SET link_to_seed_id = ${seedId}, updated_at = now()
      WHERE id = ${id}
    `;
    audit({
      actor: actorId,
      actorType: 'user',
      action: 'directory_presence_suggestion.chain_tag',
      payload: { suggestionId: id, linkToSeedId: seedId },
    });
    return { success: true };
  }

  /**
   * Approve a public suggestion: convert it into a published directory seed,
   * mint a claim token, and email the submitter the claim link.
   */
  async approve(
    id: string,
    actorId: string,
  ): Promise<{
    suggestion: SuggestionRecord;
    seed: any;
    token: string | null;
    expiresAt: Date | null;
    claimUrl: string | null;
    alreadyApproved?: boolean;
  } | null> {
    const suggestion = await this.getSuggestion(id);
    if (!suggestion) return null;

    // Idempotent re-approve — a converted suggestion keeps its seed; hand
    // back the live claim link instead of minting a second listing for the
    // same storefront (a retried approve used to create a duplicate).
    if (suggestion.status === 'approved' && suggestion.seedId) {
      const live = await prisma.$queryRaw<any[]>`
        SELECT token, short_code, expires_at FROM directory_claim_tokens
        WHERE seed_id = ${suggestion.seedId} AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1
      `;
      const t = live[0];
      const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
      return {
        suggestion,
        seed: { id: suggestion.seedId },
        token: t?.token ?? null,
        expiresAt: t?.expires_at ?? null,
        claimUrl: t
          ? t.short_code
            ? `${baseUrl}/c/${t.short_code}`
            : `${baseUrl}/place/claim/${t.token}`
          : null,
        alreadyApproved: true,
      };
    }

    const seed = await this.createSeedForSuggestion(suggestion, actorId);

    const { token, expiresAt, claimUrl } = await DirectoryPresenceSeedService.approveAndInvite(seed.id, {
      actorType: 'user',
      actorId,
    });

    logger.info('[DirectorySuggestionService] Approved and invited', undefined, {
      suggestionId: id,
      seedId: seed.id,
      token,
    });

    const updated = await this.getSuggestion(id);
    return updated ? { suggestion: updated, seed, token, expiresAt, claimUrl } : null;
  }

  /**
   * §7.3 — "Approve as chain" on a same-submitter cluster. One operator
   * gesture: create + publish every suggestion's seed, record the
   * distinct_chain verdict, linkFromVerdict — THEN the grouped invite fires
   * (tokens minted with §7.2 relaxed-verification flags, one email to the
   * shared bound_email). The association must exist BEFORE any invite goes
   * out — approving one-at-a-time sends N per-seed emails.
   */
  async approveAsChain(
    ids: string[],
    actorId: string,
  ): Promise<{
    approved: Array<{ suggestionId: string; seedId: string }>;
    linked: Array<{ suggestionId: string; seedId: string; folded: boolean }>;
    failed: Array<{ suggestionId: string; error: string }>;
    chainGroup: any;
    groupedInvite: { sent: boolean; emailedTo?: string; memberCount?: number };
    guidance: string[];
  }> {
    const ctx = { actorType: 'user', actorId } as any;
    const seeds: Array<{ id: string }> = [];
    const seenSeedIds = new Set<string>();
    const foldSeed = (seedId: string) => {
      if (!seenSeedIds.has(seedId)) {
        seenSeedIds.add(seedId);
        seeds.push({ id: seedId });
      }
    };
    const approved: Array<{ suggestionId: string; seedId: string }> = [];
    const linked: Array<{ suggestionId: string; seedId: string; folded: boolean }> = [];
    const failed: Array<{ suggestionId: string; error: string }> = [];
    const guidance: string[] = [];

    // Load the cluster first — a shared submitter email is the same-owner
    // signal (§7.2's shared bound_email) that lets the gesture fold
    // already-seeded storefronts into the association.
    const suggestions: SuggestionRecord[] = [];
    for (const id of ids) {
      const suggestion = await this.getSuggestion(id);
      if (suggestion) suggestions.push(suggestion);
      else failed.push({ suggestionId: id, error: 'not_found' });
    }
    const emails = new Set(
      suggestions.map((s) => (s.submitterEmail || '').trim().toLowerCase()).filter(Boolean),
    );
    const sharedEmail = suggestions.length > 0 && emails.size === 1 ? [...emails][0] : null;

    const clusterNames = [...new Set(suggestions.map((s) => s.businessName.trim().toLowerCase()))];
    const norm = (v: string | null | undefined) => (v || '').trim().toLowerCase();

    // Already-listed storefronts — any live seed carrying a cluster business
    // name. Seeds bound to the shared submitter email are the same owner's
    // storefronts: fold them into the association + grouped invite. A
    // name+city match under a DIFFERENT owner still resolves the suggestion
    // as a duplicate (never mint a second listing), but stays OUT of the
    // group — folding it would break the shared bound_email invariant the
    // grouped invite depends on.
    const liveSeeds = clusterNames.length
      ? await prisma.$queryRaw<
          Array<{
            id: string;
            businessName: string;
            city: string | null;
            zipCode: string | null;
            address: string | null;
            ownerEmail: string | null;
          }>
        >`
          SELECT dps.id, COALESCE(dl.business_name, '') AS "businessName",
                 dps.city, dl.zip_code AS "zipCode", dl.address,
                 dps.owner_email AS "ownerEmail"
          FROM directory_presence_seeds dps
          LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
          WHERE dps.status IN ('published', 'invited')
            AND lower(dl.business_name) = ANY(${clusterNames}::text[])
        `
      : [];
    const ownerSeeds = liveSeeds.filter((r) => sharedEmail && norm(r.ownerEmail) === sharedEmail);
    const otherSeeds = liveSeeds.filter((r) => !ownerSeeds.includes(r));

    for (const suggestion of suggestions) {
      try {
        if (suggestion.status === 'approved' && suggestion.seedId) {
          // Already approved earlier — fold its seed into the association.
          foldSeed(suggestion.seedId);
          approved.push({ suggestionId: suggestion.id, seedId: suggestion.seedId });
          continue;
        }
        if (suggestion.status !== 'submitted' && suggestion.status !== 'under_review') {
          failed.push({ suggestionId: suggestion.id, error: `not_pending:${suggestion.status}` });
          continue;
        }
        // Storefront identity — under the SAME owner email a matching street
        // address or a matching name+locality is confidently the same
        // storefront (the owner is asserting their own locations). Under a
        // DIFFERENT owner, require the name plus a locality/address factor.
        const nameEq = (o: (typeof liveSeeds)[number]) => norm(o.businessName) === norm(suggestion.businessName);
        const cityEq = (o: (typeof liveSeeds)[number]) => !!norm(o.city) && norm(o.city) === norm(suggestion.city);
        const zipEq = (o: (typeof liveSeeds)[number]) => {
          const a = (o.zipCode || '').replace(/[^0-9]/g, '').slice(0, 5);
          const b = (suggestion.zipCode || '').replace(/[^0-9]/g, '').slice(0, 5);
          return !!a && a === b;
        };
        const addrEq = (o: (typeof liveSeeds)[number]) => {
          const a = (o.address || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          const b = (suggestion.address || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          return a.length > 5 && a === b;
        };
        const canonical =
          ownerSeeds.find((o) => addrEq(o) || (nameEq(o) && (cityEq(o) || zipEq(o)))) ??
          otherSeeds.find((o) => nameEq(o) && (cityEq(o) || zipEq(o) || addrEq(o)));
        if (canonical) {
          const sameOwner = ownerSeeds.includes(canonical);
          await this.updateStatus(suggestion.id, 'duplicate', actorId, canonical.id);
          await prisma.$executeRaw`
            UPDATE mkt_prospect_queue
            SET seed_id = ${canonical.id}, updated_at = now()
            WHERE business_snapshot->>'suggestion_id' = ${suggestion.id}
              AND seed_id IS NULL
          `;
          const place = `${suggestion.businessName} (${suggestion.city || 'unknown city'})`;
          if (sameOwner) {
            // Same storefront under the same owner email — fold the real
            // listing into the group so the grouped invite covers it.
            foldSeed(canonical.id);
            guidance.push(
              `${place} was already listed under the same owner — resolved as a duplicate; the existing listing's claim link rides the grouped invite.`,
            );
          } else {
            guidance.push(
              `${place} is already listed under a different owner — resolved as a duplicate but kept OUT of the chain group so the grouped invite still fires. Link it manually from the seed cockpit if it really is the same business.`,
            );
          }
          linked.push({ suggestionId: suggestion.id, seedId: canonical.id, folded: sameOwner });
          continue;
        }
        const seed = await this.createSeedForSuggestion(suggestion, actorId);
        // deferOwnerInvite — the publish-time evaluator would fire a
        // per-seed invite before the association exists; §7.3's ordering
        // promise is that the grouped send below is the first email out.
        await DirectoryPresenceSeedService.publishSeed(seed.id, ctx, { force: true, deferOwnerInvite: true });
        foldSeed(seed.id);
        approved.push({ suggestionId: suggestion.id, seedId: seed.id });
      } catch (err: any) {
        failed.push({ suggestionId: suggestion.id, error: err?.message || 'approve_failed' });
      }
    }

    // Association before invites — the only ordering that makes §7.2 work.
    let chainGroup: any = null;
    if (seeds.length >= 2) {
      const seedIds = seeds.map((s) => s.id);
      try {
        const { default: ProvingGroundDedupService } = await import('./ProvingGroundDedupService');
        await ProvingGroundDedupService.recordVerdict(
          {
            seedIds,
            matchKey: 'name_city',
            verdict: 'distinct_chain',
            rationale: 'Approve-as-chain: same-submitter suggestion cluster.',
          },
          { userId: actorId, actorType: 'user' } as any,
        );
      } catch (err: any) {
        logger.warn('approveAsChain: verdict record failed (link still attempted)', undefined, {
          seedIds,
          error: { name: err?.name || 'Error', message: err?.message || String(err) },
        });
      }
      const { default: DirectoryChainService } = await import('./DirectoryChainService');
      chainGroup = await DirectoryChainService.linkFromVerdict({ seedIds, resolvedBy: actorId });
    }

    // §7.1/§7.2 — the grouped send covers every unclaimed member when the
    // cluster shares a bound_email; otherwise per-seed mint (operator-
    // approval tokens for unbound seeds — no email to a non-consenting
    // submitter).
    let groupedInvite: { sent: boolean; emailedTo?: string; memberCount?: number } = { sent: false };
    if (seeds.length) {
      const grouped = await DirectoryPresenceSeedService.inviteSeedGroupAware(seeds[0].id, 90, ctx);
      if (grouped.grouped) {
        groupedInvite = {
          sent: !grouped.sendSuppressed,
          emailedTo: grouped.emailedTo ?? undefined,
          memberCount: grouped.minted.length,
        };
      } else {
        for (const seed of seeds) {
          try {
            await DirectoryPresenceSeedService.inviteSeed(seed.id, 90, ctx);
          } catch (err: any) {
            logger.warn('approveAsChain: per-seed mint failed (continuing)', undefined, {
              seedId: seed.id,
              error: { name: err?.name || 'Error', message: err?.message || String(err) },
            });
          }
        }
      }
    }

    if (seeds.length && !groupedInvite.sent) {
      guidance.push(
        'No grouped email went out — the group has no shared owner email. Claim links were minted per seed: send them from each seed page, or align owner emails on the group and re-invite.',
      );
    }

    logger.info('[DirectorySuggestionService] approveAsChain', undefined, {
      approved: approved.length,
      linked: linked.length,
      failed: failed.length,
      chainGroupId: chainGroup?.chainGroupId,
      groupedInviteSent: groupedInvite.sent,
    });
    return { approved, linked, failed, chainGroup, groupedInvite, guidance };
  }

  /**
   * Admin analytics for public suggestions and owner submissions.
   * Aggregates counts by status, source page, and day without PII.
   */
  async getAnalytics(): Promise<{
    suggestions: {
      total: number;
      byStatus: Record<string, number>;
      bySourcePage: { sourcePage: string | null; count: number }[];
      byDay: { day: string; count: number }[];
    };
    ownerSubmissions: {
      total: number;
      byStatus: Record<string, number>;
      byDay: { day: string; count: number }[];
    };
  }> {
    const totalSuggestions = await prisma.$queryRaw<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM directory_presence_suggestions
    `;
    const statusSuggestions = await prisma.$queryRaw<{ status: string; count: number }[]>`
      SELECT status, COUNT(*)::int AS count
      FROM directory_presence_suggestions
      GROUP BY status
    `;
    const sourceSuggestions = await prisma.$queryRaw<{ source_page: string | null; count: number }[]>`
      SELECT source_page, COUNT(*)::int AS count
      FROM directory_presence_suggestions
      GROUP BY source_page
      ORDER BY count DESC
      LIMIT 10
    `;
    const daySuggestions = await prisma.$queryRaw<{ day: string; count: number }[]>`
      SELECT DATE(created_at) AS day, COUNT(*)::int AS count
      FROM directory_presence_suggestions
      WHERE created_at > NOW() - INTERVAL '30 days'
      GROUP BY day
      ORDER BY day
    `;

    const totalOwners = await prisma.$queryRaw<{ total: number }[]>`
      SELECT COUNT(*)::int AS total FROM directory_presence_seeds WHERE seed_batch = 'owner-submitted'
    `;
    const statusOwners = await prisma.$queryRaw<{ status: string; count: number }[]>`
      SELECT status, COUNT(*)::int AS count
      FROM directory_presence_seeds
      WHERE seed_batch = 'owner-submitted'
      GROUP BY status
    `;
    const dayOwners = await prisma.$queryRaw<{ day: string; count: number }[]>`
      SELECT DATE(created_at) AS day, COUNT(*)::int AS count
      FROM directory_presence_seeds
      WHERE seed_batch = 'owner-submitted' AND created_at > NOW() - INTERVAL '30 days'
      GROUP BY day
      ORDER BY day
    `;

    return {
      suggestions: {
        total: totalSuggestions[0]?.total || 0,
        byStatus: statusSuggestions.reduce((acc, r) => ({ ...acc, [r.status]: r.count }), {}),
        bySourcePage: sourceSuggestions.map((r) => ({ sourcePage: r.source_page, count: r.count })),
        byDay: daySuggestions.map((r) => ({ day: r.day, count: r.count })),
      },
      ownerSubmissions: {
        total: totalOwners[0]?.total || 0,
        byStatus: statusOwners.reduce((acc, r) => ({ ...acc, [r.status]: r.count }), {}),
        byDay: dayOwners.map((r) => ({ day: r.day, count: r.count })),
      },
    };
  }

  private buildProvenance(suggestion: SuggestionRecord): CreateSeedInput['provenance'] {
    const submittedAt = new Date();
    return [
      { fieldKey: 'name', value: suggestion.businessName.trim(), sourceName: 'public_suggestion', accessedAt: submittedAt, confidence: 'medium' as const, showOnPublic: false },
      { fieldKey: 'address', value: suggestion.address?.trim() || undefined, sourceName: 'public_suggestion', accessedAt: submittedAt, confidence: 'medium' as const, showOnPublic: false },
      { fieldKey: 'phone', value: suggestion.phone?.trim() || undefined, sourceName: 'public_suggestion', accessedAt: submittedAt, confidence: 'medium' as const, showOnPublic: false },
      { fieldKey: 'primary_category', value: suggestion.primaryCategory?.trim() || undefined, sourceName: 'public_suggestion', accessedAt: submittedAt, confidence: 'medium' as const, showOnPublic: false },
    ];
  }

  /**
   * §7.4 — shared target resolution for the suggestion reply draft + send.
   * Resolves the seed the suggestion maps to (explicit → stored links →
   * exact name+city match), reuses or mints the claim token (the reply IS
   * the invite — minting at draft-time matches the announce draft), and
   * gathers the report hook, listing URL, pending same-submitter siblings,
   * and regulated covering copy the reply copy needs.
   */
  private async resolveSuggestionReplyTarget(
    suggestionId: string,
    inputSeedId: string | undefined,
    ctx: any,
  ): Promise<
    | {
        ok: true;
        suggestion: any;
        seed: any;
        seedId: string;
        claimUrl: string;
        reportUrl: string | null;
        listingUrl: string;
        pendingSiblings: Array<{ id: string; businessName: string; city: string | null }>;
        covering: { noteHtml: string; noteText: string; creditHtml: string; creditText: string } | null;
        expiresInDays: number;
      }
    | { ok: false; error: string; seedId?: string }
  > {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT s.id, s.business_name, s.city, s.status, s.submitter_email, s.contact_consent,
             s.seed_id, s.link_to_seed_id
      FROM directory_presence_suggestions s
      WHERE s.id = ${suggestionId} LIMIT 1
    `;
    const suggestion = rows[0];
    if (!suggestion) return { ok: false, error: 'suggestion_not_found' };
    if (!suggestion.submitter_email || suggestion.contact_consent !== true) {
      return { ok: false, error: 'no_consenting_email' };
    }

    // Resolve the target seed: explicit → stored links → name+city match
    // (unclaimed + publicly live only — the reply hands them a claim link).
    let seedId = inputSeedId || suggestion.seed_id || suggestion.link_to_seed_id || null;
    if (!seedId) {
      const match = await prisma.$queryRaw<any[]>`
        SELECT dps.id
        FROM directory_presence_seeds dps
        JOIN directory_listings_list dl ON dl.id = dps.listing_id
        WHERE lower(dl.business_name) = lower(${suggestion.business_name})
          AND lower(dps.city) = lower(${suggestion.city})
          AND dps.claimed_at IS NULL
          AND dps.status IN ('published', 'invited')
        ORDER BY CASE WHEN dps.status = 'published' THEN 0 ELSE 1 END, dps.created_at DESC
        LIMIT 1
      `;
      seedId = match[0]?.id || null;
    }
    if (!seedId) return { ok: false, error: 'no_matching_seed' };

    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT dps.id, dps.status, dps.claimed_at,
             dl.business_name, dl.slug, dl.city, dl.state,
             COALESCE(dl.primary_category, dps.category) AS category
      FROM directory_presence_seeds dps
      JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    const seed = seedRows[0];
    if (!seed) return { ok: false, error: 'seed_not_found' };
    if (seed.claimed_at) return { ok: false, seedId, error: 'seed_claimed' };
    if (!['published', 'invited'].includes(seed.status)) {
      return { ok: false, seedId, error: 'seed_not_live' };
    }

    const baseUrl = process.env.WEB_URL || process.env.NEXT_PUBLIC_WEB_URL || 'http://localhost:3000';
    const expiresInDays = 90;

    // Claim link — reuse a live token when one exists (grouped-invite reuse
    // idiom), else mint (inviteSeed flips published → invited).
    const live = await prisma.$queryRaw<any[]>`
      SELECT short_code, token FROM directory_claim_tokens
      WHERE seed_id = ${seedId} AND consumed_at IS NULL AND expires_at > now()
      ORDER BY created_at DESC LIMIT 1
    `;
    const claimShortCode = live[0]?.short_code
      || (await DirectoryPresenceSeedService.inviteSeed(seedId, expiresInDays, ctx)).shortCode;
    const claimToken = live[0]?.token;
    const claimUrl = claimShortCode ? `${baseUrl}/qe/${claimShortCode}` : `${baseUrl}/place/claim/${claimToken}`;

    // Report hook — tracked /re/ short URL keyed on the claim code when a
    // published report exists (grouped-invite idiom); seed-report fallback.
    let reportUrl: string | null = null;
    try {
      const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService');
      const published = await SeedIntelligenceReportService.getInstance().getLatestPublishedReport(seedId);
      if (published) reportUrl = claimShortCode ? `${baseUrl}/re/${claimShortCode}` : `${baseUrl}/seed-report/${seedId}`;
    } catch {
      reportUrl = null;
    }

    const listingUrl = seed.slug ? `${baseUrl}/place/${seed.slug}` : `${baseUrl}/directory`;

    // Pending siblings — other suggestions from the same submitter still in
    // the queue. Named in the reply so the owner knows the rest is coming.
    const siblings = await prisma.$queryRaw<any[]>`
      SELECT id, business_name, city
      FROM directory_presence_suggestions
      WHERE id <> ${suggestionId}
        AND lower(submitter_email) = lower(${suggestion.submitter_email})
        AND status IN ('submitted', 'under_review')
      ORDER BY created_at ASC
    `;
    const pendingSiblings = siblings.map((s: any) => ({ id: s.id, businessName: s.business_name, city: s.city }));

    // §7.1 covering copy — volunteered=true: the reply IS to their submission,
    // so the "you asked, we built" credit applies whenever a policy tag fires.
    const covering = await DirectoryPresenceSeedService.regulatedCoveringCopy([seed.category], true);

    return {
      ok: true,
      suggestion,
      seed,
      seedId,
      claimUrl,
      reportUrl,
      listingUrl,
      pendingSiblings,
      covering,
      expiresInDays,
    };
  }

  /**
   * §7.4 — the reply copy: deterministic template (subject + text + html)
   * plus the insertable fragments the reply compose modal's rail collects
   * (links, sibling acknowledgement, regulated covering copy, expiry note).
   */
  private composeSuggestionReplyCopy(parts: {
    businessName: string;
    location: string;
    listingUrl: string;
    claimUrl: string;
    reportUrl: string | null;
    pendingSiblings: Array<{ id: string; businessName: string; city: string | null }>;
    covering: { noteHtml: string; noteText: string; creditHtml: string; creditText: string } | null;
    expiresInDays: number;
  }): {
    subject: string;
    text: string;
    html: string;
    fragments: Array<{ key: string; label: string; text: string }>;
  } {
    const { businessName, location, listingUrl, claimUrl, reportUrl, pendingSiblings, covering, expiresInDays } = parts;
    const siblingNames = pendingSiblings
      .map((s) => `${s.businessName}${s.city ? ` in ${s.city}` : ''}`)
      .join(' and ');
    const siblingHtml = pendingSiblings.length
      ? `<p>You also suggested <strong>${siblingNames}</strong> — ${pendingSiblings.length === 1 ? "it's" : "they're"} in review, and we'll reply with the link as soon as ${pendingSiblings.length === 1 ? "it's" : "they're"} live.</p>`
      : '';
    const siblingText = pendingSiblings.length
      ? `\n\nYou also suggested ${siblingNames} — in review; we'll reply with the link as soon as it's live.`
      : '';

    const subject = `Your ${businessName} suggestion is live on VisibleShelf`;
    const html = `
      <h1>Your suggestion is listed</h1>
      <p>Thanks for suggesting <strong>${businessName}</strong>${location ? ` in ${location}` : ''} — it's already listed on VisibleShelf:</p>
      <p><a href="${listingUrl}">${listingUrl}</a></p>
      <p>Is this your business? Claim the listing to manage it and see everything we found:</p>
      <p><a href="${claimUrl}" style="padding: 12px 24px; background: #2563eb; color: white; text-decoration: none; border-radius: 6px; display: inline-block;">Claim my listing</a></p>
      ${reportUrl ? `<p>We also put together a free visibility report on what we found — preview it here: <a href="${reportUrl}">${reportUrl}</a> (claiming unlocks the full report).</p>` : ''}
      ${siblingHtml}
      ${covering?.noteHtml ?? ''}
      ${covering?.creditHtml ?? ''}
      <p>Claiming is free and takes a few minutes — you pick your own web address, and the 5 free product slots put your items on the map where shoppers browse products. Your claim link expires in ${expiresInDays} days.</p>
      <p>If you didn't submit this suggestion, please ignore this email.</p>
    `;
    const text =
      `Thanks for suggesting ${businessName}${location ? ` in ${location}` : ''} — it's already listed on VisibleShelf:\n\n` +
      `Your listing: ${listingUrl}\n` +
      `Is this your business? Claim it to manage the listing and see everything we found:\n${claimUrl}\n` +
      (reportUrl ? `\nFree visibility report preview: ${reportUrl} (claiming unlocks the full report).\n` : '') +
      siblingText +
      `\n\n${covering ? `${covering.noteText}\n\n` : ''}${covering?.creditText ? `${covering.creditText}\n\n` : ''}` +
      `Claiming is free and takes a few minutes — you pick your own web address, and the 5 free product slots put your items on the map where shoppers browse products. Your claim link expires in ${expiresInDays} days.\n` +
      `If you didn't submit this suggestion, please ignore this email.`;

    const fragments: Array<{ key: string; label: string; text: string }> = [
      { key: 'listing_url', label: 'Listing link', text: `Your listing:\n  ${listingUrl}` },
      { key: 'claim_url', label: 'Claim link', text: `Claim your listing free:\n  ${claimUrl}` },
    ];
    if (reportUrl) {
      fragments.push({
        key: 'report_url',
        label: 'Report preview',
        text: `Free visibility report preview:\n  ${reportUrl} (claiming unlocks the full report).`,
      });
    }
    if (pendingSiblings.length) {
      fragments.push({
        key: 'siblings',
        label: 'Sibling suggestions',
        text: `You also suggested ${siblingNames} — in review; we'll reply with the link as soon as it's live.`,
      });
    }
    if (covering?.noteText) {
      fragments.push({ key: 'regulated_note', label: 'Category note', text: covering.noteText });
    }
    if (covering?.creditText) {
      fragments.push({ key: 'regulated_credit', label: 'Suggestion credit', text: covering.creditText });
    }
    fragments.push({
      key: 'expiry_note',
      label: 'Claim expiry',
      text: `Claiming is free and takes a few minutes. Your claim link expires in ${expiresInDays} days.`,
    });

    return { subject, text, html, fragments };
  }

  /**
   * §7.4 — operator-editable draft for the suggestion reply modal. Same
   * resolution as respondToSuggestion (seed → claim/report/listing links,
   * pending siblings, covering copy) but returns the composed copy instead
   * of sending — the operator reviews and edits before anything goes out.
   */
  async getSuggestionReplyDraft(
    suggestionId: string,
    input: { seedId?: string } = {},
    actorId?: string,
  ): Promise<{
    suggestionId: string;
    suggestionStatus?: string;
    submitterEmail?: string | null;
    seedId?: string;
    businessName?: string;
    city?: string | null;
    state?: string | null;
    category?: string | null;
    to?: string;
    subject?: string;
    body?: string;
    claimUrl?: string;
    reportUrl?: string | null;
    listingUrl?: string;
    pendingSiblings?: Array<{ id: string; businessName: string; city: string | null }>;
    fragments?: Array<{ key: string; label: string; text: string }>;
    error?: string;
  }> {
    const ctx = { actorType: 'user', actorId } as any;
    const resolved = await this.resolveSuggestionReplyTarget(suggestionId, input.seedId, ctx);
    if (!resolved.ok) {
      return { suggestionId, seedId: resolved.seedId, error: resolved.error };
    }
    const { suggestion, seed, seedId, claimUrl, reportUrl, listingUrl, pendingSiblings, covering, expiresInDays } = resolved;

    const location = [seed.city, seed.state].filter(Boolean).join(', ');
    const composed = this.composeSuggestionReplyCopy({
      businessName: seed.business_name,
      location,
      listingUrl,
      claimUrl,
      reportUrl,
      pendingSiblings,
      covering,
      expiresInDays,
    });

    return {
      suggestionId,
      suggestionStatus: suggestion.status,
      submitterEmail: suggestion.submitter_email,
      seedId,
      businessName: seed.business_name,
      city: seed.city,
      state: seed.state,
      category: seed.category,
      to: suggestion.submitter_email,
      subject: composed.subject,
      body: composed.text,
      claimUrl,
      reportUrl,
      listingUrl,
      pendingSiblings,
      fragments: composed.fragments,
    };
  }

  /**
   * §7.4 — suggestion reply. Answers a consenting submitter whose suggestion
   * already maps to a live seed: acknowledges the submission, shows the live
   * listing, and hands them the claim + report links in one send. Seed-base —
   * fires per ready seed rather than waiting for the whole suggested cluster;
   * pending sibling suggestions from the same submitter are named "in review".
   * The target resolves from an explicit seedId, the suggestion's stored links
   * (seed_id / link_to_seed_id), or an exact name+city match. When the
   * suggestion is still pending the same gesture records the link (chain-tag
   * equivalent) and resolves it 'duplicate' — already-listed resolution.
   *
   * Operator-editable: the reply compose modal posts back `to`/`subject`/
   * `body`; a custom body ships as paragraph HTML instead of the template.
   * `test: true` sends a `[TEST]` copy to the given address with no
   * bookkeeping — no link stamp, no verdict flip, no invite marker, no touch.
   */
  async respondToSuggestion(
    suggestionId: string,
    input: { seedId?: string; to?: string; subject?: string; body?: string; test?: boolean } = {},
    actorId?: string,
  ): Promise<{
    emailed: boolean;
    emailedTo?: string;
    seedId?: string;
    claimUrl?: string;
    reportUrl?: string | null;
    listingUrl?: string;
    pendingSiblings?: Array<{ id: string; businessName: string; city: string | null }>;
    test?: boolean;
    error?: string;
  }> {
    const ctx = { actorType: 'user', actorId } as any;
    const resolved = await this.resolveSuggestionReplyTarget(suggestionId, input.seedId, ctx);
    if (!resolved.ok) {
      return { emailed: false, seedId: resolved.seedId, error: resolved.error };
    }
    const { suggestion, seed, seedId, claimUrl, reportUrl, listingUrl, pendingSiblings, covering, expiresInDays } = resolved;

    const isTest = Boolean(input.test);
    const location = [seed.city, seed.state].filter(Boolean).join(', ');
    const composed = this.composeSuggestionReplyCopy({
      businessName: seed.business_name,
      location,
      listingUrl,
      claimUrl,
      reportUrl,
      pendingSiblings,
      covering,
      expiresInDays,
    });

    const customBody = input.body?.trim() || null;
    const baseSubject = input.subject?.trim() || composed.subject;
    const subject = isTest && !baseSubject.startsWith('[TEST]') ? `[TEST] ${baseSubject}` : baseSubject;
    const text = customBody || composed.text;
    const html = customBody ? suggestionReplyTextToHtml(customBody) : composed.html;
    const sendTo = (input.to || suggestion.submitter_email).trim();

    try {
      const { unifiedConfig } = await import('../config/unifiedConfig');
      const { emailService } = await import('./email-service');
      const result = await emailService.sendEmail({
        to: sendTo,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Claims',
        replyTo: unifiedConfig.emailReplyTo,
        subject,
        html,
        text,
      });
      if (result && result.success === false) {
        throw new Error(result.error || 'provider_failed');
      }
    } catch (err) {
      logger.error('[DirectorySuggestionService] respondToSuggestion send failed', undefined, {
        suggestionId,
        seedId,
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return { emailed: false, seedId, error: 'send_failed' };
    }

    // Test sends skip all bookkeeping — nothing resolves and the seed's
    // invite markers stay untouched until the live send.
    if (isTest) {
      return {
        emailed: true,
        emailedTo: sendTo,
        seedId,
        claimUrl,
        reportUrl,
        listingUrl,
        pendingSiblings,
        test: true,
      };
    }

    // Bookkeeping — record the link when pending, stamp the seed's one-shot
    // invite pair (the reply IS the invite), log the touch for the thread,
    // and resolve the suggestion 'duplicate' (already-listed).
    if (['submitted', 'under_review'].includes(suggestion.status)) {
      await prisma.$executeRaw`
        UPDATE directory_presence_suggestions
        SET link_to_seed_id = ${seedId}, updated_at = now()
        WHERE id = ${suggestionId} AND link_to_seed_id IS NULL
      `;
      await this.updateStatus(suggestionId, 'duplicate', actorId || 'system');
    }
    await prisma.$executeRaw`
      UPDATE directory_presence_seeds
      SET invite_email_sent_at = COALESCE(invite_email_sent_at, now()),
          invite_email_sent_to = COALESCE(invite_email_sent_to, ${sendTo}),
          updated_at = now()
      WHERE id = ${seedId}
    `;
    try {
      await DirectoryPresenceSeedService.addOutreachTouch(seedId, {
        channel: 'email',
        outcome: 'connected',
        notes:
          `Suggestion reply sent — acknowledged the suggestion is listed; delivered claim link` +
          `${reportUrl ? ' + report preview' : ''}` +
          `${pendingSiblings.length ? `; named ${pendingSiblings.length} pending sibling suggestion${pendingSiblings.length > 1 ? 's' : ''} in review` : ''}` +
          `${customBody ? ' (operator-edited copy)' : ''}.`,
        metadata: { trigger: 'suggestion_respond', suggestionId, claimUrl, reportUrl, listingUrl, edited: !!customBody, message_snapshot: customBody || undefined },
      }, ctx);
    } catch (err) {
      logger.warn('[DirectorySuggestionService] respondToSuggestion touch log failed (non-fatal)', undefined, {
        seedId,
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
    }

    audit({
      actor: actorId,
      actorType: 'user',
      action: 'directory_presence_suggestion.response_sent',
      payload: { suggestionId, seedId, emailedTo: sendTo, pendingSiblings: pendingSiblings.length },
    });
    logger.info('[DirectorySuggestionService] suggestion reply sent', undefined, {
      suggestionId,
      seedId,
      emailedTo: sendTo,
    });

    return {
      emailed: true,
      emailedTo: sendTo,
      seedId,
      claimUrl,
      reportUrl,
      listingUrl,
      pendingSiblings,
    };
  }

  /**
   * Update the status of a suggestion (operator review action).
   * Allowed status values: submitted, under_review, approved, rejected, duplicate.
   * Note: use approve() to convert an approved suggestion into a seed.
   */
  async updateStatus(
    id: string,
    status: 'submitted' | 'under_review' | 'approved' | 'rejected' | 'duplicate',
    actorId: string,
    seedId?: string,
  ): Promise<SuggestionRecord | null> {
    const result = await prisma.$queryRaw<SuggestionRecord[]>`
      UPDATE directory_presence_suggestions
      SET
        status = ${status},
        reviewed_by = ${actorId},
        reviewed_at = NOW(),
        seed_id = ${seedId || null},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING
        id, business_name as "businessName", address, city, state, zip_code as "zipCode",
        phone, primary_category as "primaryCategory", submitter_email as "submitterEmail",
        submitter_ip as "submitterIp", submitter_comment as "submitterComment",
        source_page as "sourcePage", contact_consent as "contactConsent", status, reviewed_by as "reviewedBy",
        reviewed_at as "reviewedAt", seed_id as "seedId", link_to_seed_id as "linkToSeedId",
        submission_group as "submissionGroup", created_at as "createdAt", updated_at as "updatedAt"
    `;
    // Any status other than 'submitted' is an operator decision.
    if (status !== 'submitted') await this.resolveIntakeTicket(id);
    return result[0] || null;
  }

  /**
   * Check for an existing directory listing or presence seed with the same
   * business name in the same city/state. Returns the first matching public listing.
   */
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
        AND (
          LOWER(dll.city) = LOWER(${city.trim()})
          OR LOWER(dps.city) = LOWER(${city.trim()})
        )
        AND (
          LOWER(dll.state) = LOWER(${state.trim()})
          OR LOWER(dps.state) = LOWER(${state.trim()})
        )
      LIMIT 1
    `;

    return result[0] || null;
  }

  /**
   * Enforce rate limits: 5 submissions per hour per IP, 3 per hour per email.
   */
  private async checkRateLimits({
    email,
    ip,
  }: {
    email: string | null;
    ip: string | null;
  }): Promise<{ exceeded: boolean; reason?: string }> {
    const conditions: string[] = [];
    const params: any[] = [];
    let paramIdx = 1;

    if (email) {
      conditions.push(`(submitter_email = $${paramIdx++} AND created_at > NOW() - INTERVAL '1 hour')`);
      params.push(email);
    }
    if (ip) {
      conditions.push(`(submitter_ip = $${paramIdx++} AND created_at > NOW() - INTERVAL '1 hour')`);
      params.push(ip);
    }

    if (conditions.length === 0) {
      return { exceeded: false };
    }

    const query = `
      SELECT
        COUNT(*) FILTER (WHERE ${conditions.join(' OR ')}) AS total,
        COUNT(*) FILTER (WHERE submitter_email = $${paramIdx} AND created_at > NOW() - INTERVAL '1 hour') AS email_count
      FROM directory_presence_suggestions
    `;
    if (email) params.push(email);

    const result = await prisma.$queryRawUnsafe<{
      total: number;
      email_count: number;
    }[]>(query, ...params);

    const row = result[0];
    const ipCount = (parseInt(String(row?.total || 0), 10) || 0) - (parseInt(String(row?.email_count || 0), 10) || 0);
    const emailCount = parseInt(String(row?.email_count || 0), 10) || 0;

    if (emailCount >= 3) return { exceeded: true, reason: 'email_rate_limit' };
    if (ipCount >= 5) return { exceeded: true, reason: 'ip_rate_limit' };

    return { exceeded: false };
  }

  private normalizeIp(ip?: string): string | null {
    if (!ip) return null;
    const cleaned = ip.split(',')[0].trim();
    return cleaned.length <= 64 ? cleaned : null;
  }
}

export default new DirectorySuggestionService();
