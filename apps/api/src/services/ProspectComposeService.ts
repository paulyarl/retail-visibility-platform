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
  | 'cascade_step' | 'link' | 'qr_artifact';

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

// Canonical → per-ledger raw vocabulary (§4.4). Social collapses to one
// canonical value: campaign `social`, seed `social_dm`. `text` is not a
// vocabulary value anywhere — use `sms`.
const CAMPAIGN_CHANNEL_MAP: Record<CanonicalChannel, string> = {
  phone: 'phone',
  email: 'email',
  sms: 'other',
  whatsapp: 'whatsapp',
  messenger: 'messenger',
  social: 'social',
  in_person: 'in_person',
  mail: 'other',
  form: 'website',
  website: 'website',
  referral: 'other',
  other: 'other',
};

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
  return CAMPAIGN_CHANNEL_MAP[channel] ?? 'other';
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
  ): Promise<{ fragments: CommsFragment[]; channels: ProspectChannels }> {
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

      // ── Hook library ───────────────────────────────────────────────
      if (want('hook') && primaryCampaignId) {
        try {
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
        } catch {
          // Hook suggestions are best-effort
        }
      }

      // ── Call-script stages (both generators) ───────────────────────
      if (want('call_script_stage')) {
        if (primaryCampaignId) {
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
        if (seedId) {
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

      // ── Announce draft (dry run — never mints) ─────────────────────
      if (want('announce_draft') && seedId) {
        try {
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

      return { fragments, channels };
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
        // Seed-only send-now lands in P2; campaign sends go compose → send.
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
        const previewToken = firstGalleryToken(blocks);
        if (previewToken) data.preview_token = previewToken;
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
      // keeps that fallback recovery-only). Recovery rows keep their own
      // recipient chain.
      const isRecovery = /Recovery cascade|Recovery resolution delivery/.test(log.notes ?? '');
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
