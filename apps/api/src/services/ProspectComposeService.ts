/**
 * ProspectComposeService
 *
 * The write half of the Prospect Communications Hub
 * (docs/LocalBiz/PROSPECT_COMMUNICATIONS_HUB_SPEC.md §4.1–§4.3):
 *
 *   - listFragments(prospectId, kinds) — the typed fragment inventory across
 *     the prospect's whole scope (primary campaign + siblings + seed).
 *   - compose(prospectId, input)       — create a pending draft row on the
 *     prospect's primary campaign (delivery_status='pending').
 *   - updateDraft(...)                 — edit a pending/failed draft.
 *   - sendDraft(...)                   — operator-confirmed dispatch. P1
 *     supports non-email mark-sent for composed drafts and delegates
 *     recovery-prefixed rows to the existing sendPendingDelivery path;
 *     composed email dispatch lands in P2.
 *
 * Pattern: singleton extends BaseService (Prisma directly, RequestCtx
 * logging, handleError). Mirrors ProspectCommunicationService.
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { NotFoundError, ValidationError, ConflictError } from '../middleware/errorHandler';
import { unifiedConfig } from '../config/unifiedConfig';
import { MarketingOutreachService, type ContactOutcome } from './MarketingOutreachService';
import BusinessContextService from './deliverable/BusinessContextService';
import CallScriptService from './CallScriptService';
import SeedAnnounceService from './SeedAnnounceService';
import HookSuggestionService from './HookSuggestionService';
import SeedReportDeliveryService from './intelligence/SeedReportDeliveryService';
import { getClaimInviteKitMeta } from './ClaimInviteQrKitService';
import OutreachDispatchService from './OutreachDispatchService';
import { buildOutreachLinkVars } from './outreach-openers/outreach-link-vars';
import { normalizeChannel } from './ProspectCommunicationService';
import aiProviderFactory from './ai-providers';
import { extractJsonCandidates, stripLlmJsonArtifacts } from './MarketingPromptService';
import { resolveOutputSchema } from '../validators/market-analysis.schema';
import {
  PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME,
  PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX,
  prospectIssueSummarySchema,
} from '../validators/prospect-issue-summary.schema';
import {
  PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
  PROSPECT_ISSUE_SUMMARY_DEFAULT_BODY,
} from './prospect-issue-summary-prompt';

// ─── Types ──────────────────────────────────────────────────────────────

export type CanonicalChannel =
  | 'phone' | 'email' | 'sms' | 'whatsapp' | 'messenger' | 'social'
  | 'in_person' | 'mail' | 'form' | 'website' | 'referral' | 'other';

export const CANONICAL_CHANNELS: CanonicalChannel[] = [
  'phone', 'email', 'sms', 'whatsapp', 'messenger', 'social',
  'in_person', 'mail', 'form', 'website', 'referral', 'other',
];

export type FragmentKind =
  | 'opener' | 'pitch' | 'pitch_part' | 'call_script_stage' | 'manual_script'
  | 'anchor' | 'problem_pair' | 'benefit' | 'hook' | 'announce_draft'
  | 'brief_pain' | 'demand_fact' | 'cascade_step' | 'link' | 'qr_artifact';

export interface CommsFragment {
  kind: FragmentKind;
  /** table:rowId convention — e.g. "mkt_outreach_openers_list:abc123". */
  ref: string;
  campaign_id: string | null;
  title: string;
  text: string;
  /** Alternate insert lines (problem_pair: regular | hook). */
  options?: Array<{ label: string; text: string }>;
  /** Per-channel variants (QR kits / links). */
  variants?: Array<{ channel: string; url?: string; download_url?: string }>;
  /** Structured fragment metadata (problem_pair: { problem }). */
  meta?: Record<string, any>;
}

export interface ComposeBlock {
  kind: string;
  ref?: string;
  text: string;
}

/** Which analyst-touch lanes already carry a validated artifact audit row
 *  (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC). The composer renders it as a
 *  readiness checklist — informational only; the deterministic floors are
 *  the designed fallback, never a block. */
export interface ArtifactReadiness {
  engagement_brief: boolean;
  outreach_hooks: boolean;
  call_script: boolean;
  announce_draft: boolean;
}

const ARTIFACT_PLATFORMS = [
  'engagement_brief',
  'outreach_hooks',
  'call_script',
  'announce_draft',
] as const;

export interface ComposeInput {
  blocks: ComposeBlock[];
  channel: CanonicalChannel;
  subject?: string;
  mode?: 'draft' | 'send_now';
  outcome?: ContactOutcome;
}

export interface ComposedDraft {
  id: string;
  campaign_id: string;
  channel: string;
  raw_channel: string;
  subject: string | null;
  body: string;
  delivery_status: string;
  composition_refs: Array<{ kind: string; ref: string }>;
  notes: string | null;
  created_at: string | null;
}

export interface SendDraftOverrides {
  to?: string;
  subject?: string;
  body?: string;
  outcome?: ContactOutcome;
}

export interface SendDraftResult {
  success: boolean;
  channel: string;
  to?: string;
  attempts?: number;
  error?: string;
}

export interface TestSendInput {
  blocks: ComposeBlock[];
  subject?: string;
  to: string;
}

export interface TestSendResult {
  sent: boolean;
  test: true;
  to: string;
  error?: string;
}

export interface ProspectChannels {
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  website: string | null;
  socials: { platform: string; url: string }[];
  source: 'campaign' | 'snapshot' | 'none';
}

export interface IssueSummaryIssue {
  issue: string;
  why_it_matters?: string | null;
  priority?: string | null;
}

export interface IssueSummaryInput {
  /** The operator's current composed blocks — merged into the summary. */
  blocks?: ComposeBlock[];
  /** Optional sibling filter, mirroring the composer's campaign selector. */
  campaignFilter?: string | null;
}

export interface IssueSummaryResult {
  summary: string;
  issues: IssueSummaryIssue[];
  mode: 'ai' | 'external';
}

/** Fragment kinds fed to the issue-summary analyst (artifacts excluded). */
const ISSUE_SUMMARY_FRAGMENT_KINDS: FragmentKind[] = [
  'opener', 'pitch', 'pitch_part', 'call_script_stage', 'manual_script',
  'anchor', 'problem_pair', 'benefit', 'hook', 'announce_draft', 'demand_fact',
  'cascade_step',
];

const ISSUE_SUMMARY_KIND_LABELS: Record<string, string> = {
  opener: 'Openers & follow-ups',
  pitch: 'Pitches',
  pitch_part: 'Pitch parts',
  call_script_stage: 'Call script stages',
  manual_script: 'Manual plays',
  anchor: 'Anchors',
  problem_pair: 'Problem pairs',
  benefit: 'Benefits',
  hook: 'Hooks',
  announce_draft: 'Announce draft',
  demand_fact: 'Demand proof',
  cascade_step: 'Cascade steps',
};

// Canonical → per-ledger raw vocabulary (§4.4). mkt_outreach_log.contact_channel
// is VARCHAR(20) with no CHECK (migration 138) — the campaign ledger stores the
// canonical channel verbatim so a composed draft's pick (sms, mail, referral…)
// round-trips through normalizeChannel. The seed-touch CHECK is real
// (migration 262), so the seed map stays — canonical `social` collapses to
// `social_dm` there; `text` is not a vocabulary value anywhere, use `sms`.
const SEED_CHANNEL_MAP: Record<CanonicalChannel, string> = {
  phone: 'call',
  email: 'email',
  sms: 'sms',
  whatsapp: 'whatsapp',
  messenger: 'messenger',
  social: 'social_dm',
  in_person: 'visit',
  mail: 'mail',
  form: 'form',
  website: 'form',
  referral: 'referral',
  other: 'other',
};

export function canonicalToCampaignChannel(channel: CanonicalChannel): string {
  return channel;
}

export function canonicalToSeedChannel(channel: CanonicalChannel): string {
  return SEED_CHANNEL_MAP[channel] ?? 'other';
}

function defaultOutcomeForChannel(channel: CanonicalChannel): ContactOutcome {
  if (channel === 'email' || channel === 'website' || channel === 'form') return 'reached';
  if (channel === 'referral' || channel === 'other') return 'other';
  return 'left_message';
}

function webBase(): string {
  return (unifiedConfig.frontendUrl || unifiedConfig.webUrl || '').replace(/\/+$/, '');
}

function apiBase(): string {
  return (unifiedConfig.apiUrl || '').replace(/\/+$/, '');
}

function formatShortDate(value: Date | string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Plain-text body out of a message_snapshot (JSON snapshot or raw text). */
function parseSnapshotBody(raw: string | null | undefined): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const b = parsed.body ?? parsed.responseDraft ?? '';
      return typeof b === 'string' ? b : '';
    }
  } catch {
    // plaintext snapshot — treat as the body
  }
  return raw;
}

/** Recovery rows stamp `intakeKind` inside the message_snapshot JSON
 *  (cascade: 'dispute' | 'profile_repair'; resolution delivery:
 *  'resolution_delivery'). Composed drafts store plain text — never flagged. */
