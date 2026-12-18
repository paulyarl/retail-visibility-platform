/**
 * OutreachDispatchService — shared operator-confirmed dispatch for pending
 * outreach-log drafts (PROSPECT_COMMUNICATIONS_HUB_SPEC §4.3).
 *
 * Extracted from RecoveryResolutionService.sendPendingDelivery so both the
 * recovery cascade and composed drafts dispatch through one path:
 *
 *   - email rows → emailService (SendGrid/SES/Mailtrap with fallback)
 *   - non-email rows → operator-confirmed mark-sent
 *
 * Recovery-prefixed rows keep their original semantics (dispute-intake
 * recipient fallback, JSON snapshot rewrite, deliverable mark, retry_after
 * on failure). Composed rows differ: the recipient comes from the passed
 * `to` / campaign email (never the dispute-intake owner), the outcome is the
 * operator's choice, the plaintext snapshot is preserved, and failures stay
 * terminal (the recovery-delivery-retry job remains recovery-scoped).
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { unifiedConfig } from '../config/unifiedConfig';

export interface DispatchOptions {
  campaignId?: string;
  to?: string;
  subject?: string;
  body?: string;
  /** Operator-chosen outcome for composed rows (recovery rows keep left_message). */
  outcome?: string;
}

export interface DispatchResult {
  success: boolean;
  attempts: number;
  error?: string;
  to?: string;
}

const RECOVERY_CASCADE_PREFIX = 'Recovery cascade';
const RECOVERY_RESOLUTION_PREFIX = 'Recovery resolution delivery';

class OutreachDispatchServiceClass extends BaseService {
  private static instance: OutreachDispatchServiceClass;

  private constructor() {
    super();
  }

  static getInstance(): OutreachDispatchServiceClass {
    if (!OutreachDispatchServiceClass.instance) {
      OutreachDispatchServiceClass.instance = new OutreachDispatchServiceClass();
    }
    return OutreachDispatchServiceClass.instance;
  }

