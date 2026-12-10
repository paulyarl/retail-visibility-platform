/**
 * SignalCaptureService — running inventory write path (migration 384)
 *
 * Captured automatically at audit import (best-effort hook in
 * MarketingAuditService.createAudit). One row per (campaign_id, signal_code):
 *
 *   - new signal       → insert (first_seen_at = last_seen_at = now)
 *   - re-detected      → touch last_seen_at / last_audit_id / audit_count,
 *                        refresh evidence; stale rows flip back to open
 *   - no longer seen   → status 'stale' (never deleted)
 *
 * Capture uses UNION semantics, deviating deliberately from triage's strict
 * precedence: model-emitted detected_signals[] (INCLUDING INT_* codes, which
 * triage filters out per §S1 — capture is inventory, not verdict) unioned
 * with derived extraction for codes the analyst did not emit. Each row's
 * `source` records the lane. Triage is unchanged.
 *
 * Spec: docs/LocalBiz/SIGNAL_CAPTURE_INVENTORY_SPRINT_PLAN.md
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { randomUUID } from 'crypto';
import { deriveSignals } from './triage/signal-extractor';
import type { SignalCode } from './triage/signal-taxonomy';
import {
  collectSignalEvidence,
  resolveSubjectUrl,
  type AuthoredSignalEntry,
} from './triage/signal-evidence';

export interface CaptureForAuditArgs {
  campaignId: string;
  auditId: string;
  platform: string;
  auditData: any;
}

export interface CaptureResult {
  inserted: number;
  touched: number;
  staled: number;
  skipped: boolean;
}

/** Parse detected_signals entries (bare strings + contract objects) into a
 *  normalized map of code → authored entry (null for bare strings). INT_*
 *  codes are kept — capture is inventory, not triage. */
export function parseDetectedSignalEntries(auditData: any): Map<string, AuthoredSignalEntry | null> {
  const out = new Map<string, AuthoredSignalEntry | null>();
  const arr = (auditData as any)?.detected_signals;
  if (!Array.isArray(arr)) return out;
  for (const entry of arr) {
    if (typeof entry === 'string' && entry.length > 0) {
      if (!out.has(entry)) out.set(entry, null);
    } else if (entry && typeof entry === 'object' && typeof entry.code === 'string' && entry.code.length > 0) {
      out.set(entry.code, entry as AuthoredSignalEntry);
    }
  }
  return out;
}

/** True when the audit payload carries signal-bearing content — the gate for
 *  both capture and staleness diffing. A narrow audit without these blocks
 *  must not stale anything. */
export function isSignalBearingAudit(platform: string, auditData: any): boolean {
  if (!auditData || typeof auditData !== 'object') return false;
  if (Array.isArray((auditData as any).detected_signals)) return true;
  if (platform === 'business_analysis' || platform === 'category_identification') return true;
  return Boolean((auditData as any).website || (auditData as any).platforms || (auditData as any).digital_footprint);
}

function generateSignalCaptureId(): string {
  return `sigcap_${randomUUID().replace(/-/g, '').slice(0, 24)}`;
}

const OCCURRENCE_CAP = 25;

interface SignalOccurrence {
  audit_id: string;
  seen_at: string;
  quality: string;
  lane: string;
}

function buildOccurrence(auditId: string, at: Date, quality: string, lane: string): SignalOccurrence {
  return { audit_id: auditId, seen_at: at.toISOString(), quality, lane };
}

/**
 * Append a sighting to the occurrence history, deduped by audit_id so a
 * replayed backfill doesn't double-record the same audit. Capped — oldest
 * entries drop off, since first_seen_at already anchors the timeline.
 */
function appendOccurrence(
  existing: unknown,
  auditId: string,
  at: Date,
  quality: string,
  lane: string,
): SignalOccurrence[] {
  const list: SignalOccurrence[] = Array.isArray(existing) ? (existing as SignalOccurrence[]) : [];
  if (list.some((o) => o && o.audit_id === auditId)) return list;
  return [...list, buildOccurrence(auditId, at, quality, lane)].slice(-OCCURRENCE_CAP);
}

export class SignalCaptureService extends BaseService {
  private static instance: SignalCaptureService;

  private constructor() {
    super();
  }

  static getInstance(): SignalCaptureService {
    if (!SignalCaptureService.instance) {
      SignalCaptureService.instance = new SignalCaptureService();
    }
    return SignalCaptureService.instance;
  }

