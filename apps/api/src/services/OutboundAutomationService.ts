/**
 * OutboundAutomationService — operator control plane for automated outgoing
 * messages (spec: docs/LocalBiz/OUTBOUND_AUTOMATION_CONTROL_SPEC.md).
 *
 * The registry below is the inventory: every automated/semi-automated sender
 * that emits platform email, its trigger points, and what the dashboard can
 * do with it. `outbound_automation_controls` (migration 448) carries the
 * operative state per sender:
 *
 *   enabled        — the gate. Automated send paths call isEnabled() before
 *                    emitting and short-circuit via recordSuppressed().
 *   approved_at/by — the review stamp. Senders that shipped enabled but were
 *                    never reviewed render as "unreviewed" on the dashboard.
 *   suppressed_*   — counters bumped each time the gate swallows a send, so
 *                    a dark sender leaves a visible trail.
 *
 * Grandfathering: existing live senders ship enabled=true, approved_at=NULL.
 * New senders register with defaultEnabled=false so automation can't go out
 * before an operator has reviewed the copy and flipped it on.
 *
 * Test + preview mirror the announce-email convention (sendAnnounceEmail):
 * `[TEST]` subject prefix, no state stamps — the send lands in the operator's
 * inbox exactly as a recipient would see it.
 */

import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';

export type SenderCategory = 'automated' | 'transactional' | 'operator';

export interface SenderDefinition {
  key: string;
  label: string;
  description: string;
  channel: 'email';
  /** automated = platform fires without an operator click; operator = sent
   *  from a cockpit gesture; transactional = fired by a user-facing flow. */
  category: SenderCategory;
  /** When true the send path consults the enabled gate. */
  gated: boolean;
  /** Human-readable firing points for the dashboard. */
  triggers: string[];
  /** When a control row has to be created lazily (first sight), this is the
   *  enabled value it lands with. Already-live senders: true. */
  defaultEnabled: boolean;
  capabilities: {
    /** Compose + return subject/html/text for a concrete seed — the announce
     *  modal's draft pattern. */
    draft: boolean;
    /** Send the composed email to an operator address with [TEST] prefix. */
    testSend: boolean;
  };
}

/**
 * The sender inventory. `gated` senders have a gate check wired in the send
 * path today; the rest are listed for visibility — their rows can be created
 * and reviewed but toggling is a no-op until a gate is wired.
 */
