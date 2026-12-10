/**
 * Tenant Inquiry Email Service
 *
 * Notifies a merchant when a shopper files an inquiry against their tenant —
 * product questions, storefront inquiries, directory-entry messages. Without
 * this leg, merchant-bound inquiries dead-lettered in the merchant's CRM
 * inbox with no notification at all.
 *
 * Recipient resolution, first hit wins:
 *   1. tenant_business_profiles_list.email — the merchant's own contact email
 *   2. TENANT_INQUIRY_FALLBACK_EMAIL env — explicit fallback override
 *   3. tenant-fallback@<platform domain> — the platform inbox is a domain
 *      catch-all, so this lands with the operator while staying filterable
 *      (distinguishable from direct platform intake)
 *
 * Fire-and-forget — a send failure must never fail inquiry creation.
 */

import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { unifiedConfig } from '../../config/unifiedConfig';

export interface TenantInquiryNotification {
  tenantId: string;
  tenantName?: string | null;
  inquiryId: string;
  subject: string;
  body?: string | null;
  senderName?: string | null;
  senderEmail?: string | null;
  senderPhone?: string | null;
}

class TenantInquiryEmailService {
  async notifyTenant(data: TenantInquiryNotification): Promise<{ success: boolean; error?: string }> {
    try {
      const { to, fallback } = await this.resolveRecipient(data.tenantId);
      if (!to) {
        logger.warn('[TenantInquiryEmail] No recipient resolvable', undefined, {
          tenantId: data.tenantId,
          inquiryId: data.inquiryId,
        });
        return { success: false, error: 'no_recipient' };
      }

      const { emailService } = await import('../email-service');

      const webUrl = unifiedConfig.webUrl.replace(/\/$/, '');
      const inboxUrl = `${webUrl}/t/${data.tenantId}/support/inquiries`;
      const businessName = data.tenantName || 'your store';
      const subject = `New inquiry${fallback ? ' (unrouted)' : ''}: ${data.subject}`;
      const body = data.body?.trim() || '';

      const senderLines = [
        data.senderName ? `Name: ${data.senderName}` : null,
        data.senderEmail ? `Email: ${data.senderEmail}` : null,
        data.senderPhone ? `Phone: ${data.senderPhone}` : null,
      ].filter(Boolean).join('\n');

      const fallbackNote = fallback
        ? `<p style="margin: 0 0 16px; padding: 10px 14px; background: #fef3c7; border-radius: 6px; color: #92400e; font-size: 13px;">
             This inquiry is for a merchant with no contact email on file (tenant ${this.escape(data.tenantId)}) — it reached the platform fallback instead.
           </p>`
        : '';

      const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f9fafb; margin: 0; padding: 40px;">
  <div style="max-width: 600px; margin: 0 auto; background: white; border-radius: 12px; padding: 40px;">
    <p style="margin: 0 0 8px; color: #6b7280; font-size: 13px; text-transform: uppercase; letter-spacing: 0.05em;">New customer inquiry — ${this.escape(businessName)}</p>
    <h1 style="color: #111827; margin: 0 0 16px; font-size: 22px;">${this.escape(data.subject)}</h1>

    ${fallbackNote}

    ${body ? `<div style="background: #f9fafb; padding: 16px 20px; border-radius: 8px; margin: 0 0 24px; white-space: pre-wrap; color: #374151; font-size: 14px;">${this.escape(body)}</div>` : ''}

    ${senderLines ? `<div style="margin: 0 0 24px; color: #374151; font-size: 14px; white-space: pre-wrap;">${this.escape(senderLines)}</div>` : ''}

    <p style="margin: 0 0 8px; color: #6b7280; font-size: 13px;">Reply directly to this email to reach the customer${data.senderEmail ? '' : ' (if they left an email)'}.</p>

    <p style="margin: 0;">
      <a href="${inboxUrl}"
         style="background: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
        Open your inquiries inbox
      </a>
    </p>
  </div>
</body>
</html>`;

      const text = `New customer inquiry — ${businessName}

${data.subject}

${body ? `${body}\n\n` : ''}${senderLines ? `${senderLines}\n\n` : ''}Reply to this email to reach the customer.

Inquiries inbox: ${inboxUrl}`;

      const result = await emailService.sendEmail({
        to,
        from: unifiedConfig.emailAdmin,
        fromName: 'VisibleShelf',
        replyTo: data.senderEmail || undefined,
        subject,
        html,
        text,
      });

      if (!result.success) {
        logger.warn('[TenantInquiryEmail] Notification send failed', undefined, {
          error: result.error,
          inquiryId: data.inquiryId,
          tenantId: data.tenantId,
        });
      }
      return { success: result.success, error: result.error };
    } catch (error: any) {
      logger.error('[TenantInquiryEmail] Notification error:', undefined, {
        error: { name: error?.name || 'Error', message: error?.message || String(error) },
        inquiryId: data.inquiryId,
      });
      return { success: false, error: error?.message || 'send_failed' };
    }
  }

  /**
   * The merchant's own contact email first; when absent, a tenant-fallback
   * address at the platform domain — the domain inbox is a catch-all, so the
   * operator still sees every unrouted inquiry, filterable by the distinct
   * address.
   */
  private async resolveRecipient(tenantId: string): Promise<{ to: string | null; fallback: boolean }> {
    try {
      const profile = await prisma.tenant_business_profiles_list.findUnique({
        where: { tenant_id: tenantId },
        select: { email: true },
      });
      if (profile?.email && profile.email.includes('@')) {
        return { to: profile.email, fallback: false };
      }
    } catch {
      // resolution failure falls through to the fallback chain
    }

    if (process.env.TENANT_INQUIRY_FALLBACK_EMAIL?.includes('@')) {
      return { to: process.env.TENANT_INQUIRY_FALLBACK_EMAIL, fallback: true };
    }

    const adminEmail = unifiedConfig.emailAdmin || '';
    if (adminEmail.includes('@')) {
      const domain = adminEmail.split('@')[1];
      // The alias only exists because the platform domain inbox catches all —
      // on any other domain (dev/test) send to the real admin address instead.
      if (/(^|\.)visibleshelf\.(store|com)$/i.test(domain)) {
        return { to: `tenant-fallback@${domain}`, fallback: true };
      }
      return { to: adminEmail, fallback: true };
    }

    return { to: null, fallback: true };
  }

  private escape(str: string): string {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

export default new TenantInquiryEmailService();
