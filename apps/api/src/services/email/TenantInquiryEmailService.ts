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
      const routing = await this.resolveRouting(data.tenantId);
      const lane = routing.platformCopy === 'shadow' ? 'tenant-shadow' : 'tenant-fallback';
      const platformTo = routing.platformCopy ? this.platformAlias(lane) : null;

      const to = routing.merchantTo || platformTo;
      if (!to) {
        logger.warn('[TenantInquiryEmail] No recipient resolvable', undefined, {
          tenantId: data.tenantId,
          inquiryId: data.inquiryId,
        });
        return { success: false, error: 'no_recipient' };
      }
      // CC composition: member account emails always ride along (deliverability
      // is where the signs of life are); in shadow mode the platform lane joins
      // them visibly. Fallback mode — platform is the only recipient.
      const ccList = [...routing.merchantCc];
      if (routing.merchantTo && routing.platformCopy === 'shadow' && platformTo) {
        ccList.push(platformTo);
      }
      const cc = ccList.length > 0 ? ccList : undefined;
      const fallback = !routing.merchantTo;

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

      const reasonList = routing.shadowReasons.join('; ');
      const fallbackNote = fallback
        ? `<p style="margin: 0 0 16px; padding: 10px 14px; background: #fef3c7; border-radius: 6px; color: #92400e; font-size: 13px;">
             This inquiry could not reach the merchant (tenant ${this.escape(data.tenantId)}: ${this.escape(reasonList)}) — it reached the platform fallback instead.
           </p>`
        : routing.platformCopy === 'shadow'
        ? `<p style="margin: 0 0 16px; padding: 10px 14px; background: #eff6ff; border-radius: 6px; color: #1e40af; font-size: 13px;">
             VisibleShelf support is copied on this inquiry and can assist if needed.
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
        ...(cc ? { cc } : {}),
        // Align with the proven Announce-queue send path — emailReplyTo is the
        // verified sender identity; emailAdmin is not guaranteed deliverable.
        from: unifiedConfig.emailReplyTo,
        fromName: 'Inquiries',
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
   * Inquiry routing policy — the question isn't just "does the merchant have
   * an email" but "is anyone alive behind this tenant". Modes:
   *
   *   demo-shell   is_demo tenants never mail the profile address — seed data
   *                carries scraped/fabricated emails belonging to strangers.
   *                Everything routes to the platform fallback instead.
   *   no-email     no contact email on file → tenant-fallback@ alias.
   *   shadow       merchant gets the inquiry AND a shadow copy goes to the
   *                platform — the tenant is unproven: trial, entry tier, new
   *                account, or dormant (no user login within the threshold).
   *   established  merchant only.
   *
   * Thresholds are env-overridable: TENANT_SHADOW_TIERS (csv),
   * TENANT_SHADOW_INACTIVE_DAYS (45), TENANT_SHADOW_NEW_DAYS (30).
   */
  private async resolveRouting(tenantId: string): Promise<{
    merchantTo: string | null;
    merchantCc: string[];
    platformCopy: 'fallback' | 'shadow' | null;
    shadowReasons: string[];
  }> {
    let profileEmail: string | null = null;
    let tenant: any = null;
    try {
      const [profile, t] = await Promise.all([
        prisma.tenant_business_profiles_list.findUnique({
          where: { tenant_id: tenantId },
          select: { email: true },
        }),
        prisma.tenants.findUnique({
          where: { id: tenantId },
          select: {
            is_demo: true,
            created_at: true,
            subscription_tier: true,
            subscription_status: true,
            trial_ends_at: true,
          },
        }),
      ]);
      if (profile?.email?.includes('@')) profileEmail = profile.email;
      tenant = t;
    } catch {
      // resolution failure falls through — worst case everything shadows
    }

    if (tenant?.is_demo) {
      return { merchantTo: null, merchantCc: [], platformCopy: 'fallback', shadowReasons: ['demo tenant — profile email suppressed'] };
    }



    const shadowReasons: string[] = [];
    const now = Date.now();

    const shadowTiers = (process.env.TENANT_SHADOW_TIERS || 'directory_presence,google_only,discovery')
      .split(',').map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (tenant?.subscription_tier && shadowTiers.includes(String(tenant.subscription_tier).toLowerCase())) {
      shadowReasons.push(`entry tier (${tenant.subscription_tier})`);
    }

    if (tenant?.trial_ends_at && new Date(tenant.trial_ends_at).getTime() > now) {
      shadowReasons.push('trial active');
    }

    const newDays = parseInt(process.env.TENANT_SHADOW_NEW_DAYS || '30', 10);
    if (tenant?.created_at && now - new Date(tenant.created_at).getTime() < newDays * 86400000) {
      shadowReasons.push(`account < ${newDays}d old`);
    }

    // Last activity = most recent login of any user attached to the tenant.
    // Never-logged-in is dormancy by definition. While here, collect the
    // members' account emails — the people with actual signs of life ARE the
    // deliverability, so notification recipients are the union of the static
    // profile email and every member account address.
    const inactiveDays = parseInt(process.env.TENANT_SHADOW_INACTIVE_DAYS || '45', 10);
    const memberEmails = new Set<string>();
    try {
      const memberships = await prisma.user_tenants.findMany({
        where: { tenant_id: tenantId },
        select: { users: { select: { email: true, last_login: true } } },
      });
      const lastLogin = memberships
        .map((m) => m.users?.last_login ? new Date(m.users.last_login).getTime() : 0)
        .reduce((a, b) => Math.max(a, b), 0);
      for (const m of memberships) {
        const e = m.users?.email?.trim().toLowerCase();
        if (e && e.includes('@')) memberEmails.add(e);
      }
      if (!lastLogin) {
        shadowReasons.push('no user has ever logged in');
      } else if (now - lastLogin > inactiveDays * 86400000) {
        shadowReasons.push(`dormant > ${inactiveDays}d`);
      }
    } catch {
      shadowReasons.push('activity lookup failed — shadowing as a precaution');
    }

    // Recipient union: profile email is primary when present (it's the
    // merchant's chosen public contact); member account emails ride as CC so
    // the notification reaches the people actually using the platform even
    // when the profile address is dead. Dedupe the primary out of the CC set.
    if (profileEmail) {
      memberEmails.delete(profileEmail.trim().toLowerCase());
    }
    const merchantCc = [...memberEmails];
    const merchantTo = profileEmail || merchantCc.shift() || null;

    if (!merchantTo) {
      return { merchantTo: null, merchantCc: [], platformCopy: 'fallback', shadowReasons: ['no contact email on file and no member accounts'] };
    }

    return {
      merchantTo,
      merchantCc,
      platformCopy: shadowReasons.length > 0 ? 'shadow' : null,
      shadowReasons,
    };
  }

  /**
   * Platform-domain alias for a copy lane — the domain inbox catches all, so
   * each lane lands filterable. Non-platform domains fall back to the admin
   * address.
   */
  private platformAlias(lane: 'tenant-fallback' | 'tenant-shadow'): string | null {
    if (lane === 'tenant-fallback' && process.env.TENANT_INQUIRY_FALLBACK_EMAIL?.includes('@')) {
      return process.env.TENANT_INQUIRY_FALLBACK_EMAIL;
    }
    if (lane === 'tenant-shadow' && process.env.TENANT_INQUIRY_SHADOW_EMAIL?.includes('@')) {
      return process.env.TENANT_INQUIRY_SHADOW_EMAIL;
    }
    const adminEmail = unifiedConfig.emailAdmin || '';
    if (!adminEmail.includes('@')) return null;
    const domain = adminEmail.split('@')[1];
    if (/(^|\.)visibleshelf\.(store|com)$/i.test(domain)) {
      return `${lane}@${domain}`;
    }
    return adminEmail;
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