  /**
   * Compute the union capture set for an audit: model-emitted entries
   * (with INT_* retained) plus derived gap-fill for codes not emitted.
   * Pure — separated for unit testing.
   */
  computeCaptureSet(campaign: any, auditData: any, platformSignalWeights?: any): Map<string, { source: 'model_emitted' | 'derived'; authored: AuthoredSignalEntry | null }> {
    const out = new Map<string, { source: 'model_emitted' | 'derived'; authored: AuthoredSignalEntry | null }>();

    const emitted = parseDetectedSignalEntries(auditData);
    for (const [code, authored] of emitted) {
      out.set(code, { source: 'model_emitted', authored });
    }

    // Derived gap-fill — union lane. deriveSignals never emits INT_* (those
    // are model-only), so no §S1 filtering is needed here.
    try {
      const derivedSet = new Set<SignalCode>();
      deriveSignals({ campaign, auditData, platformSignalWeights } as any, derivedSet);
      for (const code of derivedSet) {
        if (!out.has(code)) {
          out.set(code, { source: 'derived', authored: null });
        }
      }
    } catch {
      // deriveSignals is pure and defensive; a failure here must never block capture.
    }

    return out;
  }

  /**
   * Capture signals for one imported audit. Best-effort caller — this method
   * itself throws on DB failure; the hook wraps it in try/catch.
   */
  async captureForAudit(args: CaptureForAuditArgs, ctx?: RequestCtx): Promise<CaptureResult> {
    const { campaignId, auditId, platform, auditData } = args;
    if (!isSignalBearingAudit(platform, auditData)) {
      return { inserted: 0, touched: 0, staled: 0, skipped: true };
    }

    const campaign = await this.prisma.mkt_campaigns_list.findUnique({ where: { id: campaignId } });
    if (!campaign) {
      logger.warn('Signal capture skipped — campaign not found', ctx, { campaignId, auditId });
      return { inserted: 0, touched: 0, staled: 0, skipped: true };
    }

    // Warm the operator-extensible host classification cache (migration 385)
    // before extraction — cheap idempotent SELECT, best-effort internally.
    try {
      const { HostClassRegistryService } = await import('./HostClassRegistryService.js');
      await HostClassRegistryService.getInstance().warmHostCache(ctx);
    } catch {
      // constants floor applies — never blocks capture
    }

    let platformSignalWeights: any = undefined;
    try {
      const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
      platformSignalWeights = await IntelligenceProfileService.getInstance()
        .resolveSignalWeightMapForCampaign(campaign, auditData, ctx);
    } catch {
      // weights are optional — legacy behavior applies without them
    }

    const captureSet = this.computeCaptureSet(campaign, auditData, platformSignalWeights);
    if (captureSet.size === 0) {
      // Signal-bearing but zero signals — still diff staleness below.
    }

    const existing = await this.prisma.mkt_signal_captures.findMany({
      where: { campaign_id: campaignId },
    });
    const byCode = new Map(existing.map((r: any) => [r.signal_code, r]));

    const now = new Date();
    let inserted = 0;
    let touched = 0;
    let staled = 0;

    for (const [code, lane] of captureSet) {
      const evidence = collectSignalEvidence(code, auditData, lane.authored);
      const subjectUrl = resolveSubjectUrl(code, auditData, lane.authored);
      const row = byCode.get(code);

      if (!row) {
        await this.prisma.mkt_signal_captures.create({
          data: {
            id: generateSignalCaptureId(),
            signal_code: code,
            campaign_id: campaignId,
            audit_id: auditId,
            business_prospect_id: (campaign as any).business_prospect_id ?? null,
            source: lane.source,
            subject_url: subjectUrl,
            evidence: { ...(evidence as any), occurrences: [buildOccurrence(auditId, now, evidence.context_quality, lane.source)] } as any,
            context_quality: evidence.context_quality,
            first_seen_at: now,
            last_seen_at: now,
            last_audit_id: auditId,
            audit_count: 1,
            status: 'open',
          },
        });
        inserted += 1;
      } else {
        // Never downgrade authored context: if the row already carries an
        // authored narrative and the new capture doesn't, merge — refresh
        // mechanical evidence but keep the authored narrative fields.
        const priorEvidence = (row.evidence as any) ?? {};
        let mergedEvidence: any = evidence;
        let contextQuality = evidence.context_quality;
        if (row.context_quality === 'authored' && evidence.context_quality !== 'authored') {
          mergedEvidence = {
            ...evidence,
            narrative: priorEvidence.narrative ?? null,
            opportunity: priorEvidence.opportunity ?? evidence.opportunity ?? null,
            evidence_citation: priorEvidence.evidence_citation ?? evidence.evidence_citation ?? null,
            context_quality: 'authored',
          };
          contextQuality = 'authored';
        }
        mergedEvidence.context_quality = contextQuality;
        mergedEvidence.occurrences = appendOccurrence(
          priorEvidence.occurrences,
          auditId,
          now,
          contextQuality,
          lane.source,
        );

        await this.prisma.mkt_signal_captures.update({
          where: { id: row.id },
          data: {
            last_seen_at: now,
            last_audit_id: auditId,
            audit_count: { increment: 1 },
            evidence: mergedEvidence,
            context_quality: contextQuality,
            subject_url: subjectUrl ?? row.subject_url,
            // A regression back into detection reopens a stale row — the
            // operator must see it. Acted state is untouched: the action
            // history stays, but the row is open again.
            ...(row.status === 'stale' ? { status: 'open' } : {}),
            updated_at: now,
          },
        });
        touched += 1;
      }
    }

    // Staleness diff — open rows whose codes were absent from this run.
    // Rows already acted upon are not flipped: the operator's disposition
    // outranks absence (decision D3).
    for (const row of existing) {
      if (row.status !== 'open') continue;
      if ((row as any).acted_at) continue;
      if (captureSet.has(row.signal_code)) continue;
      await this.prisma.mkt_signal_captures.update({
        where: { id: row.id },
        data: { status: 'stale', updated_at: now },
      });
      staled += 1;
    }

    logger.info('Signal capture complete', ctx, {
      campaignId,
      auditId,
      inserted,
      touched,
      staled,
      totalSignals: captureSet.size,
    });
    return { inserted, touched, staled, skipped: false };
  }

