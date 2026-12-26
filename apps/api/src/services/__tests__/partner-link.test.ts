import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

// ====================
// MOCKS
// ====================

const { mockExecuteRaw, mockQueryRaw, mockTenantsFindUnique, mockUsersFindFirst, mockUserTenantsFindMany, mockUserTenantsFindUnique, mockOrgsFindUnique, mockSendEmail, mockInviteSeed, mockCloverAuthUrl, mockGoogleAuthUrl, mockCloverFindFirst } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
  mockTenantsFindUnique: vi.fn(),
  mockUsersFindFirst: vi.fn(),
  mockUserTenantsFindMany: vi.fn(),
  mockUserTenantsFindUnique: vi.fn(),
  mockOrgsFindUnique: vi.fn(),
  mockSendEmail: vi.fn(),
  mockInviteSeed: vi.fn(),
  mockCloverAuthUrl: vi.fn(),
  mockGoogleAuthUrl: vi.fn(),
  mockCloverFindFirst: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: {
    $executeRaw: mockExecuteRaw,
    $queryRaw: mockQueryRaw,
    tenants: { findUnique: mockTenantsFindUnique },
    users: { findFirst: mockUsersFindFirst },
    user_tenants: { findMany: mockUserTenantsFindMany, findUnique: mockUserTenantsFindUnique },
    organizations_list: { findUnique: mockOrgsFindUnique },
    clover_integrations_list: { findFirst: mockCloverFindFirst },
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

vi.mock('../email-service.js', () => ({
  emailService: { sendEmail: mockSendEmail },
}));

vi.mock('../DirectoryPresenceSeedService', () => ({
  default: { inviteSeed: mockInviteSeed },
}));

vi.mock('../clover-oauth', () => ({
  generateAuthorizationUrl: mockCloverAuthUrl,
}));

vi.mock('../../lib/google/oauth', () => ({
  getAuthorizationUrl: mockGoogleAuthUrl,
}));

vi.mock('../../config/unifiedConfig', () => ({
  unifiedConfig: { frontendUrl: 'https://app.test', emailReplyTo: 'noreply@test' },
}));

import { PartnerLinkService } from '../partner/PartnerLinkService';

const svc = new PartnerLinkService();

function sqlText(call: any): string {
  return call[0].join(' ');
}
function sqlValues(call: any): any[] {
  return call.slice(1);
}

const FUTURE = new Date(Date.now() + 60_000).toISOString();

const pendingInvite = (over: any = {}) => ({
  id: 'inv-1',
  organization_id: 'org-1',
  tenant_id: 'ten-1',
  merchant_email: 'owner@shop.com',
  scope: ['claim', 'gbp'],
  package_key: null,
  retail_price_cents: null,
  token_hash: crypto.createHash('sha256').update('tok-0123456789abcdef0').digest('hex'),
  status: 'pending',
  invited_by: 'agency-user-1',
  invited_at: new Date().toISOString(),
  expires_at: FUTURE,
  resolved_at: null,
  otp_hash: null,
  otp_expires_at: null,
  otp_attempts: 0,
  ...over,
});

const legal = { accepted: true, termsVersion: 'terms-2027-01', privacyVersion: 'privacy-2026-11' };

beforeEach(() => {
  vi.clearAllMocks();
  mockExecuteRaw.mockResolvedValue(1);
  mockQueryRaw.mockResolvedValue([]);
  mockSendEmail.mockResolvedValue({ success: true });
  mockOrgsFindUnique.mockResolvedValue({ name: 'Acme Agency', metadata: { type: 'agency', billingMode: 'agency_billed' } });
});

describe('createInvitation', () => {
  it('resolves the merchant by email and inserts a pending invite', async () => {
    mockUsersFindFirst.mockResolvedValue({ id: 'u-1' });
    mockUserTenantsFindMany.mockResolvedValue([
      { tenants: { id: 'ten-1', name: 'Corner Shop', slug: 'corner-shop', organization_id: null } },
    ]);
    mockQueryRaw
      .mockResolvedValueOnce([]) // activeAuthorization
      .mockResolvedValueOnce([]) // pending-invite check
      .mockResolvedValueOnce([pendingInvite()]); // insert returning

    const result = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'agency-user-1',
      merchantEmail: 'Owner@Shop.com', scope: ['claim', 'gbp'],
    });

    expect(result.ok).toBe(true);
    expect(mockSendEmail).toHaveBeenCalledOnce();
    const insertCall = mockQueryRaw.mock.calls[2];
    expect(sqlText(insertCall)).toContain('INSERT INTO agency_client_invitations');
    expect(sqlValues(insertCall)).toContain('owner@shop.com');
  });

  it('returns merchant_not_found when the email has no account', async () => {
    mockUsersFindFirst.mockResolvedValue(null);
    const result = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'a', merchantEmail: 'x@y.z', scope: ['claim'],
    });
    expect(result).toMatchObject({ ok: false, error: 'merchant_not_found' });
  });

  it('returns merchant_ambiguous with candidates when several unlinked tenants match', async () => {
    mockUsersFindFirst.mockResolvedValue({ id: 'u-1' });
    mockUserTenantsFindMany.mockResolvedValue([
      { tenants: { id: 't1', name: 'A', slug: 'a', organization_id: null } },
      { tenants: { id: 't2', name: 'B', slug: 'b', organization_id: null } },
    ]);
    const result = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'a', merchantEmail: 'x@y.z', scope: ['claim'],
    });
    expect(result).toMatchObject({ ok: false, error: 'merchant_ambiguous' });
    expect(result.candidates).toHaveLength(2);
  });

  it('refuses when a live authorization already covers the pair', async () => {
    mockTenantsFindUnique.mockResolvedValue({ id: 'ten-1', name: 'S', slug: 's', organization_id: null });
    mockQueryRaw
      .mockResolvedValueOnce([{ id: 'aca-1' }]) // activeAuthorization exists
    const res = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'a', merchantEmail: 'x@y.z', tenantId: 'ten-1', scope: ['claim'],
    });
    expect(res).toMatchObject({ ok: false, error: 'consent_exists' });
  });

  it('returns invite_pending when a live invite already exists', async () => {
    mockTenantsFindUnique.mockResolvedValue({ id: 'ten-1', name: 'S', slug: 's', organization_id: null });
    mockQueryRaw
      .mockResolvedValueOnce([]) // activeAuthorization
      .mockResolvedValueOnce([{ id: 'i-9', organization_id: 'org-1' }]); // pending invite
    const res = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'a', merchantEmail: 'x@y.z', tenantId: 'ten-1', scope: ['claim'],
    });
    expect(res).toMatchObject({ ok: false, error: 'invite_pending' });
  });

  it('rejects invalid scope values', async () => {
    const res = await svc.createInvitation({
      organizationId: 'org-1', invitedBy: 'a', merchantEmail: 'x@y.z', scope: ['claim', 'nonsense'],
    });
    expect(res).toMatchObject({ ok: false });
    expect(res.error).toContain('invalid_scope');
  });
});