  async dispatchPendingDraft(
    outreachLogId: string,
    opts: DispatchOptions = {},
    ctx?: RequestCtx,
  ): Promise<DispatchResult> {
    const log = await this.prisma.mkt_outreach_log.findUnique({
      where: { id: outreachLogId },
    });
    if (!log) throw new Error(`Outreach log ${outreachLogId} not found`);
    if (opts.campaignId && log.campaign_id !== opts.campaignId) {
      throw new Error('Outreach log does not belong to this campaign');
    }
    if (log.delivery_status === 'sent') {
      return { success: false, attempts: log.delivery_attempts ?? 0, error: 'already_sent' };
    }

    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: log.campaign_id },
      include: {
        mkt_dispute_intake: { select: { owner_email: true } },
      },
    });
    if (!campaign) throw new Error(`Campaign ${log.campaign_id} not found`);

    const notes = log.notes ?? '';
    const isResolutionDelivery = notes.includes(RECOVERY_RESOLUTION_PREFIX);
    const isRecovery = isResolutionDelivery || notes.includes(RECOVERY_CASCADE_PREFIX);

    const attempts = (log.delivery_attempts ?? 0) + 1;
    const snapshot = this.parseMessageSnapshot(log.message_snapshot);
    const isEmail = log.contact_channel === 'email';

    // Recipient: operator override first. Recovery rows fall back to the
    // dispute-intake owner → snapshot → campaign email; composed rows use
    // the snapshot/campaign email and never the dispute-intake owner.
    const to = isEmail
      ? (opts.to?.trim()
        || (isRecovery ? campaign.mkt_dispute_intake?.[0]?.owner_email : undefined)
        || snapshot?.deliveryEmail
        || campaign.email
        || '')
      : '';
    const subject =
      opts.subject
      || log.message_subject
      || `Message for ${campaign.business_name || 'your business'}`;
    const body =
      opts.body
      || snapshot?.body
      || (isRecovery && (snapshot?.responseDraft || snapshot?.submissionGuide)
        ? this.composeResolutionBody(
            campaign.business_name,
            snapshot.responseDraft || '',
            snapshot.submissionGuide || '',
          )
        : '');

    if (!body.trim()) {
      return { success: false, attempts: log.delivery_attempts ?? 0, error: 'No message body to send' };
    }

    if (isEmail && !to) {
      await this.prisma.mkt_outreach_log.update({
        where: { id: outreachLogId },
        data: {
          delivery_status: 'failed',
          delivery_attempts: attempts,
          last_delivery_error: 'No email destination available',
          retry_after: null,
        },
      });
      if (isResolutionDelivery) {
        await this.markResolutionDeliverable(log.campaign_id, 'failed');
      }
      return { success: false, attempts, error: 'No email destination available' };
    }

    if (isEmail) {
      const escaped = body
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const html = escaped
        .split(/\n{2,}/)
        .map((para: string) => `<p>${para.replace(/\n/g, '<br/>')}</p>`)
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
        const errMsg = result.error || 'Email send failed';
        await this.prisma.mkt_outreach_log.update({
          where: { id: outreachLogId },
          data: {
            delivery_status: 'failed',
            delivery_attempts: attempts,
            last_delivery_error: errMsg,
            // Composed failures stay terminal — only recovery rows auto-retry.
            retry_after: isRecovery ? new Date(Date.now() + 15 * 60 * 1000) : null,
          },
        });
        if (isResolutionDelivery) {
          await this.markResolutionDeliverable(log.campaign_id, 'failed');
        }
        logger.warn('Pending outreach delivery failed', ctx, {
          outreachLogId,
          campaignId: log.campaign_id,
          attempts,
          error: errMsg,
        });
        return { success: false, attempts, error: errMsg };
      }
    }

    const now = new Date();
    const outcome = isRecovery
      ? 'left_message'
      : (opts.outcome ?? log.outcome ?? 'left_message');

    // Recovery rows rewrite the JSON snapshot; composed rows keep their
    // plaintext body (the timeline renders message_snapshot directly).
    const updatedSnapshot = isRecovery
      ? JSON.stringify({
          ...snapshot,
          body,
          to: to || undefined,
          sentAt: now.toISOString(),
          sentBy: ctx?.userId || 'operator',
          manualChannelSend: !isEmail,
        })
      : body;

    const updatedNotes = notes.includes('pending operator send')
      ? notes.replace(/\s*—\s*pending operator send/, isRecovery ? '— sent by operator' : ' — sent by operator')
      : isRecovery
        ? notes
        : `${notes || 'Composed message'} — sent by operator`;

    await this.prisma.mkt_outreach_log.update({
      where: { id: outreachLogId },
      data: {
        delivery_status: 'sent',
        delivery_attempts: attempts,
        last_delivery_error: null,
        retry_after: null,
        outcome,
        contact_date: now,
        message_snapshot: updatedSnapshot,
        message_subject: isEmail ? subject : (log.message_subject ?? null),
        notes: updatedNotes,
      },
    });

    await this.prisma.mkt_campaigns_list.update({
      where: { id: log.campaign_id },
      data: {
        last_contacted_at: now,
        last_contact_channel: log.contact_channel,
      },
    });

    if (isResolutionDelivery) {
      await this.markResolutionDeliverable(log.campaign_id, 'sent');
    }

    // The draft now counts as real contact — fire the checklist bridge that
    // logContact deliberately skips for pending rows.
    import('./OutreachChecklistBridgeService')
      .then(({ default: bridge }) =>
        bridge.onOutreachArtifactCreated(log.campaign_id, 'contact_log', ctx?.userId ?? 'system', ctx),
      )
      .catch(() => { /* best-effort */ });

    logger.info('Pending outreach delivery dispatched', ctx, {
      outreachLogId,
      campaignId: log.campaign_id,
      channel: log.contact_channel,
      attempts,
      manual: !isEmail,
      recovery: isRecovery,
    });

    return { success: true, attempts, to: to || undefined };
  }

  private async markResolutionDeliverable(campaignId: string, status: 'sent' | 'failed'): Promise<void> {
    const deliverable = await this.prisma.mkt_deliverables_list.findFirst({
      where: { campaign_id: campaignId, deliverable_type: 'recovery_resolution', status: 'approved' },
    });
    if (!deliverable) return;
    await this.prisma.mkt_deliverables_list.update({
      where: { id: deliverable.id },
      data: {
        delivery_status: status,
        delivered_at: status === 'sent' ? new Date() : null,
      },
    });
  }

  private parseMessageSnapshot(raw: string | null): Record<string, any> | null {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return { body: raw }; // legacy plaintext snapshot — treat as the body
    }
  }

  private composeResolutionBody(businessName: string | null, responseDraft: string, submissionGuide: string): string {
    return [
      `Hello ${businessName || 'there'},`,
      '',
      'Your recovery resolution is ready. Below is the drafted response and the steps to submit it.',
      '',
      '— Drafted Response —',
      responseDraft || '(empty)',
      '',
      '— How to Submit —',
      submissionGuide || '(empty)',
      '',
      'If you have any questions, reply to this email.',
      '',
      '— Recovery Team',
    ].join('\n');
  }
}

export const OutreachDispatchService = OutreachDispatchServiceClass.getInstance();
export default OutreachDispatchService;