function isRecoverySnapshot(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed?.intakeKind === 'string' && parsed.intakeKind.length > 0;
  } catch {
    return false;
  }
}

function firstGalleryToken(blocks: ComposeBlock[]): string | null {
  for (const b of blocks) {
    if (b.kind !== 'link' || !b.ref) continue;
    const m = /^link:(?:multi_)?gallery:([^:]+)$/.exec(b.ref);
    if (m) return m[1];
  }
  return null;
}

// ─── Service ────────────────────────────────────────────────────────────

class ProspectComposeServiceClass extends BaseService {
  private static instance: ProspectComposeServiceClass;

  private constructor() {
    super();
  }

  static getInstance(): ProspectComposeServiceClass {
    if (!ProspectComposeServiceClass.instance) {
      ProspectComposeServiceClass.instance = new ProspectComposeServiceClass();
    }
    return ProspectComposeServiceClass.instance;
  }

  // ─── Scope resolution ────────────────────────────────────────────────

  private async resolveScope(prospectId: string) {
    const entry = await this.prisma.mkt_prospect_queue.findUnique({
      where: { id: prospectId },
    });
    if (!entry) throw new NotFoundError(`Prospect ${prospectId} not found`);

    const seedId = entry.seed_id ?? null;
    const campaignIds = new Set<string>();
    if (entry.processed_campaign_id) campaignIds.add(entry.processed_campaign_id);

    let primaryLinkedId: string | null = null;
    if (seedId) {
      const links = await this.prisma.directory_seed_campaign_links.findMany({
        where: { seed_id: seedId },
        select: {
          link_role: true,
          created_at: true,
          mkt_campaigns_list: {
            select: { id: true, business_name: true, scope: true },
          },
        },
      });
      const business = (links as any[]).filter(
        (l) => l.mkt_campaigns_list && l.mkt_campaigns_list.scope === 'business',
      );
      const rank = (role: string) => (role === 'primary' ? 0 : role === 'sibling' ? 1 : 2);
      business.sort(
        (a, b) =>
          rank(a.link_role) - rank(b.link_role) ||
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      primaryLinkedId = business[0]?.mkt_campaigns_list?.id ?? null;
      for (const l of business) campaignIds.add(l.mkt_campaigns_list.id);
    }

    const primaryCampaignId = entry.processed_campaign_id ?? primaryLinkedId ?? null;

    if (primaryCampaignId) {
      const primary = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: primaryCampaignId },
        select: { business_prospect_id: true },
      });
      const businessProspectId = primary?.business_prospect_id ?? null;
      if (businessProspectId) {
        const siblings = await this.prisma.mkt_campaigns_list.findMany({
          where: { business_prospect_id: businessProspectId, scope: 'business' } as any,
          select: { id: true },
        });
        for (const s of siblings) campaignIds.add(s.id);
      }
    }

    const ids = [...campaignIds];
    const campaigns = ids.length
      ? await this.prisma.mkt_campaigns_list.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            title: true,
            business_name: true,
            stage: true,
            phone: true,
            email: true,
            whatsapp_number: true,
            website_url: true,
            social_profiles: true,
          },
        })
      : [];

    return {
      entry,
      seedId,
      primaryCampaignId,
      campaignIds: ids,
      campaigns,
      campaignById: new Map(campaigns.map((c: any) => [c.id, c])),
    };
  }

  // ─── Fragment inventory ──────────────────────────────────────────────

  async listFragments(
    prospectId: string,
    kinds?: string[],
    ctx?: RequestCtx,
  ): Promise<{ fragments: CommsFragment[]; channels: ProspectChannels; readiness: ArtifactReadiness }> {
    try {
      const scope = await this.resolveScope(prospectId);
      const { entry, seedId, primaryCampaignId, campaignIds, campaignById } = scope;
      const kindSet = kinds?.length ? new Set(kinds) : null;
      const want = (k: FragmentKind) => !kindSet || kindSet.has(k);
      const ids = campaignIds;
      const campaignTitle = (id: string | null | undefined) => {
        if (!id) return 'Seed';
        const c: any = campaignById.get(id);
        return c?.title || c?.business_name || id;
      };

      const fragments: CommsFragment[] = [];
      const push = (f: CommsFragment) => {
        if (f.text && f.text.trim()) fragments.push(f);
      };

      // ── Openers + follow-ups ───────────────────────────────────────
      if (want('opener') && ids.length) {
        const rows = await this.prisma.mkt_outreach_openers_list.findMany({
          where: { campaign_id: { in: ids } },
          orderBy: { executed_at: 'desc' },
          take: 200,
        });
        for (const o of rows as any[]) {
          const text = (o.opener_text ?? '').trim();
          if (!text) continue;
          const isFollowUp = o.message_type === 'follow_up';
          const title = isFollowUp
            ? `Follow-up${o.followup_number ? ` ${o.followup_number}` : ''}${o.followup_type ? ` · ${o.followup_type}` : ''} · ${campaignTitle(o.campaign_id)}`
            : `Opener · ${o.archetype ?? '—'} · close=${o.close_variant ?? '—'} · ${formatShortDate(o.executed_at)}`;
          push({
            kind: 'opener',
            ref: `mkt_outreach_openers_list:${o.id}`,
            campaign_id: o.campaign_id,
            title,
            text,
          });
        }
      }

      // ── Pitches + pitch parts ──────────────────────────────────────
      if (want('pitch') && ids.length) {
        const rows = await this.prisma.mkt_outreach_pitches_list.findMany({
          where: { campaign_id: { in: ids }, assembled_text: { not: null } },
          orderBy: { created_at: 'desc' },
          take: 100,
        });
        for (const p of rows as any[]) {
          const text = (p.assembled_text ?? '').trim();
          if (!text) continue;
          push({
            kind: 'pitch',
            ref: `mkt_outreach_pitches_list:${p.id}`,
            campaign_id: p.campaign_id,
            title: `Pitch · ${campaignTitle(p.campaign_id)} · ${formatShortDate(p.created_at)}`,
            text,
          });
        }
      }

      if (want('pitch_part') && ids.length) {
        const [headers, closers, contacts] = await Promise.all([
          this.prisma.mkt_outreach_headers_list.findMany({
            where: { campaign_id: { in: ids }, header_text: { not: null } },
            orderBy: { executed_at: 'desc' },
            take: 50,
          }),
          this.prisma.mkt_outreach_closers_list.findMany({
            where: { campaign_id: { in: ids }, closer_text: { not: null } },
            orderBy: { executed_at: 'desc' },
            take: 50,
          }),
          this.prisma.mkt_outreach_contacts_list.findMany({
            where: { campaign_id: { in: ids }, contact_text: { not: null } },
            orderBy: { created_at: 'desc' },
            take: 50,
          }),
        ]);
        for (const h of headers as any[]) {
          push({
            kind: 'pitch_part',
            ref: `mkt_outreach_headers_list:${h.id}`,
            campaign_id: h.campaign_id,
            title: `Pitch header · ${campaignTitle(h.campaign_id)}`,
            text: (h.header_text ?? '').trim(),
          });
        }
        for (const c of closers as any[]) {
          push({
            kind: 'pitch_part',
            ref: `mkt_outreach_closers_list:${c.id}`,
            campaign_id: c.campaign_id,
            title: `Pitch closer · ${campaignTitle(c.campaign_id)}`,
            text: (c.closer_text ?? '').trim(),
          });
        }
        for (const c of contacts as any[]) {
          push({
            kind: 'pitch_part',
            ref: `mkt_outreach_contacts_list:${c.id}`,
            campaign_id: c.campaign_id,
            title: `Pitch contact${c.label ? ` · ${c.label}` : ''} · ${campaignTitle(c.campaign_id)}`,
            text: (c.contact_text ?? '').trim(),
          });
        }
      }

      // ── Manual plays ───────────────────────────────────────────────
      if (want('manual_script') && ids.length) {
        const rows = await this.prisma.mkt_campaign_manual_scripts.findMany({
          where: { campaign_id: { in: ids } },
          orderBy: { updated_at: 'desc' },
          take: 100,
        });
        for (const m of rows as any[]) {
          push({
            kind: 'manual_script',
            ref: `mkt_campaign_manual_scripts:${m.id}`,
            campaign_id: m.campaign_id,
            title: `${m.title} · ${campaignTitle(m.campaign_id)}`,
            text: (m.script_body ?? '').trim(),
          });
        }
      }

      // ── Anchors ────────────────────────────────────────────────────
      if (want('anchor') && (ids.length || seedId)) {
        const or: any[] = [];
        if (ids.length) or.push({ campaign_id: { in: ids } });
        if (seedId) or.push({ seed_id: seedId });
        const rows = await this.prisma.mkt_outreach_anchors.findMany({
          where: { status: { not: 'retired' }, OR: or },
          orderBy: { created_at: 'desc' },
          take: 100,
        });
        for (const a of rows as any[]) {
          const options = [
            a.verification_question ? { label: 'Verification question', text: a.verification_question } : null,
            a.pain_question ? { label: 'Pain question', text: a.pain_question } : null,
            a.recommended_transition ? { label: 'Transition', text: a.recommended_transition } : null,
          ].filter(Boolean) as Array<{ label: string; text: string }>;
          push({
            kind: 'anchor',
            ref: `mkt_outreach_anchors:${a.id}`,
            campaign_id: a.campaign_id ?? null,
            title: `Anchor · ${a.title} · ${a.anchor_type}`,
            text: (a.operator_thesis ?? '').trim(),
            ...(options.length ? { options } : {}),
          });
        }
      }

      // ── Problem pairs + benefits (audit data) ──────────────────────
      if ((want('problem_pair') || want('benefit')) && ids.length) {
        const seenProblems = new Set<string>();
        const seenBenefits = new Set<string>();
        for (const cid of ids) {
          try {
            const audit = await BusinessContextService.getLatestAuditData(cid, ctx);
            if (!audit) continue;
            const data: any = audit.auditData;
            if (want('problem_pair') && Array.isArray(data?.outreach_problems)) {
              data.outreach_problems.forEach((p: any, i: number) => {
                if (!p || typeof p !== 'object') return;
                const problem = typeof p.problem === 'string' ? p.problem.trim() : '';
                if (!problem || seenProblems.has(problem)) return;
                seenProblems.add(problem);
                const regular = typeof p.regular === 'string' ? p.regular.trim() : '';
                const hook = typeof p.hook === 'string' ? p.hook.trim() : '';
                if (!regular && !hook) return;
                const options = [
                  regular ? { label: 'Regular', text: regular } : null,
                  hook ? { label: 'Hook', text: hook } : null,
                ].filter(Boolean) as Array<{ label: string; text: string }>;
                push({
                  kind: 'problem_pair',
                  ref: `audit_data:${audit.auditId}#problem:${i}`,
                  campaign_id: cid,
                  title: `Problem pair · ${truncate(problem, 90)}`,
                  text: regular || hook,
                  options,
                  meta: { problem },
                });
              });
            }
            if (want('benefit') && Array.isArray(data?.benefits)) {
              data.benefits.forEach((b: any, i: number) => {
                if (typeof b !== 'string' || !b.trim() || seenBenefits.has(b)) return;
                seenBenefits.add(b);
                push({
                  kind: 'benefit',
                  ref: `audit_data:${audit.auditId}#benefit:${i}`,
                  campaign_id: cid,
                  title: 'Benefit',
                  text: b.trim(),
                });
              });
            }
          } catch {
            // Best-effort — a campaign without an audit contributes no pairs
          }
        }
      }

      // ── Engagement brief pains (Pass 2 spine — the ranked bag) ─────
      // The problem_pair fragments above carry the Pass-1 audit's raw
      // outreach_problems; the brief's pains[] are the same facts ranked,
      // deduplicated and reconciled by the spine ("rank once, project
      // many") plus a fix line the audit doesn't carry. Emitting both is
      // intentional — the brief rows land in their own group so the
      // operator can tell ranked judgment from raw findings.
      if (want('brief_pain') && ids.length) {
        try {
          const briefRows = await this.prisma.mkt_audits_list.findMany({
            where: { campaign_id: { in: ids }, platform: 'engagement_brief' },
            orderBy: { created_at: 'desc' },
            take: 12,
          });
          const latestByCampaign = new Map<string, any>();
          for (const row of briefRows as any[]) {
            if (!latestByCampaign.has(row.campaign_id)) latestByCampaign.set(row.campaign_id, row);
          }
          const seenPainLines = new Set<string>();
          for (const cid of ids) {
            const brief = latestByCampaign.get(cid);
            if (!brief) continue;
            const data: any = brief.audit_data ?? {};
            const pains: any[] = Array.isArray(data.pains) ? data.pains : [];
            const gates: any[] = Array.isArray(data.verification_gates) ? data.verification_gates : [];
            const pendingGateByBlocks = new Map<string, string>();
            for (const g of gates) {
              if (g?.status !== 'pending' && g?.status !== 'needs_reconfirmation') continue;
              if (typeof g?.blocks === 'string' && typeof g?.gate === 'string' && g.blocks !== 'engagement_shape' && g.blocks !== 'social_presence') {
                pendingGateByBlocks.set(g.blocks, g.gate);
              }
            }
            pains.forEach((p: any, i: number) => {
              if (!p || typeof p !== 'object') return;
              if (p.visibility === 'internal' || p.provenance_broken === true) return;
              const regular = typeof p.regular === 'string' ? p.regular.trim() : '';
              const hook = typeof p.hook === 'string' ? p.hook.trim() : '';
              const fix = typeof p.fix === 'string' ? p.fix.trim() : '';
              const consequence = typeof p.business_consequence === 'string' ? p.business_consequence.trim() : '';
              const text = regular || hook;
              if (!text) return;
              const dedupe = text.toLowerCase();
              if (seenPainLines.has(dedupe)) return;
              seenPainLines.add(dedupe);
              const refId = typeof p.ref_id === 'string' && p.ref_id ? p.ref_id : `p${i + 1}`;
              const gate = pendingGateByBlocks.get(refId);
              const options = [
                regular ? { label: 'Regular', text: regular } : null,
                hook ? { label: 'Hook', text: hook } : null,
                fix ? { label: 'Fix', text: fix } : null,
              ].filter(Boolean) as Array<{ label: string; text: string }>;
              push({
                kind: 'brief_pain',
                ref: `audit_data:${brief.id}#pain:${refId}`,
                campaign_id: cid,
                title: `Brief pain · ${p.severity ?? '—'} · ${truncate(consequence || text, 70)} · ${campaignTitle(cid)}${gate ? ' · gated' : ''}`,
                text,
                ...(options.length ? { options } : {}),
                meta: {
                  problem: consequence,
                  severity: p.severity ?? null,
                  domain: p.domain ?? null,
                  ref_id: refId,
                  ...(gate ? { gated: true, gate } : {}),
                },
              });
            });
          }
        } catch {
          // Brief fragments are best-effort — prospects without a brief
          // still get the rest of the inventory.
        }
      }

      // ── Hook library ───────────────────────────────────────────────
      // Analyst artifact first (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC §5.3):
      // the latest outreach_hooks audit row wins; the deterministic
      // HookSuggestionService stays the floor when no artifact exists.
      if (want('hook') && primaryCampaignId) {
        try {
          const hookArtifacts = await this.prisma.mkt_audits_list.findMany({
            where: { campaign_id: { in: ids }, platform: 'outreach_hooks' },
            orderBy: { created_at: 'desc' },
            take: 1,
          });
          const artifact = hookArtifacts[0] as any;
          const suggestions: any[] = Array.isArray(artifact?.audit_data?.suggestions)
            ? artifact.audit_data.suggestions
            : [];
          if (suggestions.length > 0) {
            suggestions.forEach((s: any, i: number) => {
              const text = typeof s?.body === 'string' ? s.body.trim() : '';
              if (!text) return;
              push({
                kind: 'hook',
                ref: `audit_data:${artifact.id}#suggestion:${i}`,
                campaign_id: artifact.campaign_id,
                title: `Hook · ${s.label ?? s.angle ?? 'analyst'}`,
                text,
                ...(typeof s.subject === 'string' && s.subject.trim()
                  ? { options: [{ label: 'Subject', text: s.subject }] }
                  : {}),
              });
            });
          } else {
            const res = await HookSuggestionService.suggestForCampaign(primaryCampaignId, ctx);
            for (const s of res.suggestions ?? []) {
              const text = (s.resolved?.body ?? '').trim();
              if (!text) continue;
              push({
                kind: 'hook',
                ref: `hook_library:${s.angle}`,
                campaign_id: primaryCampaignId,
                title: `Hook · ${s.label}`,
                text,
                ...(s.resolved?.subject
                  ? { options: [{ label: 'Subject', text: s.resolved.subject }] }
                  : {}),
              });
            }
          }
        } catch {
          // Hook suggestions are best-effort
        }
      }

      // ── Call-script stages (both generators) ───────────────────────
      // Analyst artifact first (§5.2): latest call_script audit per
      // script_kind wins; deterministic assembly is the floor per kind.
      if (want('call_script_stage')) {
        let scriptArtifacts: any[] = [];
        try {
          scriptArtifacts = await this.prisma.mkt_audits_list.findMany({
            where: { campaign_id: { in: ids }, platform: 'call_script' },
            orderBy: { created_at: 'desc' },
            take: 10,
          });
        } catch {
          // Artifact read is best-effort — the deterministic floor remains.
        }
        const latestOfKind = (kind: string) =>
          scriptArtifacts.find((a: any) => a?.audit_data?.script_kind === kind);

        if (primaryCampaignId) {
          const artifact = latestOfKind('campaign');
          if (artifact) {
            const stages: Array<[string, string]> = [
              ['verify', 'Verify'],
              ['hook', 'Hook'],
              ['bridge', 'Bridge'],
              ['ask', 'Ask'],
              ['close', 'Close'],
            ];
            for (const [key, label] of stages) {
              const text = String(artifact.audit_data?.stages?.[key]?.line ?? '').trim();
              if (!text) continue;
              push({
                kind: 'call_script_stage',
                ref: `audit_data:${artifact.id}#stage:${key}`,
                campaign_id: artifact.campaign_id,
                title: `Call script · ${label} · ${campaignTitle(artifact.campaign_id)}`,
                text,
              });
            }
          } else {
            try {
              const script = await CallScriptService.assembleForCampaign(primaryCampaignId, undefined, ctx);
              const stages: Array<[string, string, string]> = [
                ['verify', 'Verify', script.stages.verify],
                ['hook', 'Hook', script.stages.hook?.line ?? ''],
                ['bridge', 'Bridge', script.stages.bridge],
                ['ask', 'Ask', script.stages.ask],
                ['close', 'Close', script.stages.close],
              ];
              for (const [key, label, text] of stages) {
                push({
                  kind: 'call_script_stage',
                  ref: `call_script:campaign:${primaryCampaignId}#${key}`,
                  campaign_id: primaryCampaignId,
                  title: `Call script · ${label} · ${campaignTitle(primaryCampaignId)}`,
                  text: (text ?? '').trim(),
                });
              }
            } catch {
              // Campaign without a phone / worksheet — no campaign script
            }
          }
        }
        if (seedId) {
          const artifact = latestOfKind('seed');
          if (artifact) {
            const stages: Array<[string, string]> = [
              ['verify', 'Verify'],
              ['report_hook', 'Report hook'],
              ['verification', 'Verification'],
              ['pain_probe', 'Pain probe'],
              ['transition', 'Transition'],
              ['claim_ask', 'Claim ask'],
              ['close', 'Close'],
            ];
            for (const [key, label] of stages) {
              const text = String(artifact.audit_data?.stages?.[key]?.line ?? '').trim();
              if (!text) continue;
              push({
                kind: 'call_script_stage',
                ref: `audit_data:${artifact.id}#stage:${key}`,
                campaign_id: null,
                title: `Verification call script · ${label}`,
                text,
              });
            }
          } else {
            try {
              const script = await CallScriptService.assembleForSeed(seedId, undefined, ctx);
              const stages: Array<[string, string, string | null]> = [
                ['verify', 'Verify', script.stages.verify],
                ['report_hook', 'Report hook', script.stages.report_hook],
                ['verification', 'Verification', script.stages.verification],
                ['pain_probe', 'Pain probe', script.stages.pain_probe],
                ['transition', 'Transition', script.stages.transition],
                ['claim_ask', 'Claim ask', script.stages.claim_ask],
                ['close', 'Close', script.stages.close],
              ];
              for (const [key, label, text] of stages) {
                if (!text) continue;
                push({
                  kind: 'call_script_stage',
                  ref: `call_script:seed:${seedId}#${key}`,
                  campaign_id: null,
                  title: `Verification call script · ${label}`,
                  text: text.trim(),
                });
              }
            } catch {
              // Seed without identity — no seed script
            }
          }
        }
      }

      // ── Announce draft (dry run — never mints) ─────────────────────
      // Analyst artifact first (§5.4 — bronze-lane F3): the latest
      // announce_draft audit row wins; the deterministic
      // getAnnounceEmailDraft stays the floor. Minting lives in the
      // service — the analyst artifact is copy only.
      if (want('announce_draft') && seedId) {
        try {
          const artifacts = await this.prisma.mkt_audits_list.findMany({
            where: { campaign_id: { in: ids }, platform: 'announce_draft' },
            orderBy: { created_at: 'desc' },
            take: 1,
          });
          const artifact = artifacts[0] as any;
          const artifactBody = typeof artifact?.audit_data?.body === 'string'
            ? artifact.audit_data.body.trim()
            : '';
          if (artifactBody) {
            push({
              kind: 'announce_draft',
              ref: `audit_data:${artifact.id}`,
              campaign_id: artifact.campaign_id,
              title: `Announce email · ${artifact.audit_data.subject ?? 'draft'}`,
              text: artifactBody,
            });
          } else {
            const draft = await SeedAnnounceService.getAnnounceEmailDraft(
              seedId,
              { actorType: 'user', actorId: ctx?.userId },
              { mint: false },
            );
            if (draft?.body) {
              push({
                kind: 'announce_draft',
                ref: `seed_announce:${seedId}`,
                campaign_id: null,
                title: `Announce email · ${draft.subject}`,
                text: draft.body,
              });
            }
          }
        } catch {
          // No announce draft available
        }
      }

      // ── Pending recovery cascade steps ─────────────────────────────
      if (want('cascade_step') && ids.length) {
        const rows = await this.prisma.mkt_outreach_log.findMany({
          where: {
            campaign_id: { in: ids },
            delivery_status: 'pending',
            notes: { contains: 'Recovery cascade' },
          },
          orderBy: { created_at: 'desc' },
          take: 20,
        });
        for (const r of rows as any[]) {
          const text = parseSnapshotBody(r.message_snapshot);
          if (!text.trim()) continue;
          push({
            kind: 'cascade_step',
            ref: `mkt_outreach_log:${r.id}`,
            campaign_id: r.campaign_id,
            title: `Cascade step · ${truncate(
              (r.notes ?? '').replace(/^Recovery cascade\s*/, '').replace(/\s*—\s*pending operator send.*$/, ''),
              80,
            ) || 'Recovery cascade'}`,
            text,
          });
        }
      }

      // ── Links (claim / report / place / gallery) ───────────────────
      if (want('link')) {
        const base = webBase();
        if (seedId) {
          const vars = await buildOutreachLinkVars(seedId).catch(() => ({} as Record<string, string>));
          if (vars.claim_url) {
            push({
              kind: 'link',
              ref: 'link:claim',
              campaign_id: null,
              title: 'Claim URL',
              text: vars.claim_url,
              variants: [
                { channel: 'url', url: vars.claim_url },
                ...(vars.claim_short_url ? [{ channel: 'short', url: vars.claim_short_url }] : []),
              ],
            });
          }
          if (vars.report_url) {
            push({
              kind: 'link',
              ref: 'link:report',
              campaign_id: null,
              title: 'Report URL',
              text: vars.report_url,
              variants: [{ channel: 'url', url: vars.report_url }],
            });
          }
          try {
            const seedRows = await this.prisma.$queryRaw<any[]>`
              SELECT dl.slug
              FROM directory_presence_seeds dps
              LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
              WHERE dps.id = ${seedId}
              LIMIT 1
            `;
            const slug = seedRows[0]?.slug;
            if (slug && base) {
              const placeUrl = `${base}/place/${slug}`;
              push({
                kind: 'link',
                ref: 'link:place',
                campaign_id: null,
                title: 'Place page URL',
                text: placeUrl,
                variants: [{ channel: 'url', url: placeUrl }],
              });
            }
          } catch {
            // No listing slug
          }
        }
        if (ids.length) {
          const tokens = await this.prisma.mkt_deliverable_preview_tokens.findMany({
            where: {
              campaign_id: { in: ids },
              token_type: { in: ['diagnostic_gallery', 'multi_diagnostic_gallery'] },
              converted_at: null,
              expires_at: { gt: new Date() },
            },
            orderBy: { created_at: 'desc' },
            take: 20,
          });
          for (const t of tokens as any[]) {
            const isMulti = t.token_type === 'multi_diagnostic_gallery';
            const galleryUrl = `${base}/preview/${t.token}${isMulti ? '?prospect=true' : ''}`;
            const shortUrl = t.short_code ? `${base}/g/${t.short_code}` : null;
            push({
              kind: 'link',
              ref: `link:${isMulti ? 'multi_gallery' : 'gallery'}:${t.token}`,
              campaign_id: t.campaign_id,
              title: `${isMulti ? 'Multi-gallery' : 'Gallery'} link · ${campaignTitle(t.campaign_id)}`,
              text: shortUrl ?? galleryUrl,
              variants: [
                { channel: 'url', url: galleryUrl },
                ...(shortUrl ? [{ channel: 'short', url: shortUrl }] : []),
              ],
            });
          }
        }
      }

      // ── Demand proof (measured shopper traffic + GSC impressions) ──
      // Traffic-as-collateral (SHELF_TRAFFIC_GROWTH_SPEC P3): the same
      // measured numbers the invite email / QR postcard / postal packet
      // print — insertable into any composed message. Only emitted when
      // there's a real number to cite.
      if (want('demand_fact')) {
        if (seedId) {
          try {
            const vars = await buildOutreachLinkVars(seedId);
            if (vars.seed_views_30d) {
              push({
                kind: 'demand_fact',
                ref: `seed_traffic:${seedId}`,
                campaign_id: null,
                title: `Listing traffic · ${vars.seed_views_30d} views / 30d`,
                text: `Your free listing has already had ${vars.seed_views_30d} shopper views in the last 30 days.`,
              });
            }
          } catch {
            // Traffic lookup is best-effort
          }
        }
        if (ids.length) {
          try {
            const { getCampaignDemandSnapshot } = await import(
              './marketing/campaign-demand'
            );
            for (const cid of ids) {
              try {
                const demand = await getCampaignDemandSnapshot(cid);
                if (!demand) continue;
                push({
                  kind: 'demand_fact',
                  ref: `gsc_demand:${cid}`,
                  campaign_id: cid,
                  title: `Google demand · ${demand.impressions28d} impressions / 28d · ${campaignTitle(cid)}`,
                  text: `In the last 28 days, your free listing appeared at least ${demand.impressions28d} times in Google search results — ${demand.clicks28d} visits came from them.`,
                });
              } catch {
                // Per-campaign demand is best-effort
              }
            }
          } catch {
            // Demand module unavailable — skip the group
          }
        }
      }

      // ── QR kits (claim: mail|walkin|social|email; report: in_person|phone|email|social|text) ──
      if (want('qr_artifact') && seedId) {
        const api = apiBase();
        try {
          const kit = await getClaimInviteKitMeta(seedId);
          if (kit) {
            const png = `${api}/api/admin/directory-presence/presence-seeds/${seedId}/qr-kit/png`;
            push({
              kind: 'qr_artifact',
              ref: `claim_qr_kit:${seedId}`,
              campaign_id: null,
              title: `Claim QR kit · ${kit.businessName}`,
              text: kit.claimUrl,
              variants: [
                { channel: 'mail', url: kit.qrUrl, download_url: png },
                { channel: 'walkin', url: kit.qrUrlWalkin, download_url: `${png}?variant=walkin` },
                { channel: 'social', url: kit.qrUrlSocial, download_url: `${png}?variant=social` },
                { channel: 'email', url: kit.qrUrlEmail, download_url: `${png}?variant=email` },
              ],
            });
          }
        } catch {
          // No active claim token — no claim kit
        }
        try {
          const reportKit = await SeedReportDeliveryService.getReportKitMeta(seedId, ctx);
          if (reportKit) {
            const png = `${api}/api/admin/directory-presence/presence-seeds/${seedId}/report-qr-kit/png`;
            const variants = [
              ['in_person', reportKit.qrUrlInPerson],
              ['phone', reportKit.qrUrlPhone],
              ['email', reportKit.qrUrlEmail],
              ['social', reportKit.qrUrlSocial],
              ['text', reportKit.qrUrlText],
            ] as const;
            push({
              kind: 'qr_artifact',
              ref: `report_qr_kit:${seedId}`,
              campaign_id: null,
              title: `Report QR kit · ${reportKit.businessName}`,
              text: reportKit.reportPreviewUrl,
              variants: variants.map(([channel, url]) => ({
                channel,
                url,
                download_url: `${png}?channel=${channel}`,
              })),
            });
          }
        } catch {
          // No published report — no report kit
        }
      }

      const channels = await this.resolveChannels(scope).catch(() => ({
        phone: null,
        email: null,
        whatsapp: null,
        website: null,
        socials: [],
        source: 'none' as const,
      }));

      // Analyst-artifact readiness — which lanes already carry a validated
      // artifact row vs. ride the deterministic floor. Informational only
      // (the drawer checklist); fragment sourcing above stays floor-or-
      // artifact per kind regardless of what this reports.
      const readiness: ArtifactReadiness = {
        engagement_brief: false,
        outreach_hooks: false,
        call_script: false,
        announce_draft: false,
      };
      if (ids.length) {
        try {
          const artifactRows = await this.prisma.mkt_audits_list.findMany({
            where: { campaign_id: { in: ids }, platform: { in: [...ARTIFACT_PLATFORMS] } },
            select: { platform: true },
            distinct: ['platform'],
          });
          for (const r of artifactRows as any[]) {
            if (r.platform in readiness) (readiness as any)[r.platform] = true;
          }
        } catch {
          // Best-effort — a failed read degrades to all-floor reporting.
        }
      }

      return { fragments, channels, readiness };
    } catch (error) {
      logger.error('Failed to list composer fragments', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Channel targets (API mirror of web resolveProspectChannels) ──────

  private async resolveChannels(scope: Awaited<ReturnType<ProspectComposeServiceClass['resolveScope']>>): Promise<ProspectChannels> {
    const { entry, seedId, primaryCampaignId, campaignById } = scope;
    const snap: Record<string, any> = ((entry as any).business_snapshot ?? {}) as Record<string, any>;
    const nap: Record<string, any> = (snap.verified_nap ?? snap.nap ?? {}) as Record<string, any>;
    const campaign: any = primaryCampaignId ? campaignById.get(primaryCampaignId) : null;

    let listing: any = null;
    if (seedId) {
      try {
        const rows = await this.prisma.$queryRaw<any[]>`
          SELECT dl.phone, dl.email, dl.website, dl.whatsapp_number
          FROM directory_presence_seeds dps
          LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
          WHERE dps.id = ${seedId}
          LIMIT 1
        `;
        listing = rows[0] ?? null;
      } catch {
        listing = null;
      }
    }

    const ladder: Array<{ channel?: string; contact?: string }> = Array.isArray((entry as any).channel_sequence)
      ? ((entry as any).channel_sequence as any[])
      : [];
    const rungContact = (channels: string[]): string | null => {
      const r = ladder.find((x) => x && channels.includes(String(x.channel)) && x.contact);
      return r?.contact ? String(r.contact) : null;
    };

    const socialList = (value: any): { platform: string; url: string }[] => {
      if (!Array.isArray(value)) return [];
      return value
        .map((p: any) => ({
          platform: typeof p?.platform === 'string' ? p.platform : '',
          url: typeof p?.url === 'string' ? p.url : '',
        }))
        .filter((p) => p.url);
    };

    const campaignSocials = socialList(campaign?.social_profiles);
    const snapshotSocials = socialList(snap.social_profiles);
    const fromCampaign = !!(
      campaign?.phone || campaign?.whatsapp_number || campaign?.email || campaign?.website_url || campaignSocials.length
    );

    const pick = (...vals: any[]): string | null =>
      vals.map((v) => String(v ?? '').trim()).find(Boolean) || null;

    return {
      phone: pick(
        campaign?.phone,
        nap.phone,
        snap.phone,
        snap.business_phone,
        rungContact(['call', 'sms']),
        listing?.phone,
      ),
      email: pick(
        campaign?.email,
        nap.email,
        snap.email,
        rungContact(['email']),
        listing?.email,
      ),
      whatsapp: pick(
        campaign?.whatsapp_number,
        nap.whatsapp,
        snap.whatsapp_number,
        snap.whatsapp,
        listing?.whatsapp_number,
        rungContact(['whatsapp']),
      ),
      website: pick(
        campaign?.website_url,
        nap.website,
        typeof snap.website === 'string' ? snap.website : snap.website?.url,
        rungContact(['form']),
        listing?.website,
      ),
      socials: campaignSocials.length ? campaignSocials : snapshotSocials,
      source: fromCampaign ? 'campaign' : (Object.keys(snap).length ? 'snapshot' : 'none'),
    };
  }

  // ─── Compose (pending draft on the primary campaign) ─────────────────

  async compose(prospectId: string, input: ComposeInput, ctx?: RequestCtx): Promise<ComposedDraft> {
    try {
      if (!input || !Array.isArray(input.blocks) || input.blocks.length === 0) {
        throw new ValidationError('blocks are required');
      }
      const channel = input.channel;
      if (!CANONICAL_CHANNELS.includes(channel)) {
        throw new ValidationError(`Invalid channel: ${channel}`);
      }
      if (input.mode === 'send_now') {
        // send_now goes through sendNow() — compose stays draft-only.
        throw new ValidationError('send_now_not_enabled');
      }

      const scope = await this.resolveScope(prospectId);
      if (!scope.primaryCampaignId) {
        // Seed-only prospects have no pending ledger (§4.3) — P1 copy-only.
        throw new ConflictError('no_campaign');
      }

      const blocks: ComposeBlock[] = input.blocks
        .map((b) => ({
          kind: String(b?.kind ?? 'other'),
          ref: b?.ref ? String(b.ref) : undefined,
          text: String(b?.text ?? '').trim(),
        }))
        .filter((b) => b.text);
      if (!blocks.length) throw new ValidationError('empty_message');

      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: scope.primaryCampaignId },
        select: { id: true, stage: true },
      });
      if (!campaign) throw new NotFoundError('Campaign not found');

      const body = blocks.map((b) => b.text).join('\n\n');
      const refs = blocks.filter((b) => b.ref).map((b) => ({ kind: b.kind, ref: b.ref as string }));
      const previewToken = firstGalleryToken(blocks);
      const outcome = input.outcome ?? defaultOutcomeForChannel(channel);
      const rawChannel = canonicalToCampaignChannel(channel);

      const log = await MarketingOutreachService.getInstance().logContact(
        {
          campaignId: campaign.id,
          contactChannel: rawChannel as any,
          contactDate: new Date().toISOString().slice(0, 10),
          outcome,
          notes: 'Composed message — pending operator send',
          messageSnapshot: body,
          messageSubject: channel === 'email' ? (input.subject?.trim() || undefined) : undefined,
          previewToken: previewToken ?? undefined,
          contactedBy: ctx?.userId ?? 'operator',
          deliveryStatus: 'pending',
          compositionRefs: refs,
        },
        ctx,
      );

      return this.toDraft(log, channel);
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to compose prospect message', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Edit a pending/failed draft ─────────────────────────────────────

  async updateDraft(
    prospectId: string,
    draftId: string,
    input: Partial<ComposeInput>,
    ctx?: RequestCtx,
  ): Promise<ComposedDraft> {
    try {
      const scope = await this.resolveScope(prospectId);
      const log = await this.loadScopedDraft(scope, draftId);
      if (log.delivery_status === 'sent') throw new ConflictError('already_sent');

      const data: Record<string, any> = {};
      let channel = normalizeChannel(log.contact_channel) as CanonicalChannel;

      if (input.channel) {
        if (!CANONICAL_CHANNELS.includes(input.channel)) {
          throw new ValidationError(`Invalid channel: ${input.channel}`);
        }
        channel = input.channel;
        data.contact_channel = canonicalToCampaignChannel(channel);
      }
      if (input.blocks) {
        const blocks: ComposeBlock[] = input.blocks
          .map((b) => ({
            kind: String(b?.kind ?? 'other'),
            ref: b?.ref ? String(b.ref) : undefined,
            text: String(b?.text ?? '').trim(),
          }))
          .filter((b) => b.text);
        if (!blocks.length) throw new ValidationError('empty_message');
        data.message_snapshot = blocks.map((b) => b.text).join('\n\n');
        data.composition_refs = blocks.filter((b) => b.ref).map((b) => ({ kind: b.kind, ref: b.ref as string }));
        // Clearing the last gallery link must clear the carry-through too.
        data.preview_token = firstGalleryToken(blocks);
      }
      if (input.subject !== undefined) {
        data.message_subject = input.subject?.trim() || null;
      }
      if (input.outcome) data.outcome = input.outcome;

      if (Object.keys(data).length === 0) {
        return this.toDraft(log, channel);
      }

      const updated = await this.prisma.mkt_outreach_log.update({
        where: { id: draftId },
        data,
      });
      return this.toDraft(updated, channel);
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to update composed draft', ctx, {
        error: (error as Error).message,
        prospectId,
        draftId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Dispatch (shared rail — OutreachDispatchService §4.3) ───────────

  async sendDraft(
    prospectId: string,
    draftId: string,
    overrides: SendDraftOverrides = {},
    ctx?: RequestCtx,
  ): Promise<SendDraftResult> {
    try {
      const scope = await this.resolveScope(prospectId);
      const log = await this.loadScopedDraft(scope, draftId);
      const channel = normalizeChannel(log.contact_channel);
      if (log.delivery_status === 'sent') {
        return { success: false, channel, error: 'already_sent' };
      }

      // Composed email recipient comes from the resolved prospect channels
      // (never the recovery dispute-intake owner — the shared dispatch
      // keeps that fallback recovery-only). Recovery rows are detected
      // structurally (intakeKind in message_snapshot), not by notes text.
      const isRecovery = isRecoverySnapshot(log.message_snapshot);
      let to = overrides.to;
      if (!isRecovery && log.contact_channel === 'email' && !to) {
        const channels = await this.resolveChannels(scope).catch(() => null);
        to = channels?.email ?? undefined;
      }

      const result = await OutreachDispatchService.dispatchPendingDraft(
        log.id,
        {
          campaignId: log.campaign_id,
          to,
          subject: overrides.subject,
          body: overrides.body,
          outcome: overrides.outcome,
        },
        ctx,
      );
      return {
        success: result.success,
        channel,
        to: result.to,
        attempts: result.attempts,
        error: result.error,
      };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to dispatch composed draft', ctx, {
        error: (error as Error).message,
        prospectId,
        draftId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Send-now (P2) — campaign: compose → dispatch; seed-only: email ──

  async sendNow(
    prospectId: string,
    input: ComposeInput,
    ctx?: RequestCtx,
  ): Promise<{
    mode: 'send_now';
    sent: true;
    touch_id?: string;
    draft?: ComposedDraft;
  }> {
    try {
      if (!input || !Array.isArray(input.blocks) || input.blocks.length === 0) {
        throw new ValidationError('blocks are required');
      }
      if (!CANONICAL_CHANNELS.includes(input.channel)) {
        throw new ValidationError(`Invalid channel: ${input.channel}`);
      }
      const blocks: ComposeBlock[] = input.blocks
        .map((b) => ({
          kind: String(b?.kind ?? 'other'),
          ref: b?.ref ? String(b.ref) : undefined,
          text: String(b?.text ?? '').trim(),
        }))
        .filter((b) => b.text);
      if (!blocks.length) throw new ValidationError('empty_message');

      const scope = await this.resolveScope(prospectId);

      // Campaign-scoped: compose the pending draft, then dispatch it.
      if (scope.primaryCampaignId) {
        const draft = await this.compose(prospectId, { ...input, mode: 'draft' }, ctx);
        const result = await this.sendDraft(
          prospectId,
          draft.id,
          { subject: input.subject, outcome: input.outcome },
          ctx,
        );
        if (!result.success) {
          throw new ValidationError(result.error || 'send_failed');
        }
        return { mode: 'send_now', sent: true, draft };
      }

      // Seed-only: send-now email writes the seed touch itself (§4.3).
      if (input.channel !== 'email') {
        throw new ValidationError('email_channel_required_for_send_now');
      }
      if (!scope.seedId) throw new NotFoundError('Seed not found for this prospect');
      const channels = await this.resolveChannels(scope);
      if (!channels.email) throw new ValidationError('no_email_destination');

      const body = blocks.map((b) => b.text).join('\n\n');
      const refs = blocks.filter((b) => b.ref).map((b) => ({ kind: b.kind, ref: b.ref as string }));
      const subject =
        input.subject?.trim()
        || `Message for ${(scope.entry as any).business_name || (scope.entry as any).title || 'your business'}`;

      const sent = await SeedAnnounceService.sendSeedEmail(
        scope.seedId,
        { to: channels.email, subject, body, compositionRefs: refs },
        { actorType: 'user', actorId: ctx?.userId },
      );
      if (!sent.sent) {
        throw new ValidationError(sent.error || 'send_failed');
      }
      return { mode: 'send_now', sent: true, touch_id: sent.touch_id };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to send prospect message now', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Test send (mirrors the announce modal's Test send pattern) ──────

  /**
   * Send a [TEST] copy of the composed message to an operator-entered
   * recipient without writing anything — no draft row, no seed touch, no
   * rollups, no checklist bridge. Mirrors SendAnnounceEmailModal's test
   * mode: the operator verifies copy/rendering before the live send.
   */
  async testSend(
    prospectId: string,
    input: TestSendInput,
    ctx?: RequestCtx,
  ): Promise<TestSendResult> {
    try {
      if (!input || !Array.isArray(input.blocks) || input.blocks.length === 0) {
        throw new ValidationError('blocks are required');
      }
      const to = input.to?.trim();
      if (!to) throw new ValidationError('test recipient is required');
      const blocks = input.blocks
        .map((b) => ({
          kind: String(b?.kind ?? 'other'),
          ref: b?.ref ? String(b.ref) : undefined,
          text: String(b?.text ?? '').trim(),
        }))
        .filter((b) => b.text);
      if (!blocks.length) throw new ValidationError('empty_message');

      const scope = await this.resolveScope(prospectId);
      const body = blocks.map((b) => b.text).join('\n\n');
      const baseSubject =
        input.subject?.trim()
        || `Message for ${(scope.entry as any).business_name || (scope.entry as any).title || 'your business'}`;
      const subject = baseSubject.startsWith('[TEST]') ? baseSubject : `[TEST] ${baseSubject}`;

      const escaped = body
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const html = escaped
        .split(/\n{2,}/)
        .map((para) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
        .join('\n');

      const { emailService } = await import('./email-service.js');
      const result = await emailService.sendEmail({
        to,
        from: unifiedConfig.emailReplyTo,
        replyTo: unifiedConfig.emailReplyTo,
        subject,
        html,
        text: body,
      });
      if (!result.success) {
        return { sent: false, test: true, to, error: result.error || 'Email send failed' };
      }
      logger.info('Composer test email sent', ctx, { prospectId, to });
      return { sent: true, test: true, to };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to send composer test email', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  // ─── Issue summary (AI analyst + dual execution, §3.3) ───────────────
  //
  // "Summarize issues" merges the operator's current message copy with the
  // prospect's analyst artifacts (engagement brief, business_analysis audit,
  // fragments) into one prioritized summary block. Mirrors the briefing /
  // engagement-brief dual-execution pattern: AI run in-platform, or render
  // the prompt → run in an external LLM → import the validated JSON result.

  async renderIssueSummaryPrompt(
    prospectId: string,
    input: IssueSummaryInput = {},
    ctx?: RequestCtx,
  ): Promise<{ renderedPrompt: string }> {
    try {
      const { prompt } = await this.buildIssueSummaryPrompt(prospectId, input, ctx);
      return { renderedPrompt: prompt };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to render issue summary prompt', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  async runIssueSummary(
    prospectId: string,
    input: IssueSummaryInput = {},
    ctx?: RequestCtx,
  ): Promise<IssueSummaryResult> {
    try {
      const { prompt } = await this.buildIssueSummaryPrompt(prospectId, input, ctx);
      const chatConfig = await aiProviderFactory.getChatConfig();
      const result = await chatConfig.provider.generateChatCompletion({
        model: unifiedConfig.marketingOpsAiModel || chatConfig.model,
        messages: [
          {
            role: 'system',
            content:
              'You are a marketing analyst writing an issue summary for a local-business outreach message. Follow the prompt instructions precisely and return valid JSON.',
          },
          { role: 'user', content: prompt },
        ],
        maxTokens: 2000,
        temperature: 0.4,
      });
      const parsed = this.parseIssueSummaryOutput(result.content ?? '', false);
      if (!parsed) {
        throw new ValidationError(
          'The AI response did not contain a usable issue summary. Try the External lane.',
        );
      }
      return { ...parsed, mode: 'ai' };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to run issue summary', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  async importIssueSummary(
    prospectId: string,
    input: { rawOutput: string },
    ctx?: RequestCtx,
  ): Promise<IssueSummaryResult> {
    try {
      // Validate the prospect exists before parsing so a bad id is a 404,
      // not a validation error.
      await this.resolveScope(prospectId);
      const raw = String(input?.rawOutput ?? '').trim();
      if (!raw) throw new ValidationError('rawOutput is required');
      const parsed = this.parseIssueSummaryOutput(raw, true);
      if (!parsed) {
        throw new ValidationError(
          'External output must be JSON matching the issue summary schema.',
        );
      }
      return { ...parsed, mode: 'external' };
    } catch (error) {
      if (
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      logger.error('Failed to import issue summary', ctx, {
        error: (error as Error).message,
        prospectId,
      });
      throw this.handleError(error, ctx);
    }
  }

  private async buildIssueSummaryPrompt(
    prospectId: string,
    input: IssueSummaryInput,
    ctx?: RequestCtx,
  ): Promise<{ prompt: string; variables: Record<string, string> }> {
    const variables = await this.buildIssueSummaryContext(prospectId, input, ctx);
    const body = await this.loadIssueSummaryTemplateBody();
    const rendered = this.renderIssueSummaryBody(body, variables);
    const schemaEntry = resolveOutputSchema(PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME);
    const suffix = schemaEntry?.promptSuffix ?? PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX;
    return { prompt: rendered + suffix, variables };
  }

  private async loadIssueSummaryTemplateBody(): Promise<string> {
    try {
      const tpl = await this.prisma.mkt_prompt_templates_list.findUnique({
        where: { id: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID },
      });
      if (tpl?.is_active && typeof tpl.body === 'string' && tpl.body.trim()) {
        return tpl.body;
      }
    } catch {
      // fall through to the bundled default body
    }
    return PROSPECT_ISSUE_SUMMARY_DEFAULT_BODY;
  }

  private renderIssueSummaryBody(body: string, variables: Record<string, string>): string {
    let rendered = body;
    for (const [key, value] of Object.entries(variables)) {
      rendered = rendered.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), value);
    }
    return rendered;
  }

  private parseIssueSummaryOutput(
    raw: string,
    strict: boolean,
  ): { summary: string; issues: IssueSummaryIssue[] } | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    let lastError: string | null = null;
    for (const candidate of extractJsonCandidates(text)) {
      try {
        const parsed = JSON.parse(stripLlmJsonArtifacts(candidate));
        const result = prospectIssueSummarySchema.safeParse(parsed);
        if (!result.success) {
          lastError = result.error.issues
            .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
            .join('; ');
          continue;
        }
        const summary = String(result.data.summary ?? '').trim();
        if (!summary) continue;
        return {
          summary,
          issues: (result.data.issues ?? [])
            .map((i) => ({
              issue: String(i.issue ?? '').trim(),
              why_it_matters: i.why_it_matters ?? null,
              priority: i.priority ?? null,
            }))
            .filter((i) => i.issue),
        };
      } catch (err) {
        lastError = (err as Error).message;
      }
    }
    if (strict) {
      throw new ValidationError(
        `External output must be JSON matching the issue summary schema${lastError ? ` (${lastError})` : ''}.`,
      );
    }
    // AI lane convenience: accept plain-text summary output when the model
    // ignored the JSON contract.
    const plain = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    if (plain && !plain.startsWith('{')) {
      return { summary: plain, issues: [] };
    }
    return null;
  }

  private async buildIssueSummaryContext(
    prospectId: string,
    input: IssueSummaryInput,
    ctx?: RequestCtx,
  ): Promise<Record<string, string>> {
    const scope = await this.resolveScope(prospectId);
    const { entry, primaryCampaignId, campaignIds, campaigns, campaignById } = scope;
    const snap = ((entry as any).business_snapshot ?? {}) as Record<string, any>;
    const primary: any = primaryCampaignId ? campaignById.get(primaryCampaignId) : campaigns[0];

    const businessName =
      (entry as any).business_name || primary?.business_name || snap.name || snap.business_name || '';
    const category = (entry as any).category || snap.category || '';
    const city = (entry as any).city || snap.city || '';
    const state = (entry as any).state || snap.state || '';

    const campaignTitleById = new Map<string, string>();
    for (const c of campaigns as any[]) {
      campaignTitleById.set(c.id, c.title || c.business_name || c.id);
    }

    const identityLines: string[] = [];
    const nap = (snap.verified_nap ?? snap.nap ?? {}) as Record<string, any>;
    const address = snap.address || snap.formatted_address || nap.address;
    if (address) identityLines.push(`address: ${address}`);
    const website = snap.website || snap.website_url || nap.website || primary?.website_url;
    if (website) identityLines.push(`website: ${website}`);
    const phone = snap.phone || snap.business_phone || nap.phone || primary?.phone;
    if (phone) identityLines.push(`phone: ${phone}`);
    if ((entry as any).rating != null) {
      identityLines.push(
        `rating: ${(entry as any).rating}${(entry as any).review_count != null ? ` (${(entry as any).review_count} reviews)` : ''}`,
      );
    }

    const sections: string[] = [];
    if (identityLines.length) {
      sections.push(`### Business profile\n${identityLines.join('\n')}`);
    }
    if (campaigns.length > 1) {
      const siblingLines = (campaigns as any[]).map((c) => {
        const bits = [campaignTitleById.get(c.id) || c.id];
        if (c.stage) bits.push(`stage: ${c.stage}`);
        if (c.id === primaryCampaignId) bits.push('primary');
        return `- ${bits.join(' | ')}`;
      });
      sections.push(`### Campaign siblings\n${siblingLines.join('\n')}`);
    }

    // Engagement briefs — latest per campaign, primary first, capped at 3.
    if (campaignIds.length) {
      try {
        const rows = await this.prisma.mkt_audits_list.findMany({
          where: { campaign_id: { in: campaignIds }, platform: 'engagement_brief' },
          orderBy: { created_at: 'desc' },
          take: 12,
        });
        const latestByCampaign = new Map<string, any>();
        for (const row of rows as any[]) {
          if (!latestByCampaign.has(row.campaign_id)) latestByCampaign.set(row.campaign_id, row);
        }
        const orderedIds = [
          ...(primaryCampaignId ? [primaryCampaignId] : []),
          ...campaignIds.filter((id) => id !== primaryCampaignId),
        ];
        for (const cid of orderedIds) {
          const brief = latestByCampaign.get(cid);
          if (!brief) continue;
          sections.push(
            this.formatIssueSummaryBrief(brief, campaignTitleById.get(cid) || cid),
          );
          if (sections.filter((s) => s.startsWith('#### Engagement brief')).length >= 3) break;
        }
      } catch {
        // Best-effort — brief context is optional
      }
    }

    // Business analysis audit (sibling-aware) — the evidence layer.
    const auditOrder = [
      ...(primaryCampaignId ? [primaryCampaignId] : []),
      ...campaignIds.filter((id) => id !== primaryCampaignId),
    ];
    for (const cid of auditOrder) {
      try {
        const latest = await BusinessContextService.getLatestAuditData(cid, ctx);
        if (latest?.auditData) {
          sections.push(this.formatIssueSummaryAudit(latest.auditData, latest.auditId));
          break;
        }
      } catch {
        // Try the next sibling
      }
    }

    const { fragments } = await this.listFragments(prospectId, ISSUE_SUMMARY_FRAGMENT_KINDS, ctx);

    return {
      business_name: String(businessName || 'the business'),
      category: String(category || ''),
      city: String(city || ''),
      state: String(state || ''),
      analyst_context: sections.join('\n\n') || '(no analyst artifacts available)',
      message_copy: this.formatIssueSummaryMessageCopy(input.blocks),
      fragment_inventory: this.formatIssueSummaryFragments(
        fragments,
        input.campaignFilter,
        campaignTitleById,
        campaigns.length > 1,
      ),
    };
  }

  private formatIssueSummaryBrief(brief: any, campaignLabel: string): string {
    const d = (brief?.audit_data ?? {}) as any;
    const lines: string[] = [`#### Engagement brief — ${campaignLabel}`];
    const shape = d.engagement_shape ?? {};
    if (d.side?.value) {
      lines.push(
        `side: ${d.side.value}${typeof d.side.density_score === 'number' ? ` (density ${d.side.density_score})` : ''}`,
      );
    }
    if (shape.lead_with) lines.push(`lead_with: ${shape.lead_with}`);
    if (shape.primary_hook_ref) lines.push(`primary_hook_ref: ${shape.primary_hook_ref}`);

    const pains = Array.isArray(d.pains) ? d.pains.slice(0, 8) : [];
    if (pains.length) {
      lines.push('ranked pains:');
      pains.forEach((p: any, i: number) => {
        const bits = [
          p.ref_id ? `[${p.ref_id}]` : `[#${i + 1}]`,
          p.severity ? `(${p.severity})` : '',
          p.business_consequence ? `consequence: ${p.business_consequence}` : '',
          p.regular ? `say: ${p.regular}` : '',
          p.hook ? `hook: ${p.hook}` : '',
          p.fix ? `fix: ${p.fix}` : '',
          p.domain ? `domain: ${p.domain}` : '',
          p.visibility ? `visibility: ${p.visibility}` : '',
        ].filter(Boolean);
        if (bits.length) lines.push(`- ${bits.join(' | ')}`);
      });
    }

    const assets = Array.isArray(d.assets) ? d.assets.slice(0, 6) : [];
    if (assets.length) {
      lines.push('assets:');
      for (const a of assets) {
        const bits = [
          a.asset ? `${a.asset}` : '',
          a.how_to_use ? `how_to_use: ${a.how_to_use}` : '',
          a.underexposure === true ? 'underexposed' : '',
          a.visibility ? `visibility: ${a.visibility}` : '',
        ].filter(Boolean);
        if (bits.length) lines.push(`- ${bits.join(' | ')}`);
      }
    }

    const fits = Array.isArray(d.capability_fits) ? d.capability_fits.slice(0, 6) : [];
    if (fits.length) {
      lines.push('capability_fits:');
      for (const f of fits) {
        const bits = [
          f.capability ? `${f.capability}` : '',
          f.addresses_ref ? `addresses: ${f.addresses_ref}` : '',
          f.why_it_fits ? `why: ${f.why_it_fits}` : '',
        ].filter(Boolean);
        if (bits.length) lines.push(`- ${bits.join(' | ')}`);
      }
    }

    const doNotClaim = Array.isArray(shape.do_not_claim) ? shape.do_not_claim.slice(0, 8) : [];
    if (doNotClaim.length) {
      lines.push(`do_not_claim: ${doNotClaim.join(' | ')}`);
    }
    return lines.join('\n');
  }

  private formatIssueSummaryAudit(auditData: any, auditId: string): string {
    const lines: string[] = [`#### Business analysis audit (${auditId})`];
    if (typeof auditData.summary === 'string' && auditData.summary.trim()) {
      lines.push(`summary: ${truncate(auditData.summary.trim(), 1500)}`);
    }
    if (typeof auditData.public_narrative === 'string' && auditData.public_narrative.trim()) {
      lines.push(`public_narrative: ${truncate(auditData.public_narrative.trim(), 1200)}`);
    }
    const problems = Array.isArray(auditData.outreach_problems)
      ? auditData.outreach_problems.slice(0, 8)
      : [];
    if (problems.length) {
      lines.push('outreach_problems (ranked):');
      for (const p of problems) {
        const bits = [
          p.problem ? `problem: ${p.problem}` : '',
          p.regular ? `regular: ${p.regular}` : '',
          p.hook ? `hook: ${p.hook}` : '',
          p.solution ? `solution: ${p.solution}` : '',
          p.evidence ? `evidence: ${p.evidence}` : '',
        ].filter(Boolean);
        if (bits.length) lines.push(`- ${bits.join(' | ')}`);
      }
    }
    const benefits = Array.isArray(auditData.benefits) ? auditData.benefits.slice(0, 8) : [];
    if (benefits.length) {
      lines.push('benefits:');
      for (const b of benefits) {
        const text = typeof b === 'string' ? b : JSON.stringify(b);
        if (text) lines.push(`- ${truncate(text, 400)}`);
      }
    }
    const hook =
      auditData.alignment_scoring?.primary_outreach_hook ?? auditData.primary_outreach_hook;
    if (typeof hook === 'string' && hook.trim()) {
      lines.push(`primary_outreach_hook: ${hook.trim()}`);
    }
    const signals = Array.isArray(auditData.detected_signals)
      ? auditData.detected_signals.slice(0, 15)
      : [];
    if (signals.length) {
      const codes = signals
        .map((s: any) => (typeof s === 'string' ? s : s?.code ?? s?.signal ?? ''))
        .filter(Boolean);
      if (codes.length) lines.push(`detected_signals: ${codes.join(', ')}`);
    }
    return lines.join('\n');
  }

  private formatIssueSummaryMessageCopy(blocks?: ComposeBlock[]): string {
    const clean = (blocks ?? [])
      .map((b) => ({
        kind: String(b?.kind ?? 'other'),
        ref: b?.ref ? String(b.ref) : undefined,
        text: String(b?.text ?? '').trim(),
      }))
      .filter((b) => b.text.length > 0);
    if (!clean.length) {
      return '(no blocks composed yet — derive the issues from the analyst context and fragment inventory below)';
    }
    return clean
      .map((b, i) => {
        const label = `${b.kind}${b.ref ? ` · ${b.ref}` : ''}`;
        return `[Block ${i + 1} · ${label}]\n${b.text}`;
      })
      .join('\n\n');
  }

  private formatIssueSummaryFragments(
    fragments: CommsFragment[],
    campaignFilter: string | null | undefined,
    campaignTitleById: Map<string, string>,
    multiCampaign: boolean,
  ): string {
    const filtered =
      campaignFilter && campaignFilter !== 'all'
        ? fragments.filter((f) => f.campaign_id === campaignFilter || f.campaign_id == null)
        : fragments;
    if (!filtered.length) return '(no fragments available)';

    const byKind = new Map<string, CommsFragment[]>();
    for (const f of filtered) {
      const list = byKind.get(f.kind) ?? [];
      list.push(f);
      byKind.set(f.kind, list);
    }

    const MAX_ITEMS = 40;
    let count = 0;
    const sections: string[] = [];
    for (const kind of ISSUE_SUMMARY_FRAGMENT_KINDS) {
      if (count >= MAX_ITEMS) break;
      const items = byKind.get(kind);
      if (!items?.length) continue;
      const lines: string[] = [];
      for (const f of items) {
        if (count >= MAX_ITEMS) break;
        const campaignTag =
          multiCampaign && f.campaign_id
            ? ` [${campaignTitleById.get(f.campaign_id) ?? f.campaign_id}]`
            : '';
        const extras = (f.options ?? [])
          .map((opt) => `${opt.label}: ${truncate(opt.text, 300)}`)
          .join(' | ');
        lines.push(
          `- ${f.title}${campaignTag}: ${truncate(f.text, 500)}${extras ? ` (${extras})` : ''}`,
        );
        count++;
      }
      if (lines.length) {
        sections.push(`### ${ISSUE_SUMMARY_KIND_LABELS[kind] ?? kind}\n${lines.join('\n')}`);
      }
    }
    return sections.join('\n\n') || '(no fragments available)';
  }

  // ─── Helpers ─────────────────────────────────────────────────────────

  private async loadScopedDraft(
    scope: Awaited<ReturnType<ProspectComposeServiceClass['resolveScope']>>,
    draftId: string,
  ): Promise<any> {
    const log = await this.prisma.mkt_outreach_log.findUnique({ where: { id: draftId } });
    if (!log) throw new NotFoundError(`Draft ${draftId} not found`);
    if (!scope.campaignIds.includes(log.campaign_id)) {
      throw new NotFoundError(`Draft ${draftId} not found for this prospect`);
    }
    return log;
  }

  private toDraft(log: any, channel: string): ComposedDraft {
    return {
      id: log.id,
      campaign_id: log.campaign_id,
      channel: normalizeChannel(log.contact_channel) || channel,
      raw_channel: log.contact_channel,
      subject: log.message_subject ?? null,
      body: log.message_snapshot ?? '',
      delivery_status: log.delivery_status ?? 'pending',
      composition_refs: Array.isArray(log.composition_refs)
        ? (log.composition_refs as Array<{ kind: string; ref: string }>)
        : [],
      notes: log.notes ?? null,
      created_at: log.created_at ? new Date(log.created_at).toISOString() : null,
    };
  }
}

export const ProspectComposeService = ProspectComposeServiceClass.getInstance();
export default ProspectComposeService;