describe('summaryByToken', () => {
  it('renders agency, business, scopes and masked email for a live invite', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite()]);
    mockTenantsFindUnique.mockResolvedValue({ name: 'Corner Shop' });
    const s = await svc.summaryByToken('tok-0123456789abcdef0');
    expect(s).toMatchObject({
      ok: true, agencyName: 'Acme Agency', businessName: 'Corner Shop',
      scope: ['claim', 'gbp'], merchantEmailMasked: 'o***@shop.com', status: 'pending',
    });
  });

  it('settles an expired invite and reports invitation_expired', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite({ expires_at: new Date(Date.now() - 1000).toISOString() })]);
    const s = await svc.summaryByToken('tok-0123456789abcdef0');
    expect(s).toMatchObject({ ok: false, error: 'invitation_expired' });
    expect(sqlText(mockExecuteRaw.mock.calls[0])).toContain("status = 'expired'");
  });

  it('rejects an unknown token', async () => {
    mockQueryRaw.mockResolvedValueOnce([]);
    expect(await svc.summaryByToken('nope-nope-nope-nope-nope')).toMatchObject({ ok: false, error: 'invalid_token' });
  });
});

describe('sendOtp', () => {
  it('stores a bcrypt hash and emails the merchant', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite()]);
    const res = await svc.sendOtp('tok-0123456789abcdef0');
    expect(res).toMatchObject({ ok: true, sentTo: 'o***@shop.com', emailSent: true });
    const otpUpdate = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('otp_hash'));
    expect(otpUpdate).toBeTruthy();
    const hash = sqlValues(otpUpdate!)[0];
    expect(hash.startsWith('$2')).toBe(true); // bcrypt hash, never the raw code
  });
});