  /**
   * Operator list query — filterable inventory with campaign display fields.
   */
  async listCaptures(filters: {
    signal_code?: string;
    family?: string;
    status?: string;
    acted?: 'acted' | 'unacted';
    action_category?: string;
    business_prospect_id?: string;
    campaign_id?: string;
    context_quality?: string;
    limit?: number;
    offset?: number;
  }, ctx?: RequestCtx): Promise<{ rows: any[]; total: number }> {
    const where: any = {};
    if (filters.signal_code) where.signal_code = filters.signal_code;
    if (filters.family) where.signal_code = { startsWith: `${filters.family}_` };
    if (filters.status) where.status = filters.status;
    if (filters.action_category) where.action_category = filters.action_category;
    if (filters.business_prospect_id) where.business_prospect_id = filters.business_prospect_id;
    if (filters.campaign_id) where.campaign_id = filters.campaign_id;
    if (filters.context_quality) where.context_quality = filters.context_quality;
    if (filters.acted === 'acted') where.acted_at = { not: null };
    if (filters.acted === 'unacted') where.acted_at = null;

    const limit = Math.min(filters.limit ?? 200, 500);
    const offset = filters.offset ?? 0;

    const [rows, total] = await Promise.all([
      this.prisma.mkt_signal_captures.findMany({
        where,
        orderBy: [{ status: 'asc' }, { last_seen_at: 'desc' }],
        take: limit,
        skip: offset,
        include: {
          mkt_campaigns_list: {
            select: {
              id: true,
              business_name: true,
              city: true,
              state: true,
              category: true,
              business_prospect_id: true,
            },
          },
        },
      }),
      this.prisma.mkt_signal_captures.count({ where }),
    ]);
    return { rows, total };
  }

  /**
   * Operator action write — checkbox toggle plus optional note + category.
   * acted=true sets acted_at/acted_by; acted=false clears the checkbox but
   * preserves the note/category history (they describe what was done).
   */
  async recordAction(args: {
    id: string;
    acted: boolean;
    action_category?: string | null;
    action_note?: string | null;
    actorId?: string | null;
  }, ctx?: RequestCtx): Promise<any> {
    const row = await this.prisma.mkt_signal_captures.findUnique({ where: { id: args.id } });
    if (!row) {
      const err: any = new Error('Signal capture not found');
      err.status = 404;
      throw err;
    }
    const now = new Date();
    const updated = await this.prisma.mkt_signal_captures.update({
      where: { id: args.id },
      data: {
        acted_at: args.acted ? now : null,
        acted_by: args.acted ? args.actorId ?? null : null,
        action_category: args.action_category !== undefined ? args.action_category : row.action_category,
        action_note: args.action_note !== undefined ? args.action_note : row.action_note,
        updated_at: now,
      },
    });
    logger.info('Signal capture action recorded', ctx, {
      id: args.id,
      acted: args.acted,
      action_category: updated.action_category,
    });
    return updated;
  }
}

export default SignalCaptureService;