const REGISTRY: SenderDefinition[] = [
  {
    key: 'seed_owner_invite',
    label: 'Seed claim invite (per-seed)',
    description:
      'The automated "we did some homework on …" claim invite. Fires once per owner email on a published, unclaimed seed; idempotent via invite_email_sent_at/invite_email_sent_to.',
    channel: 'email',
    category: 'automated',
    gated: true,
    triggers: [
      'publish — after publishSeed completes (actorType: system)',
      'PATCH /presence-seeds/:id/outreach — owner_email write on a published seed',
      'POST /presence-seeds/owner-invite-sweep — operator sweep (batch/campaign/full)',
      'POST /presence-seeds/:id/send-owner-invite — manual per-seed send',
    ],
    defaultEnabled: true,
    capabilities: { draft: true, testSend: true },
  },
  {
    key: 'seed_group_invite',
    label: 'Seed claim invite (grouped chain)',
    description:
      'The single grouped send for seeds in a volunteered chain group whose members share one bound_email — one email naming every location with per-member claim links, then stamps all emailed members.',
    channel: 'email',
    category: 'automated',
    gated: true,
    triggers: [
      'invite evaluator route — when the seed sits in a volunteered group',
      'approveAndInvite — operator approve of an owner-submitted seed',
      'DirectorySuggestionService approve-as-chain',
      'POST /presence-seeds/:id/invite — operator mint gesture on a grouped seed',
    ],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'seed_claim_invite',
    label: 'Seed claim invite (approve path)',
    description:
      'The "your listing is ready to claim" email sent by approveAndInvite to a seed owner_email when no volunteered group applies.',
    channel: 'email',
    category: 'automated',
    gated: true,
    triggers: ['POST /presence-seeds/:id/approve — operator approve + invite'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'seed_announce_email',
    label: 'Seed announce email',
    description: 'The drafted announce/follow-up email — operator-composed and sent from the Send Announce Email modal (test mode built in).',
    channel: 'email',
    category: 'operator',
    gated: false,
    triggers: ['SendAnnounceEmailModal — operator send / follow-up'],
    defaultEnabled: true,
    capabilities: { draft: true, testSend: true },
  },
  {
    key: 'seed_custom_email',
    label: 'Seed composer send-now',
    description: 'sendSeedEmail — arbitrary subject/body composed in the communications hub and sent under the announce transport.',
    channel: 'email',
    category: 'operator',
    gated: false,
    triggers: ['Communications hub composer — operator send-now'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'suggestion_reply',
    label: 'Suggestion reply email',
    description: 'respondToSuggestion — acknowledges a submitted listing suggestion and ships claim + report links.',
    channel: 'email',
    category: 'operator',
    gated: false,
    triggers: ['Suggestions queue — operator reply gesture'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'claim_verification',
    label: 'Claim verification email',
    description: 'initiateClaim — the claim-token / confirmation-link email a visitor requests from a listing or claim page.',
    channel: 'email',
    category: 'transactional',
    gated: false,
    triggers: ['Public claim flow — visitor requests claim link'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'abandoned_cart',
    label: 'Abandoned cart recovery',
    description: 'AbandonedCartService — scheduled cart-recovery email.',
    channel: 'email',
    category: 'automated',
    gated: false,
    triggers: ['Scheduled job — cart idle threshold'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'billing_notification',
    label: 'Billing notifications',
    description: 'BillingNotificationService — subscription lifecycle notices (renewals, failures, dunning).',
    channel: 'email',
    category: 'transactional',
    gated: false,
    triggers: ['Subscription lifecycle events'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'transactional_commerce',
    label: 'Commerce transactional mail',
    description: 'Order receipts, order notifications, invoices, marketing receipts, merchant payout, platform-fee summaries, digital downloads — user-facing purchase flow mail.',
    channel: 'email',
    category: 'transactional',
    gated: false,
    triggers: ['Checkout / order / payout lifecycle events'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
  {
    key: 'intake_notifications',
    label: 'Intake & inquiry notifications',
    description: 'TenantInquiry, PlatformIntake, LeadIntake, PartnerLink, AdminEmail — internal/notification mail for intake flows.',
    channel: 'email',
    category: 'transactional',
    gated: false,
    triggers: ['Intake form submissions, partner-link lifecycle, admin notices'],
    defaultEnabled: true,
    capabilities: { draft: false, testSend: false },
  },
];

interface ControlRow {
  sender_key: string;
  enabled: boolean;
  approved_at: Date | null;
  approved_by: string | null;
  review_note: string | null;
  suppressed_count: number;
  last_suppressed_at: Date | null;
}

export interface SenderView extends SenderDefinition {
  enabled: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
  reviewNote: string | null;
  suppressedCount: number;
  lastSuppressedAt: string | null;
}

export class OutboundAutomationService {
  private static instance: OutboundAutomationService;
  static getInstance(): OutboundAutomationService {
    if (!OutboundAutomationService.instance) {
      OutboundAutomationService.instance = new OutboundAutomationService();
    }
    return OutboundAutomationService.instance;
  }

  getDefinition(key: string): SenderDefinition | null {
    return REGISTRY.find((s) => s.key === key) ?? null;
  }

  /** Read a control row; lazily create it with the registry default on first
   *  sight so the dashboard reflects every registered sender. */
  private async controlRow(def: SenderDefinition): Promise<ControlRow> {
    await prisma.$executeRaw`
      INSERT INTO outbound_automation_controls (sender_key, enabled)
      VALUES (${def.key}, ${def.defaultEnabled})
      ON CONFLICT (sender_key) DO NOTHING
    `;
    const rows = await prisma.$queryRaw<ControlRow[]>`
      SELECT * FROM outbound_automation_controls WHERE sender_key = ${def.key} LIMIT 1
    `;
    return rows[0];
  }

  /** The gate. Ungated or unknown senders always pass. */
  async isEnabled(key: string): Promise<boolean> {
    const def = this.getDefinition(key);
    if (!def || !def.gated) return true;
    try {
      return (await this.controlRow(def)).enabled;
    } catch (err: any) {
      // Controls table missing (migration not applied yet) — fail open so a
      // schema lag can't silently mute already-live senders.
      logger.warn('OutboundAutomationService.isEnabled: controls read failed (failing open)', undefined, {
        key, error: err?.message,
      });
      return true;
    }
  }

  /** Record a gate suppression — the dashboard trail that a dark sender
   *  swallowed sends instead of emitting them. */
  async recordSuppressed(key: string, meta?: Record<string, unknown>): Promise<void> {
    try {
      await prisma.$executeRaw`
        INSERT INTO outbound_automation_controls (sender_key, enabled, suppressed_count, last_suppressed_at)
        VALUES (${key}, true, 1, now())
        ON CONFLICT (sender_key) DO UPDATE
        SET suppressed_count = outbound_automation_controls.suppressed_count + 1,
            last_suppressed_at = now(),
            updated_at = now()
      `;
    } catch {
      /* counter is best-effort */
    }
    audit({
      actorType: 'system',
      action: 'outbound_automation.send_suppressed',
      payload: { senderKey: key, ...meta },
    });
    logger.info('OutboundAutomationService: send suppressed by gate', undefined, { key, meta });
  }

  async listSenders(): Promise<SenderView[]> {
    return Promise.all(
      REGISTRY.map(async (def) => {
        let row: ControlRow | null = null;
        try {
          row = await this.controlRow(def);
        } catch {
          row = null;
        }
        return {
          ...def,
          enabled: row?.enabled ?? def.defaultEnabled,
          approvedAt: row?.approved_at?.toISOString() ?? null,
          approvedBy: row?.approved_by ?? null,
          reviewNote: row?.review_note ?? null,
          suppressedCount: row?.suppressed_count ?? 0,
          lastSuppressedAt: row?.last_suppressed_at?.toISOString() ?? null,
        };
      }),
    );
  }

  async setEnabled(key: string, enabled: boolean, actorId?: string): Promise<SenderView> {
    const def = this.getDefinition(key);
    if (!def) throw new Error('unknown_sender');
    await prisma.$executeRaw`
      INSERT INTO outbound_automation_controls (sender_key, enabled, updated_by)
      VALUES (${key}, ${enabled}, ${actorId ?? null})
      ON CONFLICT (sender_key) DO UPDATE
      SET enabled = ${enabled}, updated_by = ${actorId ?? null}, updated_at = now()
    `;
    audit({
      actor: actorId,
      actorType: 'user',
      action: enabled ? 'outbound_automation.sender_enabled' : 'outbound_automation.sender_disabled',
      payload: { senderKey: key },
    });
    return (await this.listSenders()).find((s) => s.key === key)!;
  }

  /** The approve stamp — records that an operator reviewed the sender's
   *  copy, triggers, and landing before leaving it enabled. */
  async markReviewed(key: string, actorId: string, note?: string): Promise<SenderView> {
    const def = this.getDefinition(key);
    if (!def) throw new Error('unknown_sender');
    await prisma.$executeRaw`
      INSERT INTO outbound_automation_controls (sender_key, enabled, approved_at, approved_by, review_note, updated_by)
      VALUES (${key}, ${def.defaultEnabled}, now(), ${actorId}, ${note ?? null}, ${actorId})
      ON CONFLICT (sender_key) DO UPDATE
      SET approved_at = now(), approved_by = ${actorId},
          review_note = COALESCE(${note ?? null}, outbound_automation_controls.review_note),
          updated_by = ${actorId}, updated_at = now()
    `;
    audit({
      actor: actorId,
      actorType: 'user',
      action: 'outbound_automation.sender_reviewed',
      payload: { senderKey: key, note: note ?? null },
    });
    return (await this.listSenders()).find((s) => s.key === key)!;
  }

  /** Draft preview — the composed email for a concrete seed, exactly as the
   *  real send would render it. */
  async draft(key: string, seedId: string, actorId?: string): Promise<{ subject: string; html: string; text: string; to: string | null; claimUrl: string | null }> {
    if (key === 'seed_owner_invite') {
      const { seedOwnerInviteService } = await import('./SeedOwnerInviteService');
      const d = await seedOwnerInviteService.previewForSeed(seedId);
      if (!d) throw new Error('seed_not_composable');
      return d;
    }
    if (key === 'seed_announce_email') {
      const { default: seedAnnounceService, announceBodyToHtml } = await import('./SeedAnnounceService');
      const d = await seedAnnounceService.getAnnounceEmailDraft(seedId, { actorType: 'user', actorId });
      if (!d) throw new Error('seed_not_composable');
      return {
        subject: d.subject,
        html: announceBodyToHtml(d.body),
        text: d.body,
        to: d.to || null,
        claimUrl: d.claimUrl,
      };
    }
    throw new Error('draft_not_supported');
  }

  /** Test send — [TEST]-prefixed, no state stamps, lands in the operator
   *  inbox exactly as a recipient sees it. */
  async testSend(key: string, input: { to: string; seedId: string }, actorId?: string): Promise<{ sent: boolean; subject?: string; error?: string }> {
    let r: { sent: boolean; subject?: string; error?: string };
    if (key === 'seed_owner_invite') {
      const { seedOwnerInviteService } = await import('./SeedOwnerInviteService');
      r = await seedOwnerInviteService.sendTestInvite(input.seedId, input.to);
    } else if (key === 'seed_announce_email') {
      const { default: seedAnnounceService } = await import('./SeedAnnounceService');
      const d = await seedAnnounceService.getAnnounceEmailDraft(input.seedId, { actorType: 'user', actorId });
      if (!d) return { sent: false, error: 'seed_not_found' };
      const res = await seedAnnounceService.sendAnnounceEmail(
        input.seedId,
        { to: input.to, subject: d.subject, body: d.body, test: true },
        { actorType: 'user', actorId },
      );
      r = {
        sent: res.sent,
        subject: d.subject.startsWith('[TEST]') ? d.subject : `[TEST] ${d.subject}`,
        error: res.sent ? undefined : (res.reason ?? 'send_failed'),
      };
    } else {
      throw new Error('test_send_not_supported');
    }
    if (r.sent) {
      audit({
        actor: actorId,
        actorType: 'user',
        action: 'outbound_automation.test_send',
        payload: { senderKey: key, to: input.to, seedId: input.seedId, subject: r.subject },
      });
    }
    return r;
  }

  /**
   * Seed picker for the test modal — seeds with ANY resolvable email
   * contact: a bound owner email wins; the listing's published email
   * (dl.email) is the fallback the announce draft resolves anyway.
   */
  async seedCandidates(q?: string, limit = 15): Promise<Array<{ id: string; businessName: string; city: string | null; state: string | null; ownerEmail: string | null; contactEmail: string | null; status: string }>> {
    const like = q?.trim() ? `%${q.trim()}%` : null;
    const rows = await prisma.$queryRaw<any[]>`
      SELECT dps.id,
             dl.business_name,
             dps.city, dps.state, dps.owner_email, dl.email AS listing_email,
             COALESCE(dps.owner_email, dl.email) AS contact_email,
             dps.status
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE (dps.owner_email IS NOT NULL OR dl.email IS NOT NULL)
        AND (${like}::text IS NULL
             OR dl.business_name ILIKE ${like}
             OR dps.city ILIKE ${like})
      ORDER BY dps.created_at DESC
      LIMIT ${limit}
    `;
    return rows.map((r) => ({
      id: r.id,
      businessName: r.business_name,
      city: r.city,
      state: r.state,
      ownerEmail: r.owner_email,
      contactEmail: r.contact_email,
      status: r.status,
    }));
  }
}

export const outboundAutomationService = OutboundAutomationService.getInstance();