describe('accept', () => {
  it('requires legal acceptance first', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite()]);
    const res = await svc.accept({ token: 'tok-0123456789abcdef0', legal: { accepted: false } });
    expect(res).toMatchObject({ ok: false, error: 'legal_acceptance_required', legalAcceptanceRequired: true });
  });

  it('rejects a stale legal version', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite()]);
    const res = await svc.accept({ token: 'tok-0123456789abcdef0', legal: { accepted: true, termsVersion: 'terms-2020', privacyVersion: 'privacy-2020' } });
    expect(res).toMatchObject({ ok: false, error: 'legal_acceptance_version_mismatch' });
  });

  it('OTP path: wrong code bumps attempts and returns invalid_otp', async () => {
    const inv = pendingInvite({ otp_hash: await bcrypt.hash('123456', 10), otp_expires_at: FUTURE });
    mockQueryRaw.mockResolvedValueOnce([inv]);
    const res = await svc.accept({ token: 'tok-0123456789abcdef0', otpCode: '000000', legal });
    expect(res).toMatchObject({ ok: false, error: 'invalid_otp' });
    expect(sqlText(mockExecuteRaw.mock.calls[0])).toContain('otp_attempts = otp_attempts + 1');
  });

  it('OTP path: correct code writes intake_verification consent + activates the link', async () => {
    const code = '654321';
    const inv = pendingInvite({ otp_hash: await bcrypt.hash(code, 10), otp_expires_at: FUTURE });
    mockQueryRaw
      .mockResolvedValueOnce([inv])        // loadByToken
      .mockResolvedValueOnce([])           // activeAuthorization
      .mockResolvedValueOnce([{ id: 'aca-1' }]); // consent insert returning
    mockTenantsFindUnique.mockResolvedValue({ id: 'ten-1', organization_id: null, metadata: {} });

    const res = await svc.accept({ token: 'tok-0123456789abcdef0', otpCode: code, legal });
    expect(res).toMatchObject({ ok: true, tenantId: 'ten-1', organizationId: 'org-1', proof: 'intake_verification' });

    const consentInsert = mockQueryRaw.mock.calls[2];
    expect(sqlText(consentInsert)).toContain('INSERT INTO agency_client_authorizations');
    const proof = JSON.parse(sqlValues(consentInsert)[4]);
    expect(proof).toMatchObject({ kind: 'intake_verification', ref: 'inv-1' });

    const linkUpdate = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('organization_id'));
    expect(linkUpdate).toBeTruthy();
    const meta = JSON.parse(sqlValues(linkUpdate!)[1]);
    expect(meta).toMatchObject({ managedByAgency: true, agencyOrgId: 'org-1', billingMode: 'agency_billed' });

    const referral = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('partner_referrals'));
    expect(referral).toBeTruthy();

    const accepted = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes("status = 'accepted'"));
    expect(accepted).toBeTruthy();
  });

  it('portal path: a signed-in tenant admin accepts without OTP', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([pendingInvite()])     // loadByToken
      .mockResolvedValueOnce([])                    // activeAuthorization
      .mockResolvedValueOnce([{ id: 'aca-1' }]);    // consent insert
    mockUserTenantsFindUnique.mockResolvedValue({ role: 'OWNER' });
    mockTenantsFindUnique.mockResolvedValue({ id: 'ten-1', organization_id: null, metadata: {} });

    const res = await svc.accept({ token: 'tok-0123456789abcdef0', authedUserId: 'merchant-u1', legal });
    expect(res).toMatchObject({ ok: true, proof: 'portal_acceptance' });

    const consentInsert = mockQueryRaw.mock.calls[2];
    const proof = JSON.parse(sqlValues(consentInsert)[4]);
    expect(proof.kind).toBe('portal_acceptance');
    expect(sqlValues(consentInsert)).toContain('merchant-u1'); // consented_by
  });

  it('refuses when the tenant was linked to a different org mid-flight', async () => {
    mockQueryRaw.mockResolvedValueOnce([pendingInvite()]);
    mockUserTenantsFindUnique.mockResolvedValue({ role: 'OWNER' });
    mockTenantsFindUnique.mockResolvedValue({ id: 'ten-1', organization_id: 'org-other', metadata: {} });
    const res = await svc.accept({ token: 'tok-0123456789abcdef0', authedUserId: 'merchant-u1', legal });
    expect(res).toMatchObject({ ok: false, error: 'tenant_already_linked' });
  });

  it('caps OTP attempts', async () => {
    const inv = pendingInvite({ otp_hash: 'h', otp_expires_at: FUTURE, otp_attempts: 5 });
    mockQueryRaw.mockResolvedValueOnce([inv]);
    const res = await svc.accept({ token: 'tok-0123456789abcdef0', otpCode: '123456', legal });
    expect(res).toMatchObject({ ok: false, error: 'otp_attempts_exceeded' });
  });
});

