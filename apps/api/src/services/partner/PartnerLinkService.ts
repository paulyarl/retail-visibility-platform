/**
 * PartnerLinkService — the §9.5.2 self-serve consent handshake.
 *
 * Flow (spec §9.5.2):
 *   1. Agency triggers "Onboard client" → `createInvitation` writes a pending
 *      `agency_client_invitations` row (tenant.organization_id NOT yet set)
 *      and emails the merchant a consent link.
 *   2. Merchant opens the link → `summaryByToken` renders agency + scopes;
 *      `sendOtp` mails a 6-digit code (intake_verification proof) — or a
 *      signed-in merchant who admins the tenant accepts directly
 *      (portal_acceptance proof).
 *   3. `accept` writes the canonical `agency_client_authorizations` row
 *      (via PartnerConsentService — claim_activity mirror included) and
 *      activates the link per §9.5.1: tenant.organization_id set, metadata
 *      stamped { billingMode, packageKey, retailPriceCents }, partner_referrals
 *      row written.
 *   5. Merchant revocation lives in PartnerConsentService.revokeForTenant.
 *
 * Every write is idempotent on retry — the activation sequence tolerates a
 * mid-flight crash (consent insert is unique-guarded, the referrals insert is
 * ON CONFLICT DO NOTHING, the invite status update is a final no-op-safe mark).
 */

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import {
  AGENCY_CONSENT_SCOPES,
  AgencyConsentScope,
  getPartnerConsentService,
} from './PartnerConsentService';
import { getPartnerWebhookService } from './PartnerWebhookService';
import { validateLegalAcceptance, type LegalAcceptanceInput } from '../../lib/legal-documents';

const INVITATION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;

/** Org roles allowed to initiate client invites (spec gates mutating partner
 *  endpoints on consent — not on org role — but creating an invite is the
 *  agency-side write; keep it to admin-ish members). */
const INVITER_ROLES = new Set(['ORG_OWNER', 'ORG_ADMIN', 'OWNER', 'ADMIN']);

export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';

export interface InvitationRow {
  id: string;
  organization_id: string;
  tenant_id: string;
  merchant_email: string;
  scope: string[];
  package_key: string | null;
  retail_price_cents: number | null;
  status: InvitationStatus;
  invited_by: string | null;
  invited_at: string;
  expires_at: string;
  resolved_at: string | null;
}

export type CreateInviteResult =
  | { ok: true; invitation: InvitationRow; emailSent: boolean }
  | { ok: false; error: string; candidates?: Array<{ id: string; name: string | null; slug: string | null }> };