describe('createClaimInvite', () => {
  const seed = (over: any = {}) => ({
    id: 'seed-1', tenant_id: 'ten-9', status: 'published',
    owner_email: 'owner@shop.com', owner_phone: null,
    business_name: 'Corner Shop', organization_id: null,
    ...over,
  });

  beforeEach(() => {
    mockInviteSeed.mockResolvedValue({ token: 'ctok-1', shortCode: 'abc123', expiresAt: new Date(FUTURE) });
  });

  it('mints an agency-annotated claim token, emails the owner and mirrors', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([seed()])                 // seed lookup
      .mockResolvedValueOnce([])                       // pending agency token check
      .mockResolvedValueOnce([])                       // published report check (none)
      .mockResolvedValueOnce([{ id: 'seed-1' }]);      // mirror seed lookup

    const res = await svc.createClaimInvite({
      organizationId: 'org-1', invitedBy: 'agency-user-1', seedId: 'seed-1',
    });

    expect(res).toMatchObject({ ok: true, businessName: 'Corner Shop', emailSent: true, operatorApprovalRequired: false });
    expect(res.claimUrl).toBe('https://app.test/c/abc123');
    expect(mockInviteSeed).toHaveBeenCalledWith('seed-1', 90, { actorId: 'agency-user-1', actorType: 'user' });

    const stamp = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('agency_org_id'));
    expect(stamp).toBeTruthy();
    expect(sqlValues(stamp!)).toContain('org-1');
    expect(sqlValues(stamp!)).toContain('{claim}');

    expect(mockSendEmail).toHaveBeenCalledOnce();
    const mirror = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('claim_activity'));
    expect(mirror).toBeTruthy();
    const entry = JSON.parse(sqlValues(mirror!)[0])[0];
    expect(entry.event).toBe('agency_authorization.claim_invited');
  });

  it('refuses a claimed seed', async () => {
    mockQueryRaw.mockResolvedValueOnce([seed({ status: 'claimed' })]);
    const res = await svc.createClaimInvite({ organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1' });
    expect(res).toMatchObject({ ok: false, error: 'seed_already_claimed' });
  });

  it('refuses a seed whose tenant is already in an org', async () => {
    mockQueryRaw.mockResolvedValueOnce([seed({ organization_id: 'org-other' })]);
    const res = await svc.createClaimInvite({ organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1' });
    expect(res).toMatchObject({ ok: false, error: 'tenant_already_linked' });
  });

  it('distinguishes a seed already onboard with this org', async () => {
    mockQueryRaw.mockResolvedValueOnce([seed({ organization_id: 'org-1' })]);
    const res = await svc.createClaimInvite({ organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1' });
    expect(res).toMatchObject({ ok: false, error: 'client_already_onboard' });
  });

  it('refuses when a live agency claim invite already exists on the seed', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([seed()])
      .mockResolvedValueOnce([{ agency_org_id: 'org-1' }]);
    const res = await svc.createClaimInvite({ organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1' });
    expect(res).toMatchObject({ ok: false, error: 'claim_invite_pending' });
  });

  it('requires a contact when the seed has none and no override is given', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([seed({ owner_email: null, owner_phone: null })])
      .mockResolvedValueOnce([]);
    const res = await svc.createClaimInvite({ organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1' });
    expect(res).toMatchObject({ ok: false, error: 'merchant_contact_required' });
    expect(mockInviteSeed).not.toHaveBeenCalled();
  });

  it('binds an agency-supplied email when the seed has no owner contact', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([seed({ owner_email: null, owner_phone: null })])
      .mockResolvedValueOnce([])                        // pending check
      .mockResolvedValueOnce([])                        // published report check (none)
      .mockResolvedValueOnce([{ id: 'seed-1' }]);       // mirror lookup

    const res = await svc.createClaimInvite({
      organizationId: 'org-1', invitedBy: 'a', seedId: 'seed-1', merchantEmail: 'Owner@Shop.com',
    });

    expect(res).toMatchObject({ ok: true, emailSent: true });
    const stamp = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('agency_org_id'));
    expect(sqlValues(stamp!)).toContain('owner@shop.com');
    expect(sqlValues(stamp!)).toContain(true); // verification_required recomputed on
  });
});

describe('activateFromClaim', () => {
  it('records claim_activity consent and activates the link', async () => {
    mockTenantsFindUnique.mockResolvedValue({ organization_id: null });
    mockQueryRaw
      .mockResolvedValueOnce([])                        // activeAuthorization
      .mockResolvedValueOnce([{ id: 'aca-1' }])         // consent insert returning
      .mockResolvedValueOnce([{ id: 'seed-1' }]);       // mirrorToClaimActivity seed lookup

    const res = await svc.activateFromClaim({
      tokenId: 'tok-9', organizationId: 'org-1', tenantId: 'ten-9', seedId: 'seed-1',
      scopes: ['claim'], consentedBy: 'merchant-u1',
    });

    expect(res).toEqual({ linked: true });
    const consentInsert = mockQueryRaw.mock.calls[1];
    expect(sqlText(consentInsert)).toContain('INSERT INTO agency_client_authorizations');
    const proof = JSON.parse(sqlValues(consentInsert)[4]);
    expect(proof).toMatchObject({ kind: 'claim_activity', ref: 'tok-9' });

    const linkUpdate = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('SET organization_id'));
    expect(linkUpdate).toBeTruthy();
    const meta = JSON.parse(sqlValues(linkUpdate!)[1]);
    expect(meta).toMatchObject({ managedByAgency: true, agencyOrgId: 'org-1', billingMode: 'agency_billed' });

    const referral = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('partner_referrals'));
    const refMeta = JSON.parse(sqlValues(referral!)[2]);
    expect(refMeta).toMatchObject({ claimTokenId: 'tok-9', linkedBy: 'agency_claim' });
  });

  it('defaults the scope to claim when the token carries none', async () => {
    mockTenantsFindUnique.mockResolvedValue({ organization_id: null });
    mockQueryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'aca-1' }])
      .mockResolvedValueOnce([]);

    await svc.activateFromClaim({
      tokenId: 'tok-9', organizationId: 'org-1', tenantId: 'ten-9', seedId: 'seed-1',
      scopes: [], consentedBy: 'm',
    });
    const scopeVal = sqlValues(mockQueryRaw.mock.calls[1])[2];
    expect(scopeVal).toEqual(['claim']);
  });

  it('refuses to relink a tenant already in another org', async () => {
    mockTenantsFindUnique.mockResolvedValue({ organization_id: 'org-other' });
    const res = await svc.activateFromClaim({
      tokenId: 'tok-9', organizationId: 'org-1', tenantId: 'ten-9', seedId: 'seed-1',
      scopes: ['claim'], consentedBy: 'm',
    });
    expect(res).toEqual({ linked: false });
    expect(mockExecuteRaw).not.toHaveBeenCalled();
  });
});

describe('initiateIntegrationConnect', () => {
  beforeEach(() => {
    mockCloverAuthUrl.mockReturnValue('https://clover.test/oauth?state=xyz');
    mockGoogleAuthUrl.mockReturnValue('https://google.test/oauth?state=xyz');
  });

  it('clover: returns the authorize URL and mirrors the initiation', async () => {
    mockCloverFindFirst.mockResolvedValue(null);
    mockQueryRaw.mockResolvedValueOnce([{ id: 'seed-1' }]); // mirror seed lookup

    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'clover', initiatedBy: 'agency-user-1',
    });

    expect(res).toMatchObject({ ok: true, connectUrl: 'https://clover.test/oauth?state=xyz' });
    expect(mockCloverAuthUrl).toHaveBeenCalledWith('ten-9');
    const mirror = mockExecuteRaw.mock.calls.find((c) => sqlText(c).includes('claim_activity'));
    const entry = JSON.parse(sqlValues(mirror!)[0])[0];
    expect(entry.event).toBe('agency_authorization.clover_connect_initiated');
  });

  it('clover: refuses a live production connection', async () => {
    mockCloverFindFirst.mockResolvedValue({
      mode: 'production', status: 'active', access_token: 'tok', last_sync_status: 'ok',
    });
    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'clover', initiatedBy: 'a',
    });
    expect(res).toMatchObject({ ok: false, error: 'already_connected' });
    expect(mockCloverAuthUrl).not.toHaveBeenCalled();
  });

  it('clover: a dead-token row is re-authorizable', async () => {
    mockCloverFindFirst.mockResolvedValue({
      mode: 'production', status: 'active', access_token: 'tok', last_sync_status: 'uninstalled',
    });
    mockQueryRaw.mockResolvedValueOnce([]);
    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'clover', initiatedBy: 'a',
    });
    expect(res).toMatchObject({ ok: true });
  });

  it('google: issues the URL without a connection guard (multi-account is valid)', async () => {
    mockQueryRaw.mockResolvedValueOnce([]);
    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'google', initiatedBy: 'a',
    });
    expect(res).toMatchObject({ ok: true, connectUrl: 'https://google.test/oauth?state=xyz' });
    expect(mockCloverFindFirst).not.toHaveBeenCalled();
  });

  it('emailMerchant resolves the OWNER email and sends the connect link', async () => {
    mockCloverFindFirst.mockResolvedValue(null);
    mockUserTenantsFindMany.mockResolvedValue([
      { role: 'ADMIN', users: { email: 'admin@shop.com' } },
      { role: 'OWNER', users: { email: 'owner@shop.com' } },
    ]);
    mockQueryRaw.mockResolvedValueOnce([{ id: 'seed-1' }]);

    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'clover',
      initiatedBy: 'a', emailMerchant: true,
    });

    expect(res).toMatchObject({ ok: true, emailSent: true, emailedTo: 'owner@shop.com' });
    expect(mockSendEmail).toHaveBeenCalledOnce();
    expect(mockSendEmail.mock.calls[0][0].to).toBe('owner@shop.com');
  });

  it('emailMerchant with no owner contact returns the URL unsent', async () => {
    mockCloverFindFirst.mockResolvedValue(null);
    mockUserTenantsFindMany.mockResolvedValue([]);
    mockQueryRaw.mockResolvedValueOnce([]);
    const res = await svc.initiateIntegrationConnect({
      organizationId: 'org-1', tenantId: 'ten-9', provider: 'clover',
      initiatedBy: 'a', emailMerchant: true,
    });
    expect(res).toMatchObject({ ok: true, emailSent: false, emailedTo: null });
  });
});