export type AcceptResult =
  | { ok: true; tenantId: string; organizationId: string; proof: 'portal_acceptance' | 'intake_verification' }
  | { ok: false; error: string; legalAcceptanceRequired?: boolean };

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local.slice(0, 1)}***@${domain}`;
}

function orgMetadata(meta: unknown): Record<string, any> {
  return meta && typeof meta === 'object' ? (meta as Record<string, any>) : {};
}

let instance: PartnerLinkService | null = null;
export function getPartnerLinkService(): PartnerLinkService {
  if (!instance) instance = new PartnerLinkService();
  return instance;
}
/** Test hook. */
export function resetPartnerLinkService(): void {
  instance = null;
}

export class PartnerLinkService {
  static inviterRoles(): Set<string> {
    return INVITER_ROLES;
  }

  /** Can this org role initiate invites? */
  static canInvite(role: string | null | undefined): boolean {
    return !!role && INVITER_ROLES.has(role);
  }

  private async sendConsentEmail(email: string, orgName: string, tenantName: string | null, token: string): Promise<boolean> {
    try {
      const { emailService } = await import('../email-service.js');
      const { unifiedConfig } = await import('../../config/unifiedConfig');
      const url = `${unifiedConfig.frontendUrl.replace(/\/$/, '')}/partner/consent/${token}`;
      await emailService.sendEmail({
        to: email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Partners',
        replyTo: unifiedConfig.emailReplyTo,
        subject: `${orgName} has requested authorization to manage ${tenantName || 'your business'} on VisibleShelf`,
        text: `${orgName} is requesting your authorization to manage ${tenantName || 'your business'} on VisibleShelf.\n\nReview and authorize: ${url}\n\nThis link expires in 14 days. If you did not expect this, you can decline on the same page.`,
        html: `<p><strong>${orgName}</strong> is requesting your authorization to manage <strong>${tenantName || 'your business'}</strong> on VisibleShelf.</p><p><a href="${url}">Review and authorize</a></p><p>This link expires in 14 days. If you did not expect this, you can decline on the same page.</p>`,
      } as any);
      return true;
    } catch (err) {
      logger.error('[PartnerLink] consent email failed', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return false;
    }
  }

  private async sendOtpEmail(email: string, code: string, orgName: string): Promise<boolean> {
    try {
      const { emailService } = await import('../email-service.js');
      const { unifiedConfig } = await import('../../config/unifiedConfig');
      await emailService.sendEmail({
        to: email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Partners',
        replyTo: unifiedConfig.emailReplyTo,
        subject: 'Your agency authorization verification code',
        text: `Your verification code is: ${code}. It expires in 10 minutes. ${orgName} requested this authorization.`,
        html: `<p>Your verification code is: <strong>${code}</strong></p><p>It expires in 10 minutes.</p><p>${orgName} requested this authorization.</p>`,
      } as any);
      return true;
    } catch (err) {
      logger.error('[PartnerLink] OTP email failed', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return false;
    }
  }

  /** Resolve the merchant tenant for an invite: explicit tenantId, or the
   *  merchant's email → their OWNER/ADMIN tenants not already in an org. */
  private async resolveTenant(
    orgId: string,
    merchantEmail: string,
    tenantId?: string,
  ): Promise<{ tenant?: { id: string; name: string | null; slug: string | null }; error?: string; candidates?: any[] }> {
    if (tenantId) {
      const tenant = await prisma.tenants.findUnique({
        where: { id: tenantId },
        select: { id: true, name: true, slug: true, organization_id: true },
      });
      if (!tenant) return { error: 'tenant_not_found' };
      if (tenant.organization_id) return { error: 'tenant_already_linked' };
      return { tenant };
    }

    const user = await prisma.users.findFirst({
      where: { email: { equals: merchantEmail, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!user) return { error: 'merchant_not_found' };

    const memberships = await prisma.user_tenants.findMany({
      where: { user_id: user.id, role: { in: ['OWNER', 'ADMIN'] } },
      select: { tenants: { select: { id: true, name: true, slug: true, organization_id: true } } },
    });
    const candidates = memberships
      .map((m) => m.tenants)
      .filter((t) => t && !t.organization_id);
    if (candidates.length === 0) return { error: 'merchant_not_found' };
    if (candidates.length > 1) return { error: 'merchant_ambiguous', candidates };
    return { tenant: candidates[0] };
  }

  /**
   * §9.5.2 step 1 — create the pending link + email the merchant a consent
   * link. Caller must have already verified org membership + inviter role.
   */
  async createInvitation(input: {
    organizationId: string;
    invitedBy: string;
    merchantEmail: string;
    tenantId?: string;
    scope: string[];
    packageKey?: string;
    retailPriceCents?: number;
  }): Promise<CreateInviteResult> {
    const merchantEmail = (input.merchantEmail || '').trim().toLowerCase();
    if (!merchantEmail || !merchantEmail.includes('@')) {
      return { ok: false, error: 'merchant_email_required' };
    }
    if (!Array.isArray(input.scope) || input.scope.length === 0) {
      return { ok: false, error: 'scope_required' };
    }
    const badScope = input.scope.filter((s) => !(AGENCY_CONSENT_SCOPES as readonly string[]).includes(s));
    if (badScope.length) return { ok: false, error: `invalid_scope:${badScope.join(',')}` };

    const resolved = await this.resolveTenant(input.organizationId, merchantEmail, input.tenantId);
    if (resolved.error) {
      return { ok: false, error: resolved.error, candidates: resolved.candidates };
    }
    const tenant = resolved.tenant!;

    // A live authorization already covers this pair — nothing to invite.
    const existing = await getPartnerConsentService().activeAuthorization(input.organizationId, tenant.id);
    if (existing) return { ok: false, error: 'consent_exists' };

    // Any org already holds a pending invite for this tenant — don't pile on.
    const pending = await prisma.$queryRaw<{ id: string; organization_id: string }[]>`
      SELECT id, organization_id FROM agency_client_invitations
      WHERE tenant_id = ${tenant.id} AND status = 'pending' AND expires_at > now()
      LIMIT 1
    `;
    if (pending[0]) {
      return { ok: false, error: pending[0].organization_id === input.organizationId ? 'invite_pending' : 'invite_pending_other_org' };
    }

    const org = await prisma.organizations_list.findUnique({
      where: { id: input.organizationId },
      select: { name: true },
    });

    const token = crypto.randomBytes(32).toString('hex');
    const rows = await prisma.$queryRaw<InvitationRow[]>`
      INSERT INTO agency_client_invitations
        (organization_id, tenant_id, merchant_email, scope, package_key, retail_price_cents,
         token_hash, invited_by, expires_at)
      VALUES
        (${input.organizationId}, ${tenant.id}, ${merchantEmail}, ${input.scope}::text[],
         ${input.packageKey ?? null}, ${input.retailPriceCents ?? null},
         ${hashToken(token)}, ${input.invitedBy}, ${new Date(Date.now() + INVITATION_TTL_MS)})
      RETURNING *
    `;
    const invitation = rows[0];

    const emailSent = await this.sendConsentEmail(merchantEmail, org?.name || 'An agency partner', tenant.name, token);

    await this.mirror(tenant.id, 'agency_authorization.invited', {
      actor: input.invitedBy,
      agencyOrgId: input.organizationId,
      scope: input.scope,
      sentTo: maskEmail(merchantEmail),
      emailSent,
    });

    return { ok: true, invitation, emailSent };
  }

  async listForOrg(organizationId: string): Promise<(InvitationRow & { tenant_name: string | null })[]> {
    return prisma.$queryRaw<(InvitationRow & { tenant_name: string | null })[]>`
      SELECT i.id, i.organization_id, i.tenant_id, i.merchant_email, i.scope, i.package_key, i.retail_price_cents,
             i.status, i.invited_by, i.invited_at, i.expires_at, i.resolved_at,
             t.name AS tenant_name
      FROM agency_client_invitations i
      LEFT JOIN tenants t ON t.id = i.tenant_id
      WHERE i.organization_id = ${organizationId}
      ORDER BY i.status = 'pending' DESC, i.invited_at DESC
      LIMIT 200
    `;
  }

  /** Re-send a pending invite: rotate the token (the raw token only ever lives
   *  in the email) and extend the window. */
  async resend(organizationId: string, invitationId: string): Promise<{ ok: boolean; error?: string; emailSent?: boolean }> {
    const rows = await prisma.$queryRaw<InvitationRow[]>`
      SELECT * FROM agency_client_invitations
      WHERE id = ${invitationId}::uuid AND organization_id = ${organizationId}
      LIMIT 1
    `;
    const inv = rows[0];
    if (!inv) return { ok: false, error: 'invitation_not_found' };
    if (inv.status !== 'pending') return { ok: false, error: 'invitation_not_pending' };

    const token = crypto.randomBytes(32).toString('hex');
    await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET token_hash = ${hashToken(token)},
          expires_at = ${new Date(Date.now() + INVITATION_TTL_MS)},
          otp_hash = NULL, otp_expires_at = NULL, otp_attempts = 0,
          updated_at = now()
      WHERE id = ${invitationId}::uuid
    `;

    const [org, tenant] = await Promise.all([
      prisma.organizations_list.findUnique({ where: { id: organizationId }, select: { name: true } }),
      prisma.tenants.findUnique({ where: { id: inv.tenant_id }, select: { name: true } }),
    ]);
    const emailSent = await this.sendConsentEmail(inv.merchant_email, org?.name || 'An agency partner', tenant?.name ?? null, token);
    return { ok: true, emailSent };
  }

  async cancel(organizationId: string, invitationId: string, cancelledBy?: string): Promise<{ ok: boolean; error?: string }> {
    const n = await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET status = 'cancelled', resolved_at = now(), updated_at = now()
      WHERE id = ${invitationId}::uuid AND organization_id = ${organizationId} AND status = 'pending'
    `;
    if (!n) return { ok: false, error: 'invitation_not_pending' };
    const rows = await prisma.$queryRaw<{ tenant_id: string }[]>`
      SELECT tenant_id FROM agency_client_invitations WHERE id = ${invitationId}::uuid LIMIT 1
    `;
    if (rows[0]) {
      await this.mirror(rows[0].tenant_id, 'agency_authorization.invite_cancelled', {
        actor: cancelledBy,
        agencyOrgId: organizationId,
      });
    }
    return { ok: true };
  }

  /** Public summary — what the consent page renders before the merchant acts. */
  async summaryByToken(token: string): Promise<{
    ok: boolean; error?: string;
    agencyName?: string; businessName?: string | null; scope?: string[];
    merchantEmailMasked?: string; expiresAt?: string; status?: string;
  }> {
    const inv = await this.loadByToken(token);
    if (!inv) return { ok: false, error: 'invalid_token' };
    if (inv.status !== 'pending') return { ok: false, error: `invitation_${inv.status}` };
    if (new Date(inv.expires_at) < new Date()) {
      await this.settleExpired(inv.id, inv.tenant_id);
      return { ok: false, error: 'invitation_expired' };
    }
    const [org, tenant] = await Promise.all([
      prisma.organizations_list.findUnique({ where: { id: inv.organization_id }, select: { name: true } }),
      prisma.tenants.findUnique({ where: { id: inv.tenant_id }, select: { name: true } }),
    ]);
    return {
      ok: true,
      agencyName: org?.name || 'An agency partner',
      businessName: tenant?.name ?? null,
      scope: inv.scope,
      merchantEmailMasked: maskEmail(inv.merchant_email),
      expiresAt: inv.expires_at,
      status: 'pending',
    };
  }

  /** Public — mint + email a fresh OTP (intake_verification path). */
  async sendOtp(token: string): Promise<{ ok: boolean; error?: string; sentTo?: string; emailSent?: boolean }> {
    const inv = await this.loadByToken(token);
    if (!inv) return { ok: false, error: 'invalid_token' };
    if (inv.status !== 'pending') return { ok: false, error: `invitation_${inv.status}` };
    if (new Date(inv.expires_at) < new Date()) {
      await this.settleExpired(inv.id, inv.tenant_id);
      return { ok: false, error: 'invitation_expired' };
    }

    const code = crypto.randomInt(100000, 999999).toString();
    const codeHash = await bcrypt.hash(code, 10);
    await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET otp_hash = ${codeHash},
          otp_expires_at = ${new Date(Date.now() + OTP_TTL_MS)},
          otp_attempts = 0,
          updated_at = now()
      WHERE id = ${inv.id}::uuid
    `;

    const org = await prisma.organizations_list.findUnique({
      where: { id: inv.organization_id }, select: { name: true },
    });
    const emailSent = await this.sendOtpEmail(inv.merchant_email, code, org?.name || 'An agency partner');
    return { ok: true, sentTo: maskEmail(inv.merchant_email), emailSent };
  }

  /**
   * §9.5.2 steps 3–4 — accept. Proof fork:
   *  - authedUserId admins the invited tenant → 'portal_acceptance'
   *  - otherwise a valid emailed OTP → 'intake_verification'
   * Then the canonical authorization + the §9.5.1 link activation.
   */
  async accept(input: {
    token: string;
    otpCode?: string;
    authedUserId?: string;
    legal?: LegalAcceptanceInput;
    ctx?: { ip?: string; userAgent?: string };
  }): Promise<AcceptResult> {
    const inv = await this.loadByToken(input.token);
    if (!inv) return { ok: false, error: 'invalid_token' };
    if (inv.status !== 'pending') return { ok: false, error: `invitation_${inv.status}` };
    if (new Date(inv.expires_at) < new Date()) {
      await this.settleExpired(inv.id, inv.tenant_id);
      return { ok: false, error: 'invitation_expired' };
    }

    const legalVerdict = validateLegalAcceptance(input.legal);
    if (legalVerdict) {
      return { ok: false, error: legalVerdict.error, legalAcceptanceRequired: legalVerdict.legalAcceptanceRequired };
    }

    // Proof: portal acceptance when the signed-in user admins this tenant.
    let proofKind: 'portal_acceptance' | 'intake_verification';
    let consentedBy: string;
    const authedIsAdmin = input.authedUserId
      ? await prisma.user_tenants.findUnique({
          where: { user_id_tenant_id: { user_id: input.authedUserId, tenant_id: inv.tenant_id } },
          select: { role: true },
        }).then((m) => m && ['OWNER', 'ADMIN'].includes(m.role))
      : false;

    if (authedIsAdmin) {
      proofKind = 'portal_acceptance';
      consentedBy = input.authedUserId!;
    } else {
      const otp = (input.otpCode || '').trim();
      if (!otp) return { ok: false, error: 'otp_required' };
      if (!inv.otp_hash || !inv.otp_expires_at) return { ok: false, error: 'otp_not_sent' };
      if (new Date(inv.otp_expires_at) < new Date()) return { ok: false, error: 'otp_expired' };
      if ((inv.otp_attempts ?? 0) >= OTP_MAX_ATTEMPTS) return { ok: false, error: 'otp_attempts_exceeded' };
      const match = await bcrypt.compare(otp, inv.otp_hash);
      if (!match) {
        await prisma.$executeRaw`
          UPDATE agency_client_invitations SET otp_attempts = otp_attempts + 1, updated_at = now()
          WHERE id = ${inv.id}::uuid
        `;
        return { ok: false, error: 'invalid_otp' };
      }
      proofKind = 'intake_verification';
      consentedBy = inv.merchant_email;
    }

    // Activation — re-verify the tenant is still unlinked (a different org or
    // the admin path may have claimed it while the invite was pending).
    const tenant = await prisma.tenants.findUnique({
      where: { id: inv.tenant_id },
      select: { id: true, organization_id: true, metadata: true },
    });
    if (!tenant) return { ok: false, error: 'tenant_not_found' };
    if (tenant.organization_id && tenant.organization_id !== inv.organization_id) {
      return { ok: false, error: 'tenant_already_linked' };
    }

    // 3. Canonical consent record (stamps managedByAgency + mirrors to the
    //    tenant's seed claim_activity when one exists).
    const legalVersions: Record<string, string> = {
      terms: input.legal?.termsVersion ?? '',
      privacy: input.legal?.privacyVersion ?? '',
    };
    const existing = await getPartnerConsentService().activeAuthorization(inv.organization_id, inv.tenant_id);
    if (!existing) {
      await getPartnerConsentService().recordAuthorization({
        organizationId: inv.organization_id,
        tenantId: inv.tenant_id,
        scope: inv.scope as AgencyConsentScope[],
        consentedBy,
        consentProof: {
          kind: proofKind,
          ref: inv.id,
          ...(input.ctx?.ip ? { ip: input.ctx.ip } : {}),
          ...(input.ctx?.userAgent ? { userAgent: input.ctx.userAgent } : {}),
        },
        legalVersions,
      });
    }

    // 4. Link activation per §9.5.1 — organization_id + billing/package stamp.
    await this.activateLink(inv.organization_id, inv.tenant_id, {
      packageKey: inv.package_key,
      retailPriceCents: inv.retail_price_cents,
      referralMetadata: { invitationId: inv.id, linkedBy: 'consent_handshake' },
    });

    await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET status = 'accepted', resolved_at = now(), otp_hash = NULL, otp_expires_at = NULL, updated_at = now()
      WHERE id = ${inv.id}::uuid
    `;

    void getPartnerWebhookService().publish({
      organizationId: inv.organization_id,
      eventType: 'client.linked',
      tenantId: inv.tenant_id,
      data: { proof: proofKind, scope: inv.scope },
    });

    return { ok: true, tenantId: inv.tenant_id, organizationId: inv.organization_id, proof: proofKind };
  }

  /** Public — merchant declines the request. Token possession = inbox proof. */
  async decline(token: string): Promise<{ ok: boolean; error?: string }> {
    const inv = await this.loadByToken(token);
    if (!inv) return { ok: false, error: 'invalid_token' };
    if (inv.status !== 'pending') return { ok: false, error: `invitation_${inv.status}` };
    await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET status = 'declined', resolved_at = now(), updated_at = now()
      WHERE id = ${inv.id}::uuid AND status = 'pending'
    `;
    await this.mirror(inv.tenant_id, 'agency_authorization.declined', { agencyOrgId: inv.organization_id });
    return { ok: true };
  }

  /** §9.5.1 activation — org link + display-cache stamp + durable referral.
   *  Shared by the consent-handshake accept path and the agency-initiated
   *  claim hook. Idempotent: the referrals insert is ON CONFLICT DO NOTHING. */
  private async activateLink(
    organizationId: string,
    tenantId: string,
    opts: { packageKey?: string | null; retailPriceCents?: number | null; referralMetadata: Record<string, any> },
  ): Promise<void> {
    const org = await prisma.organizations_list.findUnique({
      where: { id: organizationId },
      select: { metadata: true },
    });
    const billingMode = orgMetadata(org?.metadata).billingMode || 'platform_billed';
    await prisma.$executeRaw`
      UPDATE tenants
      SET organization_id = ${organizationId},
          metadata = COALESCE(metadata, '{}'::jsonb) || ${JSON.stringify({
            managedByAgency: true,
            agencyOrgId: organizationId,
            billingMode,
            ...(opts.packageKey ? { packageKey: opts.packageKey } : {}),
            ...(opts.retailPriceCents != null ? { retailPriceCents: opts.retailPriceCents } : {}),
          })}::jsonb,
          updated_at = now()
      WHERE id = ${tenantId}
    `;

    // Durable attribution (§9.5.1 — never rely on ?ref= analytics alone).
    await prisma.$executeRaw`
      INSERT INTO partner_referrals (organization_id, tenant_id, ref_code, source, metadata)
      VALUES (${organizationId}, ${tenantId}, NULL, 'link',
              ${JSON.stringify(opts.referralMetadata)}::jsonb)
      ON CONFLICT (organization_id, tenant_id) DO NOTHING
    `;
  }

  // ── Agency-initiated claim (§9.5.1 "claim new listing") ───────────────

  /**
   * Mint an agency-annotated claim token for an unclaimed seed (migration
   * 411). The merchant runs the normal /place/claim flow — its bound-email
   * OTP + owner verification is the §8.2 explicit authorization for the
   * 'claim' scope. Scope is fixed to ['claim']: the claim page does not
   * display a scope grant, so requesting pos/billing/gbp here would
   * over-read the merchant's consent — those still need the §9.5.2 invite.
   */
  async createClaimInvite(input: {
    organizationId: string;
    invitedBy: string;
    seedId: string;
    merchantEmail?: string;
  }): Promise<{
    ok: boolean; error?: string;
    claimUrl?: string; expiresAt?: string; emailSent?: boolean;
    businessName?: string | null; operatorApprovalRequired?: boolean;
  }> {
    const seedRows = await prisma.$queryRaw<any[]>`
      SELECT s.id, s.tenant_id, s.status, s.owner_email, s.owner_phone,
             l.business_name, t.organization_id
      FROM directory_presence_seeds s
      JOIN directory_listings_list l ON l.id = s.listing_id
      JOIN tenants t ON t.id = s.tenant_id
      WHERE s.id = ${input.seedId}
      LIMIT 1
    `;
    const seed = seedRows[0];
    if (!seed) return { ok: false, error: 'seed_not_found' };
    if (seed.status === 'claimed') return { ok: false, error: 'seed_already_claimed' };
    if (seed.organization_id) {
      return { ok: false, error: seed.organization_id === input.organizationId ? 'client_already_onboard' : 'tenant_already_linked' };
    }

    // Don't pile a second agency invite onto a live token.
    const pending = await prisma.$queryRaw<{ agency_org_id: string | null }[]>`
      SELECT agency_org_id FROM directory_claim_tokens
      WHERE seed_id = ${input.seedId} AND consumed_at IS NULL AND expires_at > now()
        AND agency_org_id IS NOT NULL
      LIMIT 1
    `;
    if (pending[0]) {
      return { ok: false, error: pending[0].agency_org_id === input.organizationId ? 'claim_invite_pending' : 'claim_invite_pending_other_org' };
    }

    const overrideEmail = (input.merchantEmail || '').trim().toLowerCase();
    if (!seed.owner_email && !seed.owner_phone && !overrideEmail) {
      return { ok: false, error: 'merchant_contact_required' };
    }

    const { default: seedService } = await import('../DirectoryPresenceSeedService');
    const minted = await seedService.inviteSeed(input.seedId, 90, {
      actorId: input.invitedBy,
      actorType: 'user',
    });

    // Agency annotation + optional bound-email override (agency-supplied
    // contact — binds the token without touching seed provenance).
    const boundEmail = seed.owner_email || overrideEmail || null;
    const verificationRequired = !!(boundEmail || seed.owner_phone);
    await prisma.$executeRaw`
      UPDATE directory_claim_tokens
      SET agency_org_id = ${input.organizationId},
          agency_scopes = ${'{claim}'}::text[],
          bound_email = ${boundEmail},
          verification_required = ${verificationRequired},
          operator_approval_required = ${!verificationRequired}
      WHERE token = ${minted.token}
    `;

    const org = await prisma.organizations_list.findUnique({
      where: { id: input.organizationId },
      select: { name: true },
    });
    const orgName = org?.name || 'An agency partner';
    const emailSent = boundEmail
      ? await this.sendClaimInviteEmail(boundEmail, orgName, seed.business_name, minted.token, minted.shortCode, input.seedId)
      : false;

    await this.mirror(seed.tenant_id, 'agency_authorization.claim_invited', {
      actor: input.invitedBy,
      agencyOrgId: input.organizationId,
      seedId: input.seedId,
      sentTo: boundEmail ? maskEmail(boundEmail) : null,
      emailSent,
    });

    const { unifiedConfig } = await import('../../config/unifiedConfig');
    const frontendBase = unifiedConfig.frontendUrl.replace(/\/$/, '');
    return {
      ok: true,
      // Messages emit the compact /c/ claim link when a short code exists;
      // the code→token mapping is permanent, so it outlives the token.
      claimUrl: minted.shortCode ? `${frontendBase}/c/${minted.shortCode}` : `${frontendBase}/place/claim/${minted.token}`,
      expiresAt: minted.expiresAt.toISOString(),
      emailSent,
      businessName: seed.business_name ?? null,
      operatorApprovalRequired: !verificationRequired,
    };
  }

  /** Agency's pending/resolved claim invites (portal "claims" list). */
  async listClaimInvites(organizationId: string): Promise<any[]> {
    return prisma.$queryRaw<any[]>`
      SELECT dct.id AS token_id, dct.seed_id, dct.expires_at, dct.consumed_at,
             dct.created_at AS invited_at, dct.bound_email,
             l.business_name, s.city, s.state, s.status AS seed_status,
             CASE
               WHEN dct.consumed_at IS NOT NULL THEN 'claimed'
               WHEN dct.expires_at < now() THEN 'expired'
               ELSE 'pending'
             END AS status
      FROM directory_claim_tokens dct
      JOIN directory_presence_seeds s ON s.id = dct.seed_id
      JOIN directory_listings_list l ON l.id = s.listing_id
      WHERE dct.agency_org_id = ${organizationId}
      ORDER BY dct.created_at DESC
      LIMIT 200
    `;
  }

  /** Unclaimed published/invited seeds matching a name/city search — the
   *  portal's "claim a listing" picker. */
  async searchClaimableSeeds(organizationId: string, q: string): Promise<any[]> {
    const term = `%${(q || '').trim().toLowerCase()}%`;
    return prisma.$queryRaw<any[]>`
      SELECT s.id AS seed_id, s.city, s.state, s.category, s.status,
             l.business_name, s.owner_email IS NOT NULL OR s.owner_phone IS NOT NULL AS has_contact
      FROM directory_presence_seeds s
      JOIN directory_listings_list l ON l.id = s.listing_id
      JOIN tenants t ON t.id = s.tenant_id
      WHERE s.status IN ('published', 'invited')
        AND t.organization_id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM directory_claim_tokens dct
          WHERE dct.seed_id = s.id AND dct.consumed_at IS NULL
            AND dct.expires_at > now() AND dct.agency_org_id IS NOT NULL
        )
        AND (
          lower(l.business_name) LIKE ${term}
          OR lower(s.city) LIKE ${term}
        )
      ORDER BY l.business_name
      LIMIT 20
    `;
  }

  /**
   * Post-claim hook — called by DirectoryClaimService.acceptClaim when the
   * consumed token carries an agency annotation. Runs the same §9.5.1
   * activation as the consent handshake and records the canonical
   * authorization with claim_activity proof. Caller wraps this in try/catch —
   * a linking failure must never fail the claim itself.
   */
  async activateFromClaim(input: {
    tokenId: string;
    organizationId: string;
    tenantId: string;
    seedId: string;
    scopes: string[];
    consentedBy: string;
  }): Promise<{ linked: boolean }> {
    const tenant = await prisma.tenants.findUnique({
      where: { id: input.tenantId },
      select: { organization_id: true },
    });
    if (!tenant || (tenant.organization_id && tenant.organization_id !== input.organizationId)) {
      logger.warn('[PartnerLink] activateFromClaim — tenant linked elsewhere', undefined, {
        tenantId: input.tenantId,
        organizationId: input.organizationId,
        existing: tenant?.organization_id ?? null,
      });
      return { linked: false };
    }

    const scope = (input.scopes || [])
      .filter((s): s is AgencyConsentScope => (AGENCY_CONSENT_SCOPES as readonly string[]).includes(s));
    const finalScope = scope.length ? scope : ['claim' as AgencyConsentScope];

    const existing = await getPartnerConsentService().activeAuthorization(input.organizationId, input.tenantId);
    if (!existing) {
      await getPartnerConsentService().recordAuthorization({
        organizationId: input.organizationId,
        tenantId: input.tenantId,
        scope: finalScope,
        consentedBy: input.consentedBy,
        consentProof: { kind: 'claim_activity', ref: input.tokenId },
        legalVersions: null,
      });
    }

    await this.activateLink(input.organizationId, input.tenantId, {
      referralMetadata: { claimTokenId: input.tokenId, seedId: input.seedId, linkedBy: 'agency_claim' },
    });

    void getPartnerWebhookService().publish({
      organizationId: input.organizationId,
      eventType: 'client.claimed',
      tenantId: input.tenantId,
      data: { claimTokenId: input.tokenId, seedId: input.seedId, scope: finalScope },
    });
    return { linked: true };
  }

  // ── Agency-initiated POS / GBP connect (§9.1 mutating writes) ─────────

  /**
   * Initiate a provider OAuth connect on a consented client tenant. The
   * 'pos'/'gbp' authorization covers the agency *initiating* the connect —
   * the merchant still authenticates with the provider themselves (OAuth is
   * interactive), so the deliverable is the authorize URL, optionally mailed
   * to the tenant's owner. The caller (route) enforces hasScope first.
   */
  async initiateIntegrationConnect(input: {
    organizationId: string;
    tenantId: string;
    provider: 'clover' | 'google';
    initiatedBy: string;
    emailMerchant?: boolean;
  }): Promise<{
    ok: boolean; error?: string;
    connectUrl?: string; emailSent?: boolean; emailedTo?: string | null;
  }> {
    if (input.provider === 'clover') {
      // Mirror the merchant route's guard (integrations/clover.ts): a live
      // production connection is not re-authorizable; disconnected or
      // dead-token rows are.
      const integration = await prisma.clover_integrations_list.findFirst({
        where: { tenant_id: input.tenantId },
        select: { mode: true, status: true, access_token: true, last_sync_status: true },
      });
      const deadStates = ['token_expired', 'uninstalled'];
      if (integration && integration.mode === 'production'
          && integration.status === 'active' && integration.access_token
          && !deadStates.includes(integration.last_sync_status || '')) {
        return { ok: false, error: 'already_connected' };
      }
    }

    let connectUrl: string;
    if (input.provider === 'clover') {
      const { generateAuthorizationUrl } = await import('../clover-oauth');
      connectUrl = generateAuthorizationUrl(input.tenantId);
    } else {
      const { getAuthorizationUrl } = await import('../../lib/google/oauth');
      connectUrl = getAuthorizationUrl(input.tenantId);
    }

    let emailedTo: string | null = null;
    let emailSent = false;
    if (input.emailMerchant) {
      emailedTo = await this.resolveOwnerEmail(input.tenantId);
      if (emailedTo) {
        const [org, tenant] = await Promise.all([
          prisma.organizations_list.findUnique({ where: { id: input.organizationId }, select: { name: true } }),
          prisma.tenants.findUnique({ where: { id: input.tenantId }, select: { name: true } }),
        ]);
        emailSent = await this.sendConnectEmail(
          emailedTo,
          org?.name || 'An agency partner',
          tenant?.name ?? null,
          input.provider,
          connectUrl,
        );
      }
    }

    await this.mirror(input.tenantId, `agency_authorization.${input.provider}_connect_initiated`, {
      actor: input.initiatedBy,
      agencyOrgId: input.organizationId,
      emailedTo: emailedTo ? maskEmail(emailedTo) : null,
      emailSent,
    });

    return { ok: true, connectUrl, emailSent, emailedTo };
  }

  /** The tenant's OWNER (falling back to ADMIN) account email — the merchant
   *  contact for connect links. */
  private async resolveOwnerEmail(tenantId: string): Promise<string | null> {
    const members = await prisma.user_tenants.findMany({
      where: { tenant_id: tenantId, role: { in: ['OWNER', 'ADMIN'] } },
      select: { role: true, users: { select: { email: true } } },
    });
    const ordered = [...members].sort((a, b) => (a.role === 'OWNER' ? -1 : 0) - (b.role === 'OWNER' ? -1 : 0));
    return ordered[0]?.users?.email ?? null;
  }

  private async sendConnectEmail(email: string, orgName: string, businessName: string | null, provider: 'clover' | 'google', url: string): Promise<boolean> {
    try {
      const { emailService } = await import('../email-service.js');
      const { unifiedConfig } = await import('../../config/unifiedConfig');
      const what = provider === 'clover' ? 'Clover POS' : 'Google Business Profile';
      const biz = businessName || 'your business';
      await emailService.sendEmail({
        to: email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Partners',
        replyTo: unifiedConfig.emailReplyTo,
        subject: `Connect ${biz}'s ${what} to VisibleShelf`,
        text: `${orgName} has started connecting ${biz}'s ${what} to VisibleShelf.\n\nFinish the connection (you sign in with your ${what} account): ${url}\n\nIf you did not expect this, you can ignore this email — nothing connects without your sign-in.`,
        html: `<p><strong>${orgName}</strong> has started connecting <strong>${biz}</strong>'s ${what} to VisibleShelf.</p><p><a href="${url}">Finish the connection</a> (you sign in with your ${what} account).</p><p>If you did not expect this, you can ignore this email — nothing connects without your sign-in.</p>`,
      } as any);
      return true;
    } catch (err) {
      logger.error('[PartnerLink] connect email failed', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return false;
    }
  }

  private async sendClaimInviteEmail(email: string, orgName: string, businessName: string | null, token: string, shortCode: string | null, seedId: string): Promise<boolean> {
    try {
      const { emailService } = await import('../email-service.js');
      const { unifiedConfig } = await import('../../config/unifiedConfig');
      const frontendBase = unifiedConfig.frontendUrl.replace(/\/$/, '');
      // The tracked /qe/ short claim link (email surface → claim_invite_email
      // scan); falls back to the long path for legacy tokens with no code.
      const url = shortCode ? `${frontendBase}/qe/${shortCode}` : `${frontendBase}/place/claim/${token}`;
      // Report hook — hint at the free preview with the tracked /re/ short
      // link when a published report exists.
      let reportUrl: string | null = null;
      try {
        const { SeedIntelligenceReportService } = await import('../intelligence/SeedIntelligenceReportService');
        const published = await SeedIntelligenceReportService.getInstance().getLatestPublishedReport(seedId);
        if (published) {
          reportUrl = shortCode ? `${frontendBase}/re/${shortCode}` : `${frontendBase}/seed-report/${seedId}`;
        }
      } catch {
        reportUrl = null;
      }
      const biz = businessName || 'your business';
      await emailService.sendEmail({
        to: email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Partners',
        replyTo: unifiedConfig.emailReplyTo,
        subject: `${orgName} has set up your VisibleShelf listing — claim ${biz}`,
        text: `${orgName} has prepared a VisibleShelf listing for ${biz} and invited you to claim it.\n\nClaim your listing: ${url}${reportUrl ? `\n\nWe also put together a free report on what we found — see the preview: ${reportUrl} (claiming unlocks the full report).` : ''}\n\nClaiming is free — you pick your own web address, and the listing includes 5 product slots that put your items on the map where shoppers browse products. Claiming verifies you own the business and authorizes ${orgName} to manage the listing on your behalf. If you did not expect this, you can ignore this email.`,
        html: `<p><strong>${orgName}</strong> has prepared a VisibleShelf listing for <strong>${biz}</strong> and invited you to claim it.</p><p><a href="${url}">Claim your listing</a></p>${reportUrl ? `<p>We also put together a free report on what we found — <a href="${reportUrl}">see the preview</a> (claiming unlocks the full report).</p>` : ''}<p>Claiming is free — you pick your own web address, and the listing includes 5 product slots that put your items on the map where shoppers browse products. Claiming verifies you own the business and authorizes ${orgName} to manage the listing on your behalf. If you did not expect this, you can ignore this email.</p>`,
      } as any);
      return true;
    } catch (err) {
      logger.error('[PartnerLink] claim invite email failed', undefined, {
        error: { name: (err as any)?.name || 'Error', message: (err as any)?.message || String(err) },
      });
      return false;
    }
  }

  private async loadByToken(token: string): Promise<(InvitationRow & { otp_hash: string | null; otp_expires_at: string | null; otp_attempts: number }) | null> {
    if (!token || token.length < 16) return null;
    const rows = await prisma.$queryRaw<any[]>`
      SELECT * FROM agency_client_invitations
      WHERE token_hash = ${hashToken(token)}
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  private async settleExpired(id: string, tenantId: string): Promise<void> {
    await prisma.$executeRaw`
      UPDATE agency_client_invitations
      SET status = 'expired', resolved_at = now(), updated_at = now()
      WHERE id = ${id}::uuid AND status = 'pending'
    `;
    await this.mirror(tenantId, 'agency_authorization.expired', {});
  }

  private async mirror(tenantId: string, event: string, details: Record<string, any>): Promise<void> {
    try {
      const seeds = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM directory_presence_seeds WHERE tenant_id = ${tenantId} LIMIT 1
      `;
      const seedId = seeds[0]?.id;
      if (!seedId) return;
      const entry = {
        at: new Date().toISOString(),
        event,
        actor: details.actor ?? null,
        actorType: 'system' as const,
        details,
      };
      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET claim_activity = COALESCE(claim_activity, '[]'::jsonb) || ${JSON.stringify([entry])}::jsonb,
            updated_at = now()
        WHERE id = ${seedId}
      `;
    } catch (error) {
      logger.warn('[PartnerLink] claim_activity mirror failed', undefined, {
        error: { name: (error as any)?.name || 'Error', message: (error as any)?.message || String(error) },
        tenantId,
      });
    }
  }
}