describe('decline + cancel', () => {
  it('decline marks the invite declined and mirrors to claim_activity', async () => {
    mockQueryRaw
      .mockResolvedValueOnce([pendingInvite()])  // loadByToken
      .mockResolvedValueOnce([{ id: 'seed-1' }]); // seed mirror lookup
    const res = await svc.decline('tok-0123456789abcdef0');
    expect(res).toMatchObject({ ok: true });
    expect(sqlText(mockExecuteRaw.mock.calls[0])).toContain("status = 'declined'");
    const mirror = mockExecuteRaw.mock.calls[1];
    const entry = JSON.parse(sqlValues(mirror)[0])[0];
    expect(entry.event).toBe('agency_authorization.declined');
  });

  it('cancel only resolves a pending invite', async () => {
    mockExecuteRaw.mockResolvedValueOnce(1); // update
    mockQueryRaw.mockResolvedValueOnce([{ tenant_id: 'ten-1' }]);
    expect(await svc.cancel('org-1', 'inv-1', 'u')).toMatchObject({ ok: true });

    mockExecuteRaw.mockClear();
    mockExecuteRaw.mockResolvedValueOnce(0);
    expect(await svc.cancel('org-1', 'inv-1')).toMatchObject({ ok: false, error: 'invitation_not_pending' });
  });
});
