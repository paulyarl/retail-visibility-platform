'use client';

import { useEffect, useState, useCallback, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import DirectoryClaimListingEditor from './DirectoryClaimListingEditor';
import ClaimSlugPicker from './ClaimSlugPicker';
import ClaimVerificationPanel from './ClaimVerificationPanel';
import {
  PasswordInput,
  PinInput,
} from '@mantine/core';
import {
  IconCheck,
  IconAlertCircle,
  IconMapPin,
  IconPhone,
  IconClock,
  IconArrowLeft,
  IconArrowRight,
  IconShoppingCart,
  IconShieldCheck,
  IconSparkles,
  IconTag,
  IconPencil,
  IconUser,
  IconMail,
} from '@tabler/icons-react';
import { getCategoryUrl } from '@/utils/slug';
import GoogleMapEmbed from '@/components/shared/GoogleMapEmbed';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import SurfacePolicyNotice from '@/components/policy/SurfacePolicyNotice';
import directoryClaimPublicService, {
  DirectoryClaimSummary,
  DirectoryClaimAcceptResult,
  OwnerClaimVerification,
} from '@/services/DirectoryClaimPublicService';
import directoryPresenceUpgradeService from '@/services/DirectoryPresenceUpgradeService';
import type { UpgradeSolution, UpgradeTierOption } from '@/services/DirectoryPresenceUpgradeService';
import { ASSEMBLED_START_LINE, CONNECT_CONNECTIVE_LINE, CONNECT_GATE_COPY, FALLBACK_PACKAGE_RUNGS, PACKAGE_UNLOCK_COPY, PACKAGE_ADDONS, SOLUTION_SETTINGS_PATH, sortPackageRungs } from '@/lib/package-ladder';
import AddonsStrip from '@/components/AddonsStrip';
import customerAuthService from '@/services/CustomerAuthService';
import { useCustomerAuth } from '@/contexts/CustomerAuthContext';

type PageState = 'loading' | 'valid' | 'expired' | 'claimed' | 'rejected' | 'invalid' | 'misaligned' | 'success' | 'otp_sent' | 'email_sent' | 'pending_approval';

const PAGE_STATES: PageState[] = ['loading', 'valid', 'expired', 'claimed', 'rejected', 'invalid', 'misaligned', 'success', 'otp_sent', 'email_sent', 'pending_approval'];

/**
 * Dev-only render fixture (spec §12.10 #18) — ?state=<name> forces a state so
 * every page state is sloplint-renderable without a live token lifecycle.
 * Non-production only; the override is ignored in production builds.
 */
const FIXTURE_SUMMARY: DirectoryClaimSummary = {
  seedId: 'dps-fixture',
  slug: 'african-grocery-indy',
  businessName: 'African Grocery Store',
  category: 'African Grocery Store',
  city: 'Indianapolis',
  state: 'IN',
  address: '123 Main St, Indianapolis, IN',
  zipCode: '46224',
  phone: '(317) 555-0123',
  website: null,
  email: null,
  logoUrl: null,
  notes: null,
  latitude: 39.8,
  longitude: -86.25,
  primaryCategory: 'African Grocery Store',
  secondaryCategories: ['International Market', 'Caribbean Grocery'],
  businessHours: {
    monday: { open: '09:00', close: '18:00', closed: false },
    tuesday: { open: '09:00', close: '18:00', closed: false },
    wednesday: { open: '09:00', close: '18:00', closed: false },
    thursday: { open: '09:00', close: '18:00', closed: false },
    friday: { open: '09:00', close: '18:00', closed: false },
    saturday: { open: '10:00', close: '16:00', closed: false },
    sunday: { open: '11:00', close: '15:00', closed: false },
  },
  socialLinks: [],
  snapEbtReported: true,
  attributes: [
    { key: 'snap_ebt', label: 'SNAP/EBT accepted', sourcePlatform: 'snap_retailer_list' },
    { key: 'wheelchair_accessible', label: 'Wheelchair accessible', sourcePlatform: 'google_maps' },
  ],
  ownerProposedCategories: [],
  isExpired: false,
  isConsumed: false,
  expiresAt: '2099-01-01T00:00:00Z',
  consumedAt: null,
  claimRequestStatus: null,
  seedFidelity: 'aligned',
  legalDocuments: {
    terms: { label: 'Terms of Service', version: 'v1', path: '/terms' },
    privacy: { label: 'Privacy Policy', version: 'v1', path: '/privacy' },
  },
} as DirectoryClaimSummary;

const FIXTURE_CLAIM_RESULT: DirectoryClaimAcceptResult = {
  success: true,
  tenantId: 'fixture-tenant',
  requiresPasswordSetup: false,
} as DirectoryClaimAcceptResult;

/**
 * Best-effort platform (Auth0) session detection for success-screen CTAs.
 * Auth0's real session cookie (appSession) is httpOnly and invisible to
 * document.cookie; the SDK sets non-httpOnly auth0_email / auth0_id marker
 * cookies at login (lib/auth0.ts onCallback). A false negative is benign —
 * /auth/login bounces an authenticated user straight back to the returnTo
 * target (see .devin/skills/fix-auth0-redirect-loop.md).
 */
function detectPlatformSession(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    document.cookie.includes('auth0_email=') ||
    document.cookie.includes('auth0_id=') ||
    document.cookie.includes('auth0.')
  );
}

/** Compact hours line — groups days sharing open/close into "Mon–Fri 9:00–18:00" ranges. */
function formatHoursCompact(raw: DirectoryClaimSummary['businessHours']): { days: string; open: string; close: string }[] {
  if (!raw || typeof raw !== 'object') return [];
  const DAYS = [
    ['monday', 'Mon'], ['tuesday', 'Tue'], ['wednesday', 'Wed'], ['thursday', 'Thu'],
    ['friday', 'Fri'], ['saturday', 'Sat'], ['sunday', 'Sun'],
  ] as const;
  const open = DAYS
    .map(([key, label]) => ({ key, label, d: (raw as any)[key] }))
    .filter((x) => x.d && typeof x.d === 'object' && x.d.closed === false && x.d.open && x.d.close);
  if (open.length === 0) return [];
  const groups: { days: string[]; open: string; close: string }[] = [];
  for (const d of open) {
    const last = groups[groups.length - 1];
    if (last && last.open === d.d.open && last.close === d.d.close) last.days.push(d.label);
    else groups.push({ days: [d.label], open: d.d.open, close: d.d.close });
  }
  return groups.map((g) => ({
    days: g.days.length > 2 ? `${g.days[0]}–${g.days[g.days.length - 1]}` : g.days.join(', '),
    open: g.open,
    close: g.close,
  }));
}

export default function DirectoryClaimClient() {
  const params = useParams();
  const searchParams = useSearchParams();
  const { customer, refreshCustomer } = useCustomerAuth();
  const token = (params?.token as string) || '';

  // Dev-only state fixture (?state=<name>) — non-production guard.
  const stateOverride =
    process.env.NODE_ENV !== 'production'
      ? (searchParams?.get('state') as PageState | null)
      : null;
  const stateOverrideValid = !!stateOverride && PAGE_STATES.includes(stateOverride);

  const [state, setState] = useState<PageState>('loading');
  const [summary, setSummary] = useState<DirectoryClaimSummary | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [initiating, setInitiating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [claimResult, setClaimResult] = useState<DirectoryClaimAcceptResult | null>(null);
  // Best-effort platform (Auth0) session presence — drives the session-aware
  // success-screen CTAs (see detectPlatformSession).
  const [hasPlatformSession, setHasPlatformSession] = useState(false);

  // Claim-time owner verification (migration 274) — the consent gate. Null
  // until the owner checks the confirmation box; required to submit.
  const [verification, setVerification] = useState<OwnerClaimVerification | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);

  // Optional pre-claim listing corrections (address/phone/hours/etc.) — the
  // same optional-submission pattern as the post-submit review screen.
  const [showListingEditor, setShowListingEditor] = useState(false);

  // Claimant verification fields (for operator-approval claims)
  const [claimantFirstName, setClaimantFirstName] = useState('');
  const [claimantLastName, setClaimantLastName] = useState('');
  const [claimantPhone, setClaimantPhone] = useState('');
  const [claimantBusinessAddress, setClaimantBusinessAddress] = useState('');

  // Proof attachments (uploaded after claim submission, while pending)
  const [uploadedProofs, setUploadedProofs] = useState<Array<{
    attachmentId: string; fileName: string; fileType: string; fileSize: number;
  }>>([]);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);

  // Password setup for promoted OAuth-only customers
  const [platformPassword, setPlatformPassword] = useState('');
  const [platformPasswordConfirm, setPlatformPasswordConfirm] = useState('');
  const [settingPassword, setSettingPassword] = useState(false);
  const [passwordSet, setPasswordSet] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (stateOverrideValid) {
      setSummary(FIXTURE_SUMMARY);
      setClaimResult(FIXTURE_CLAIM_RESULT);
      if (stateOverride === 'otp_sent' || stateOverride === 'email_sent') {
        setSentTo('owner@example.com');
      }
      setState(stateOverride);
      return;
    }
    if (!token) {
      setState('invalid');
      return;
    }
    try {
      const s = await directoryClaimPublicService.getClaimSummary(token);
      if (!s) {
        setState('invalid');
        return;
      }
      setSummary(s);
      if (s.claimRequestStatus === 'rejected') {
        // Rejection consumes the token — check before isConsumed so the owner
        // sees "not approved" rather than the misleading Already Claimed.
        setState('rejected');
      } else if (s.isConsumed) {
        setState('claimed');
      } else if (s.isExpired) {
        setState('expired');
      } else if (s.claimRequestStatus === 'pending') {
        // Claimant revisiting while under review — restore the pending screen
        // (proof upload + corrections) instead of the submit form.
        setState('pending_approval');
      } else if (s.claimEmailVerificationPending) {
        // Claimant revisiting before clicking their emailed confirmation
        // link (migration 358) — restore the "check your email" screen.
        setSentTo(s.claimVerificationSentTo || null);
        setState('email_sent');
      } else if (s.seedFidelity === 'misaligned') {
        setState('misaligned');
      } else {
        setState('valid');
      }
    } catch {
      setState('invalid');
    }
  }, [token, stateOverride, stateOverrideValid]);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  // Prefill claimant contact fields from the customer session — the data is
  // already on the account; don't make the owner retype it. Only fills
  // fields the owner hasn't typed into.
  useEffect(() => {
    if (!customer) return;
    setClaimantFirstName((v) => v || customer.firstName || '');
    setClaimantLastName((v) => v || customer.lastName || '');
    setClaimantPhone((v) => v || customer.phone || '');
  }, [customer]);

  // Refresh the teaser cards from the authenticated options endpoint when a
  // platform session exists (e.g., an existing platform user claiming from a
  // logged-in browser). Skipped otherwise — that endpoint requires an Auth0
  // session and the options embedded in the accept response are already
  // fresh (claim handoff spec — Data source).
  const refreshTenantId = claimResult?.tenantId;
  useEffect(() => {
    if (state !== 'success' || !hasPlatformSession || !refreshTenantId) return;
    let cancelled = false;
    (async () => {
      const opts = await directoryPresenceUpgradeService.getUpgradeOptions(refreshTenantId);
      if (!cancelled && opts && Array.isArray(opts.upgradeOptions) && opts.upgradeOptions.length > 0) {
        setClaimResult((prev) => prev ? {
          ...prev,
          currentTier: opts.currentTier,
          isGatewayUpgrade: opts.isGatewayUpgrade,
          upgradeOptions: opts.upgradeOptions,
          solutions: opts.solutions,
        } : prev);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, hasPlatformSession, refreshTenantId]);

  const handleInitiate = async () => {
    setInitiating(true);
    setError(null);
    try {
      const result = await directoryClaimPublicService.initiateClaim(token, {
        claimantFirstName: claimantFirstName.trim() || undefined,
        claimantLastName: claimantLastName.trim() || undefined,
        claimantPhone: claimantPhone.trim() || undefined,
        claimantBusinessAddress: claimantBusinessAddress.trim() || undefined,
        // Pass customer identity from the frontend context as a fallback
        // in case the optionalCustomerAuth middleware doesn't parse the JWT
        // (PublicApiSingleton may not forward the Authorization header)
        customerEmail: customer?.email || undefined,
        customerId: customer?.id || undefined,
        verification: verification && legalAccepted && summary?.legalDocuments
          ? {
              ...verification,
              legalAcceptance: {
                accepted: true,
                termsVersion: summary.legalDocuments.terms.version,
                privacyVersion: summary.legalDocuments.privacy.version,
              },
            }
          : verification ?? undefined,
      });
      if (result.error) {
        setError(result.error);
      } else if (result.verificationRequired) {
        setSentTo(result.sentTo || null);
        setState('otp_sent');
      } else if (result.operatorApprovalRequired) {
        if (result.claimantVerificationRequired) {
          // Proof-of-inbox first (migration 358) — the request is only
          // filed once the emailed confirmation link is clicked.
          setSentTo(result.sentTo || null);
          setState('email_sent');
        } else {
          setState('pending_approval');
        }
      } else {
        // No verification required — proceed directly to accept
        await handleAccept();
      }
    } catch (err: any) {
      setError(err?.message || 'initiate_failed');
    } finally {
      setInitiating(false);
    }
  };

  const handleUploadProof = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingProof(true);
    setProofError(null);
    try {
      for (const file of Array.from(files)) {
        const result = await directoryClaimPublicService.uploadProofAttachment(token, file);
        setUploadedProofs((prev) => [...prev, result]);
      }
    } catch (err: any) {
      setProofError(err?.message || 'Failed to upload file');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleAccept = async (code?: string) => {
    setAccepting(true);
    setError(null);
    try {
      const result = await directoryClaimPublicService.acceptClaim(token, code);
      if (result.success) {
        await refreshCustomer();

        setHasPlatformSession(detectPlatformSession());
        setClaimResult(result);
        setState('success');
        if (typeof window !== 'undefined' && (window as any).gtag) {
          (window as any).gtag('event', 'claim_completed', {
            event_category: 'claim',
          });
        }
      } else {
        setError(result.error || 'claim_failed');
        if (result.error === 'otp_max_attempts') {
          // Reset to valid state so user can re-initiate
          setOtpCode('');
          setState('valid');
        }
      }
    } catch (err: any) {
      setError(err?.message || 'claim_failed');
    } finally {
      setAccepting(false);
    }
  };

  const handleSetupPlatformPassword = async () => {
    setPasswordError(null);

    if (!platformPassword) {
      setPasswordError('Password is required');
      return;
    }
    if (platformPassword.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }
    if (platformPassword !== platformPasswordConfirm) {
      setPasswordError('Passwords do not match');
      return;
    }

    setSettingPassword(true);
    try {
      const result = await customerAuthService.setupPlatformPassword(platformPassword);
      if (result.success && result.userTokens) {
        setPasswordSet(true);
        // Keep the platform tokens on claimResult so the success screen knows
        // a platform account exists. The tokens themselves are not consumed
        // by the web app — platform auth is Auth0 cookie-based (claim
        // handoff spec), so they are no longer written to localStorage.
        setClaimResult((prev) => prev ? {
          ...prev,
          requiresPasswordSetup: false,
          userTokens: result.userTokens,
        } : prev);
      } else {
        setPasswordError(result.error || 'Failed to set password');
      }
    } catch (err: any) {
      setPasswordError(err?.message || 'Failed to set password');
    } finally {
      setSettingPassword(false);
    }
  };

  const handleOtpSubmit = async () => {
    if (otpCode.length !== 6) {
      setError('Please enter the 6-digit code.');
      return;
    }
    await handleAccept(otpCode);
  };

  const handleResendOtp = async () => {
    setInitiating(true);
    setError(null);
    setOtpCode('');
    try {
      const result = await directoryClaimPublicService.initiateClaim(token);
      if (result.error) {
        setError(result.error);
      } else if (result.verificationRequired) {
        setSentTo(result.sentTo || null);
        setError(null);
      }
    } catch (err: any) {
      setError(err?.message || 'resend_failed');
    } finally {
      setInitiating(false);
    }
  };

  const wrap = (children: ReactNode, lg = false, footer?: ReactNode) => (
    <div className="vs-claim">
      <div className={`vs-claim-wrap${lg ? ' vs-claim-wrap--lg' : ''}`}>
        <div className="vs-claim-card">{children}</div>
      </div>
      {footer}
    </div>
  );

  if (state === 'loading') {
    return wrap(
      <div className="vs-claim-skel" aria-label="Loading claim details">
        <div className="vs-claim-skel-photo" />
        <div className="vs-claim-skel-bar" style={{ width: '55%' }} />
        <div className="vs-claim-skel-bar" style={{ width: '80%' }} />
        <div className="vs-claim-skel-bar" style={{ width: '65%' }} />
        <div className="vs-claim-skel-bar" style={{ width: '40%' }} />
      </div>,
    );
  }

  if (state === 'invalid') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--err"><IconAlertCircle size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Claim Link Not Found</h1>
        <p className="vs-claim-sub">
          This claim link doesn&apos;t look right — it may have been removed. If you think
          that&apos;s a mistake, reach out and we&apos;ll get you a working link.
        </p>
        <Link href="/directory" className="vs-claim-btn vs-claim-btn--primary">
          <IconArrowLeft size={16} /> Back to Directory
        </Link>
      </div>,
    );
  }

  if (state === 'expired') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--warn"><IconClock size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Claim Link Expired</h1>
        <p className="vs-claim-sub">
          This claim link has expired — they&apos;re good for 90 days. Reach out and we&apos;ll
          send you a fresh one.
        </p>
        <Link href="/directory" className="vs-claim-btn vs-claim-btn--primary">
          <IconArrowLeft size={16} /> Back to Directory
        </Link>
      </div>,
    );
  }

  if (state === 'claimed') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--info"><IconCheck size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Already Claimed</h1>
        <p className="vs-claim-sub">
          Someone&apos;s already claimed this listing. If this is your business and that
          wasn&apos;t you, reach out — we&apos;ll get it sorted.
        </p>
        <div className="vs-claim-btnrow">
          {customer && (
            <Link href="/account" className="vs-claim-btn">
              <IconUser size={16} /> Go to My Account
            </Link>
          )}
          <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle">
            <IconArrowLeft size={16} /> Back to Directory
          </Link>
        </div>
      </div>,
    );
  }

  if (state === 'rejected') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--err"><IconAlertCircle size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Claim Not Approved</h1>
        <p className="vs-claim-sub">
          We reviewed the claim request for <strong>{summary?.businessName}</strong> and
          weren&apos;t able to verify ownership, so the listing stays unclaimed for now.
          If you think that&apos;s a mistake — or you have more proof of ownership,
          like a business license or utility bill — reach out and we&apos;ll take
          another look.
        </p>
        <div className="vs-claim-btnrow">
          <Link href="/support" className="vs-claim-btn vs-claim-btn--primary">
            <IconShieldCheck size={16} /> Contact Support
          </Link>
          {customer && (
            <Link href="/account" className="vs-claim-btn">
              <IconUser size={16} /> Go to My Account
            </Link>
          )}
          <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle">
            <IconArrowLeft size={16} /> Back to Directory
          </Link>
        </div>
      </div>,
    );
  }

  if (state === 'misaligned') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--warn"><IconAlertCircle size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Listing Under Review</h1>
        <p className="vs-claim-sub">
          We&apos;re updating some details on this listing before it can be claimed. If this is
          your business, reach out and we&apos;ll get you set up.
        </p>
        <Link href="/directory" className="vs-claim-btn">
          <IconArrowLeft size={16} /> Back to Directory
        </Link>
      </div>,
    );
  }

  if (state === 'otp_sent') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--info"><IconShieldCheck size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Verify Your Identity</h1>
        <p className="vs-claim-sub">
          We sent a 6-digit verification code
          {sentTo ? ` to ${sentTo}` : ''}. Enter it below to complete your claim
          for <strong>{summary?.businessName}</strong>.
        </p>

        <PinInput
          length={6}
          value={otpCode}
          onChange={setOtpCode}
          size="lg"
          gap="xs"
          type="number"
          autoFocus
        />

        {error && (
          <div className="vs-claim-note vs-claim-note--err" role="alert" style={{ width: '100%' }}>
            <IconAlertCircle size={16} />
            <span>
              {error === 'invalid_otp'
                ? 'Incorrect code. Please try again.'
                : error === 'otp_expired'
                  ? 'This code has expired. Please request a new one.'
                  : error === 'otp_max_attempts'
                    ? 'Too many attempts. Please request a new code.'
                    : error}
            </span>
          </div>
        )}

        <button
          type="button"
          className="vs-claim-btn vs-claim-btn--primary"
          disabled={accepting || otpCode.length !== 6}
          onClick={handleOtpSubmit}
        >
          <IconCheck size={18} /> {accepting ? 'Verifying…' : 'Verify & Claim'}
        </button>

        <button
          type="button"
          className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs"
          onClick={handleResendOtp}
          disabled={initiating}
        >
          Resend code
        </button>

        <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs">
          <IconArrowLeft size={14} /> Back to Directory
        </Link>
      </div>,
    );
  }

  if (state === 'email_sent') {
    return wrap(
      <div className="vs-claim-state">
        <div className="vs-claim-icon vs-claim-icon--info"><IconMail size={28} /></div>
        <h1 className="vs-claim-h vs-claim-h--lg">Check your email</h1>
        <p className="vs-claim-sub">
          We sent a confirmation link{sentTo ? ` to ${sentTo}` : ' to your email'}.
          Click it to submit your claim for <strong>{summary?.businessName}</strong> —
          our team then reviews it, usually within 1–2 business days.
        </p>
        <p className="vs-claim-sub vs-claim-sub--xs">
          The link expires in 24 hours. Didn&apos;t get it? Check spam, or resend below.
        </p>

        {error && (
          <div className="vs-claim-note vs-claim-note--err" role="alert" style={{ width: '100%' }}>
            <IconAlertCircle size={16} />
            <span>
              {error === 'rate_limited'
                ? 'Too many attempts — please wait a moment and try again.'
                : error === 'email_send_failed'
                  ? 'We could not send the confirmation email — please try again.'
                  : error}
            </span>
          </div>
        )}

        <button
          type="button"
          className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs"
          onClick={handleInitiate}
          disabled={initiating}
        >
          Resend confirmation email
        </button>

        <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs">
          <IconArrowLeft size={14} /> Back to Directory
        </Link>
      </div>,
    );
  }

  if (state === 'pending_approval') {
    return wrap(
      <>
        <div className="vs-claim-state">
          <div className="vs-claim-icon vs-claim-icon--warn"><IconClock size={28} /></div>
          <h1 className="vs-claim-h vs-claim-h--lg">Claim Submitted for Review</h1>
          <p className="vs-claim-sub">
            Your claim request for <strong>{summary?.businessName}</strong> has been
            submitted. Our team will review it and contact you within 1-2 business days
            to verify ownership.
          </p>
        </div>

        <hr className="vs-claim-rule" />

        {/* Proof of ownership upload */}
        <section>
          <h2 className="vs-claim-h vs-claim-h--sm">Speed up approval — upload proof of ownership</h2>
          <p className="vs-claim-sub vs-claim-sub--xs">
            Provide any of the following to help our team verify you are the business owner.
            Accepted formats: PDF, PNG, JPEG.
          </p>
          <ul className="vs-claim-speclist vs-claim-speclist--dim" style={{ marginTop: '0.5rem' }}>
            <li>Business license or permit</li>
            <li>Utility bill matching the business address</li>
            <li>Photo of the business storefront / interior</li>
            <li>Government-issued ID matching the claimant name</li>
          </ul>

          {uploadedProofs.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', marginTop: '0.5rem' }}>
              {uploadedProofs.map((att) => (
                <div key={att.attachmentId} className="vs-claim-row vs-claim-row--ok">
                  <IconCheck size={14} />
                  <span>
                    {att.fileName}{' '}
                    <span className="vs-claim-sub vs-claim-sub--xs" style={{ display: 'inline' }}>
                      ({att.fileType}, {(att.fileSize / 1024).toFixed(0)}KB)
                    </span>
                  </span>
                </div>
              ))}
            </div>
          )}

          {proofError && (
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ color: 'var(--vs-c-err)' }}>{proofError}</p>
          )}

          <div className="vs-claim-btnrow" style={{ justifyContent: 'flex-start', marginTop: '0.75rem' }}>
            <label>
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => handleUploadProof(e.target.files)}
                disabled={uploadingProof}
              />
              <span className="vs-claim-btn vs-claim-btn--primary vs-claim-btn--sm" aria-disabled={uploadingProof}>
                <IconShieldCheck size={16} /> {uploadingProof ? 'Uploading…' : 'Upload Proof Document'}
              </span>
            </label>
            {uploadedProofs.length > 0 && (
              <span className="vs-claim-sub vs-claim-sub--xs" style={{ color: 'var(--vs-success-700)' }}>
                {uploadedProofs.length} file{uploadedProofs.length !== 1 ? 's' : ''} uploaded
              </span>
            )}
          </div>
        </section>

        {summary && (
          <>
            <ClaimSlugPicker
              token={token}
              currentSlug={summary.slug}
              onSaved={loadSummary}
            />
            <hr className="vs-claim-rule" />
            <DirectoryClaimListingEditor
              token={token}
              summary={summary}
              onSaved={loadSummary}
            />
          </>
        )}

        <hr className="vs-claim-rule" />

        <div className="vs-claim-state">
          <p className="vs-claim-sub">
            You can track your claim and access your account dashboard while you wait.
            Once approved, your Google listing tools will appear there.
          </p>
          <div className="vs-claim-btnrow">
            <Link href="/account" className="vs-claim-btn vs-claim-btn--primary">
              Go to My Account <IconArrowRight size={16} />
            </Link>
            <Link href="/directory" className="vs-claim-btn">
              <IconArrowLeft size={16} /> Back to Directory
            </Link>
          </div>
        </div>
      </>,
    );
  }

  if (state === 'success') {
    const tenantId = claimResult?.tenantId;
    const needsPasswordSetup = claimResult?.requiresPasswordSetup && !passwordSet;
    const slug = summary?.slug;
    const shelfCategories = [summary?.category, ...(summary?.secondaryCategories || [])]
      .filter(Boolean) as string[];

    // Session-aware hrefs (claim handoff spec): /t/{tenantId}/* pages are
    // server-gated on a platform (Auth0) session. A freshly-claimed owner
    // usually has none (customer JWT only) — for action CTAs that requires a
    // platform account, so route through the signup wizard on the
    // directory_claim lane (preselects the primary mode; the lane exit lands
    // on the upgrade surface). The email they claimed with is the identity
    // join — prefilled on the form. The dashboard CTA keeps /auth/login: a
    // no-session owner may still hold an Auth0 or credentials login.
    const upgradePath = tenantId
      ? `/t/${tenantId}/settings/subscription/upgrade?src=claim_success`
      : null;
    const dashboardPath = tenantId ? `/t/${tenantId}/dashboard` : '/account';
    const withReturnTo = (path: string) => `/auth/login?returnTo=${encodeURIComponent(path)}`;
    const wizardHref = (tier?: string) => {
      const p = new URLSearchParams({ lane: 'directory_claim' });
      if (tier) p.set('tier', tier);
      if (customer?.email) p.set('email', customer.email);
      return `/auth/signup/wizard?${p.toString()}`;
    };
    const upgradeHref = upgradePath
      ? (hasPlatformSession ? upgradePath : wizardHref())
      : null;
    const dashboardHref = hasPlatformSession ? dashboardPath : withReturnTo(dashboardPath);
    // Same session-aware routing for the POS connect links — a freshly
    // claimed owner usually has no platform session yet.
    const solutionHref = (key: string) => {
      if (!tenantId) return null;
      const p = `/t/${tenantId}${SOLUTION_SETTINGS_PATH[key] ?? '/settings/integrations'}`;
      return hasPlatformSession ? p : wizardHref();
    };

    return wrap(
      <>
        <div className="vs-claim-state">
          <div className="vs-claim-icon vs-claim-icon--ok"><IconCheck size={28} /></div>
          <h1 className="vs-claim-h vs-claim-h--lg">You own the listing for {summary?.businessName}</h1>
          <p className="vs-claim-sub">
            Your free directory listing is live and shoppers can already find you. Choose a
            Presence Mode when you&apos;re ready for the full directory entry.
          </p>
        </div>

        {/* §7.2 — post-accept group progress: "1 of 2 — claim Livonia next" */}
        {claimResult?.chain && (
          <div className="vs-claim-note vs-claim-note--ok">
            <IconCheck size={16} />
            <span>
              {claimResult.chain.isHero
                ? `${claimResult.chain.groupName} is now a location group — this store is the main location.`
                : `Added to ${claimResult.chain.groupName} — managed together with the other location${claimResult.chain.memberCount > 2 ? 's' : ''}.`}{' '}
              Location {claimResult.chain.claimedCount} of {claimResult.chain.memberCount} claimed.
              {claimResult.chain.claimedCount < claimResult.chain.memberCount &&
                claimResult.chain.siblingNames.length > 0 && (
                  <> Claim {claimResult.chain.siblingNames.join(', ')} next with its own link.</>
                )}
            </span>
          </div>
        )}

        {/* Password setup for OAuth-only customers who were promoted */}
        {needsPasswordSetup && (
          <>
            <div className="vs-claim-note vs-claim-note--warn">
              <IconShieldCheck size={16} />
              <span>
                Your business owner account was created from your customer
                profile. Set a password now to secure your dashboard access.
                You can also use Google sign-in on the login page.
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem', width: '100%' }}>
              <PasswordInput
                label="Create Dashboard Password"
                placeholder="Minimum 8 characters"
                value={platformPassword}
                onChange={(e) => setPlatformPassword(e.target.value)}
                disabled={settingPassword}
              />
              <PasswordInput
                label="Confirm Password"
                placeholder="Re-enter your password"
                value={platformPasswordConfirm}
                onChange={(e) => setPlatformPasswordConfirm(e.target.value)}
                disabled={settingPassword}
                error={passwordError || undefined}
              />
              <button
                type="button"
                className="vs-claim-btn vs-claim-btn--primary vs-claim-btn--block"
                onClick={handleSetupPlatformPassword}
                disabled={settingPassword}
              >
                <IconShieldCheck size={16} /> {settingPassword ? 'Setting password…' : 'Set Password & Continue'}
              </button>
            </div>
          </>
        )}

        {/* Show after password is set (or if it was never needed) */}
        {!needsPasswordSetup && (
          <>
            {passwordSet && (
              <div className="vs-claim-note vs-claim-note--ok">
                <IconCheck size={16} />
                <span>
                  Your dashboard password is set. You can now sign in anytime
                  at <Link href="/portal" className="underline font-medium">your portal address</Link> with
                  your email and this password.
                </span>
              </div>
            )}

            {/* Package rung teaser (claim handoff spec §2/§4) */}
            <ClaimUpgradeTeaser
              options={claimResult?.upgradeOptions}
              solutions={claimResult?.solutions}
              surfacePolicy={claimResult?.surfacePolicy}
              solutionHref={solutionHref}
              connectHref={
                tenantId
                  ? hasPlatformSession
                    ? `/t/${tenantId}/items/create`
                    : wizardHref()
                  : null
              }
              shelves={shelfCategories}
            />

            {/* Directory Presence product allowance + entry step (E5, spec B-4) */}
            <div className="vs-claim-note vs-claim-note--info">
              <IconShoppingCart size={16} />
              <div>
                <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500 }}>
                  Your Directory Presence listing includes 5 free product slots
                </p>
                <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.25rem' }}>
                  Add up to 5 signature products to your storefront — free with your claimed
                  listing. Each one goes on the map: the public product list and store pin where
                  shoppers searching for what you carry land on your store page. Products on the
                  free listing are display-only (no checkout).
                  Confirmed product lines help shoppers find you before you manage inventory;
                  real products you add can later power richer Google product visibility,
                  including local inventory on Google Maps and Search where eligible. Upgrade to
                  Discovery (75 products) or Storefront (200 products) when you need more room.{' '}
                  <Link href="/place/about" style={{ color: 'inherit', textDecoration: 'underline' }}>
                    Learn more
                  </Link>
                </p>
                {tenantId && (
                  <Link
                    href={hasPlatformSession ? `/t/${tenantId}/items/create` : wizardHref()}
                    className="vs-claim-btn vs-claim-btn--xs"
                    style={{ marginTop: '0.5rem', alignSelf: 'flex-start' }}
                  >
                    Add your first product
                  </Link>
                )}
              </div>
            </div>

            {/* Multi-shelf confirmation — the claimed listing appears on every
                matching category shelf (multi-category shelf placement spec §3.3) */}
            {(summary?.secondaryCategories?.length ?? 0) > 0 && (
              <div className="vs-claim-note vs-claim-note--shelf">
                <IconTag size={16} />
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500 }}>
                    Your confirmed listing appears on {shelfCategories.length} category shelves
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginTop: '0.375rem' }}>
                    {shelfCategories.map((cat) => (
                      <Link key={cat} href={getCategoryUrl({ name: cat })} className="vs-claim-chip vs-claim-chip--shelf" style={{ textDecoration: 'none' }}>
                        {cat}
                      </Link>
                    ))}
                  </div>
                  <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.375rem' }}>
                    Each shelf is a separate browse page customers use to find businesses like yours.
                  </p>
                </div>
              </div>
            )}

            <div className="vs-claim-btnrow">
              {upgradeHref && (
                <Link href={upgradeHref} className="vs-claim-btn vs-claim-btn--primary">
                  <IconSparkles size={16} /> See upgrade options
                </Link>
              )}
              <Link href={dashboardHref} className="vs-claim-btn">
                <IconCheck size={16} /> Go to Dashboard
              </Link>
              {slug && (
                <Link href={`/directory/${slug}`} className="vs-claim-btn">
                  <IconMapPin size={16} /> View Listing
                </Link>
              )}
              <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle">
                <IconArrowLeft size={16} /> Back to Directory
              </Link>
            </div>

            <p className="vs-claim-sub vs-claim-sub--xs" style={{ textAlign: 'center' }}>
              {hasPlatformSession
                ? <>You&apos;ll sign in with your account email.</>
                : <>Creating your dashboard account — use the email you claimed with{customer?.email ? <> (<strong>{customer.email}</strong>)</> : ''}.</>}
              {' '}Your dashboard is at{' '}
              <strong>{tenantId ? `/t/${tenantId}/dashboard` : 'your account'}</strong>.
            </p>
          </>
        )}
      </>,
      true,
    );
  }

  // state === 'valid' — full catalog composition (spec §2.1)
  const hoursRows = formatHoursCompact(summary?.businessHours);
  const mapAddress = [summary?.address, summary?.city, summary?.state].filter(Boolean).join(', ');

  return wrap(
    <>
      {/* Header band — identity as spec chips */}
      <header>
        <span className="vs-claim-badge">Unclaimed Directory Listing</span>
        <h1 className="vs-claim-h vs-claim-h--lg" style={{ marginTop: '0.5rem' }}>{summary?.businessName}</h1>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginTop: '0.375rem' }}>
          <span className="vs-claim-chip">{summary?.category}</span>
          <span className="vs-claim-chip">{summary?.city}, {summary?.state}</span>
        </div>
        {(summary?.secondaryCategories?.length ?? 0) > 0 && (
          <>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.375rem', marginTop: '0.375rem' }}>
              {(summary?.secondaryCategories || []).map((cat) => (
                <span key={cat} className="vs-claim-chip">{cat}</span>
              ))}
            </div>
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ marginTop: '0.375rem' }}>
              We've prepared {(summary?.secondaryCategories?.length ?? 0)} additional category{' '}
              {(summary?.secondaryCategories?.length ?? 0) === 1 ? 'shelf' : 'shelves'} for your
              listing: {(summary?.secondaryCategories || []).join(', ')}. They go live the moment
              you claim — shoppers browsing those categories will find you there too — and you can
              confirm or correct them on the claimed directory surface.
            </p>
          </>
        )}
        {/* §3.2 — informational surface-policy notice for regulated
            categories (never blocking). */}
        {summary?.surfacePolicy && summary.surfacePolicy.policies.length > 0 && (
          <div style={{ marginTop: '0.75rem' }}>
            <SurfacePolicyNotice categoryReadout={summary.surfacePolicy} />
          </div>
        )}
        {/* §7.2 — the umbrella before the signature: a grouped seed tells the
            claimer they're claiming one of N locations under one group. */}
        {summary?.chain && (
          <div className="vs-claim-note" style={{ marginTop: '0.75rem' }}>
            <span>
              <strong>{summary.chain.groupName}</strong> — this is one of{' '}
              {summary.chain.memberCount} locations
              {summary.chain.siblingNames.length > 0 && (
                <> ({summary.chain.siblingNames.join(', ')})</>
              )}
              . Claim each location with its own link and they&apos;ll be managed together.
              {summary.chain.claimedCount > 0 && (
                <> {summary.chain.claimedCount} already claimed.</>
              )}
            </span>
          </div>
        )}
      </header>

      <hr className="vs-claim-rule" />

      {/* Listing preview — the real record as evidence (spec §5.3).
          Two-column catalog plate inside the wide wrap; the working form
          sections below stay on the 45rem measure (.vs-claim-narrow). */}
      <section aria-label="Listing preview">
        <div className="vs-claim-preview-grid">
          <div>
            <div className="vs-claim-photo">
              {summary?.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={summary.logoUrl} alt={`${summary?.businessName ?? 'Listing'} logo`} />
              ) : (
                <span className="vs-claim-label">no photo yet</span>
              )}
            </div>
            {(summary?.latitude && summary?.longitude) || mapAddress ? (
              <div className="vs-claim-map" style={{ marginTop: '0.875rem' }}>
                <GoogleMapEmbed address={mapAddress} height="h-48" showDirections={false} />
              </div>
            ) : null}
          </div>
          <div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div className="vs-claim-row">
                <IconMapPin size={14} />
                <span>{summary?.address}</span>
              </div>
              {summary?.phone && (
                <div className="vs-claim-row">
                  <IconPhone size={14} />
                  <span>{summary.phone}</span>
                </div>
              )}
              {summary?.snapEbtReported && (
                <div className="vs-claim-row vs-claim-row--ok">
                  <IconShoppingCart size={14} />
                  <span style={{ color: 'var(--vs-success-700)' }}>SNAP/EBT reported</span>
                </div>
              )}
            </div>
            {hoursRows.length > 0 && (
              <div className="vs-claim-spec" style={{ marginTop: '0.875rem' }}>
                {hoursRows.map((h) => (
                  <div key={h.days} className="vs-claim-spec-row">
                    <span>{h.days}</span>
                    <span className="vs-claim-mono">{h.open}–{h.close}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="vs-claim-narrow">

      <div className="vs-claim-note vs-claim-note--info">
        <IconAlertCircle size={16} />
        <span>
          You&apos;re already listed on the {summary?.city} {summary?.category} directory from public
          information (address, phone, and SNAP where reported). Claim the listing to fix hours or
          phone, add a photo, manage the categories it appears under, and confirm the products or
          staples shoppers search for. Pick your own web address — any pattern or name you like.
          Your 5 free product slots put items on the map — shoppers
          browsing products nearby land on your store page. That carried-product confirmation is not
          live inventory — it helps nearby shoppers find you now, and it becomes the bridge toward
          richer Google product visibility, including local inventory on Google Maps and Search,
          when you add real products later.
        </span>
      </div>

      {/* Public web address — the prospect picks their slug up front
          (address-aware patterns, auto-saved on select). Same write the
          corrections editor uses; kept out of the collapsed corrections
          block because the URL is an ownership choice, not a correction. */}
      {summary && (
        <>
          <ClaimSlugPicker
            token={token}
            currentSlug={summary.slug}
            onSaved={loadSummary}
          />
          <hr className="vs-claim-rule" />
        </>
      )}

      {/* Owner verification — required consent step (migration 274).
          The owner's confirmed categories + attributes are minted on the
          business at claim submit and flow through to the listing. */}
      {summary && (
        <div id="claim-verification">
          <ClaimVerificationPanel
            summary={summary}
            onChange={setVerification}
          />
        </div>
      )}

      {/* Optional pre-claim corrections — the same optional-submission
          pattern as the post-submit review screen (PUT /claim/:token/listing
          is token-gated, so edits apply before or after submit).
          includeCategories=false: the verification panel above owns the
          category consent contract, and its payload is minted at claim
          submit — a second category editor here would be overwritten. */}
      {summary && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
          <button
            type="button"
            className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--sm"
            style={{ alignSelf: 'flex-start' }}
            onClick={() => setShowListingEditor((v) => !v)}
          >
            <IconPencil size={14} />
            {showListingEditor
              ? 'Hide listing corrections'
              : 'Correct listing details'}
          </button>
          {showListingEditor && (
            <DirectoryClaimListingEditor
              token={token}
              summary={summary}
              onSaved={loadSummary}
              includeCategories={false}
            />
          )}
        </div>
      )}

      <div className="vs-claim-note">
        <IconShieldCheck size={16} />
        <div>
          <p style={{ margin: 0, fontSize: '0.875rem', fontWeight: 500, marginBottom: '0.25rem' }}>
            What happens after you claim
          </p>
          <ul className="vs-claim-speclist vs-claim-speclist--dim">
            <li>
              We may email you a 6-digit code or a confirmation link to prove it&apos;s
              you, or our team may review the claim — reviews usually take 1–2 business days.
            </li>
            <li>
              If your claim goes to review, the confirmation screen lets you upload proof
              of ownership — a business license, utility bill, or storefront photo — and
              keep correcting your listing details while you wait.
            </li>
            <li>
              Once approved, the listing is yours — manage hours, photos, categories, and
              carried-product information from your dashboard.
            </li>
            <li>
              Your web address is yours to pick — a suggested pattern
              like /directory/your-store or any name you type.
            </li>
            <li>
              Your listing is free forever — 5 free product slots put your top
              sellers on the map, where shoppers browsing products nearby land
              on your store page. That&apos;s our{' '}
              <Link href="/place/about" style={{ color: 'inherit', textDecoration: 'underline' }}>
                promise
              </Link>
              .
            </li>
          </ul>
        </div>
      </div>

      <hr className="vs-claim-rule" />

      {/* Claim action */}
      {customer ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          <p className="vs-claim-sub">
            Signed in as <strong>{customer.email}</strong>
          </p>

          {/* Claimant verification info — used by operator to verify ownership */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
            <h2 className="vs-claim-h vs-claim-h--sm">Your contact information</h2>
            <p className="vs-claim-sub vs-claim-sub--xs">
              We use this to verify you are the business owner before approving your claim.
            </p>
            <div className="vs-claim-fieldrow">
              <div className="vs-claim-field">
                <label htmlFor="claimant-first-name">First name</label>
                <input
                  id="claimant-first-name"
                  className="vs-claim-input"
                  placeholder="First name"
                  value={claimantFirstName}
                  onChange={(e) => setClaimantFirstName(e.target.value)}
                />
              </div>
              <div className="vs-claim-field">
                <label htmlFor="claimant-last-name">Last name</label>
                <input
                  id="claimant-last-name"
                  className="vs-claim-input"
                  placeholder="Last name"
                  value={claimantLastName}
                  onChange={(e) => setClaimantLastName(e.target.value)}
                />
              </div>
            </div>
            <div className="vs-claim-field">
              <label htmlFor="claimant-phone">Phone number</label>
              <input
                id="claimant-phone"
                className="vs-claim-input"
                placeholder="(555) 123-4567"
                value={claimantPhone}
                onChange={(e) => setClaimantPhone(e.target.value)}
              />
            </div>
            <div className="vs-claim-field">
              <label htmlFor="claimant-address">Business address (optional)</label>
              <input
                id="claimant-address"
                className="vs-claim-input"
                placeholder="123 Main St, Indianapolis, IN 46224"
                value={claimantBusinessAddress}
                onChange={(e) => setClaimantBusinessAddress(e.target.value)}
              />
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            <label className="vs-claim-check">
              <input
                type="checkbox"
                checked={legalAccepted}
                onChange={(e) => setLegalAccepted(e.currentTarget.checked)}
              />
              <span>
                I am authorized to claim and manage this listing for{' '}
                <strong>{summary?.businessName}</strong>. I agree to the{' '}
                <Link
                  href={summary?.legalDocuments?.terms.path ?? '/terms'}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-blue-600 underline"
                >
                  Terms of Service
                </Link>{' '}
                and acknowledge the{' '}
                <Link
                  href={summary?.legalDocuments?.privacy.path ?? '/privacy'}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-blue-600 underline"
                >
                  Privacy Policy
                </Link>
                . I understand my identity and business ownership may be verified before approval.
              </span>
            </label>
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ paddingLeft: '1.625rem' }}>
              Manual reviews are typically completed within 1–2 business days, but timing can vary and approval is not guaranteed.
            </p>
          </div>

          {error && (
            <div className="vs-claim-note vs-claim-note--err" role="alert">
              <IconAlertCircle size={16} />
              <span>
                {error === 'authentication_required'
                  ? 'Please sign in to claim this listing.'
                  : error === 'already_claimed'
                    ? 'This listing has already been claimed.'
                    : error === 'verification_required' || error === 'verification_not_confirmed'
                      ? 'Please review and confirm your business info above before claiming.'
                      : error === 'legal_acceptance_required'
                        ? 'Please review and accept the Terms of Service and Privacy Policy before claiming.'
                        : error === 'legal_acceptance_version_mismatch'
                          ? 'The Terms or Privacy Policy changed — refresh this page and review them again.'
                          : error === 'claimant_email_required'
                            ? 'We need an email address on your account to send your confirmation link.'
                            : error === 'rate_limited'
                              ? 'Too many attempts — please wait a moment and try again.'
                          : error === 'email_send_failed'
                            ? 'We could not send the confirmation email — please try again.'
                            : 'Something went wrong. Please try again.'}
              </span>
            </div>
          )}
          {!verification && (
            <div className="vs-claim-note vs-claim-note--warn" role="alert">
              <IconAlertCircle size={16} />
              <span style={{ flex: 1 }}>
                One step left — check the confirmation box in{' '}
                <strong>Verify your business info</strong> above, then accept the legal terms below.
              </span>
              <button
                type="button"
                className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs"
                style={{ flexShrink: 0 }}
                onClick={() =>
                  document
                    .getElementById('claim-verification')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              >
                Take me there
              </button>
            </div>
          )}
          {verification && !legalAccepted && (
            <div className="vs-claim-note vs-claim-note--warn" role="alert">
              <IconAlertCircle size={16} />
              <span>
                One step left — accept the Terms of Service and Privacy Policy to claim this listing.
              </span>
            </div>
          )}
          <button
            type="button"
            className="vs-claim-btn vs-claim-btn--primary"
            disabled={!verification || !legalAccepted || initiating || accepting}
            onClick={handleInitiate}
          >
            <IconCheck size={18} /> {initiating || accepting ? 'Submitting…' : 'Claim This Listing'}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
          <p className="vs-claim-sub">
            Create a free account or sign in to claim this listing.
          </p>
          <p className="vs-claim-sub vs-claim-sub--xs">
            You&apos;ll review and accept the{' '}
            <Link
              href={summary?.legalDocuments?.terms.path ?? '/terms'}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline"
            >
              Terms of Service
            </Link>{' '}
            and acknowledge the{' '}
            <Link
              href={summary?.legalDocuments?.privacy.path ?? '/privacy'}
              target="_blank"
              rel="noreferrer"
              className="text-blue-600 underline"
            >
              Privacy Policy
            </Link>{' '}
            before claiming.
          </p>
          <div className="vs-claim-btnrow" style={{ justifyContent: 'flex-start' }}>
            <Link
              href={`/customerlogin?redirect=${encodeURIComponent(`/place/claim/${token}`)}&mode=register`}
              className="vs-claim-btn vs-claim-btn--primary"
            >
              Create Account
            </Link>
            <Link
              href={`/customerlogin?redirect=${encodeURIComponent(`/place/claim/${token}`)}&mode=login`}
              className="vs-claim-btn"
            >
              Sign In
            </Link>
          </div>
        </div>
      )}

      <div className="vs-claim-btnrow">
        {summary?.slug && (
          <Link href={`/place/${summary.slug}`} className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs">
            <IconMapPin size={14} /> View this listing
          </Link>
        )}
        {customer && (
          <Link href="/account" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs">
            <IconUser size={14} /> My Account
          </Link>
        )}
        <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs">
          <IconArrowLeft size={14} /> Back to Directory
        </Link>
      </div>

      <hr className="vs-claim-rule" />

      <p className="vs-claim-sub vs-claim-sub--xs" style={{ textAlign: 'center' }}>
        Assembled from public business information. This listing has not been claimed yet.
      </p>
      </div>
    </>,
    true,
    // Merchant proof band under the claim card — social proof at the claim
    // decision without crowding the narrow working form (silent when empty).
    <MerchantProofSection />,
  );
}

// ─── Claim upgrade teaser (claim handoff spec §2/§4) ──────────────────────
//
// Renders the published package cards on the claim success screen.
// Live values come from the upgradeOptions embedded in the claim accept
// response (or the authenticated refresh when a platform session exists);
// FALLBACK_PACKAGE_RUNGS renders "from $X/mo" when those are absent.
// CONNECT_LADDER_COPY_SPEC §5 — the claim moment is always State A: a
// freshly claimed seed has no inventory, so no connection signal is needed.
// The rungs stay inside the "See what else is possible" disclosure —
// connect-first is deliberate (decided §12.10 #11, claim redesign spec).

function ClaimUpgradeTeaser({ options, solutions, solutionHref, connectHref, shelves, surfacePolicy }: { options?: UpgradeTierOption[]; solutions?: UpgradeSolution[]; solutionHref?: (key: string) => string | null; connectHref?: string | null; shelves?: string[]; surfacePolicy?: import('@/lib/policy-copy').SurfacePolicyReadout | null }) {
  const isFallback = !options || options.length === 0;
  const sorted = sortPackageRungs(isFallback ? FALLBACK_PACKAGE_RUNGS : options);
  const [showModes, setShowModes] = useState(false);
  void solutions;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
      <h2 className="vs-claim-h vs-claim-h--md" style={{ textAlign: 'center' }}>
        {CONNECT_GATE_COPY.stateA.heading}
      </h2>
      <p className="vs-claim-sub" style={{ textAlign: 'center' }}>
        {CONNECT_GATE_COPY.stateA.body}
      </p>
      {connectHref && (
        <div className="vs-claim-btnrow" style={{ marginTop: '0.375rem' }}>
          <Link href={connectHref} className="vs-claim-btn vs-claim-btn--primary">
            <IconShoppingCart size={16} /> {CONNECT_GATE_COPY.stateA.cta}
          </Link>
        </div>
      )}
      <div className="vs-claim-btnrow">
        <button type="button" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--xs" onClick={() => setShowModes((v) => !v)}>
          {showModes ? 'Hide options' : CONNECT_GATE_COPY.stateA.secondary}
        </button>
      </div>

      {showModes && (
        <>
          <p style={{ textAlign: 'center', fontSize: '0.875rem', fontWeight: 500, marginTop: '0.5rem' }}>
            {CONNECT_CONNECTIVE_LINE}
          </p>
          <p className="vs-claim-sub vs-claim-sub--xs" style={{ textAlign: 'center' }}>
            {ASSEMBLED_START_LINE}
          </p>
          <div className="vs-rung-grid">
            {sorted.map((mode) => (
              <article key={mode.tierKey} className="vs-rung" data-primary={mode.isPrimary || undefined}>
                <span className="vs-rung-label">{mode.surfaceKey}</span>
                <h3 className="vs-rung-name">{mode.displayName || mode.name}</h3>
                <p className="vs-rung-tag">{mode.tagline}</p>
                <p className="vs-rung-copy">{PACKAGE_UNLOCK_COPY[mode.tierKey] ?? ''}</p>
                {/* §3.2 — annotate the Google-surface rung for regulated
                    catalogs; the surface can't carry their products. */}
                {surfacePolicy?.tenantRegulated && mode.surfaceKey === 'google' && (
                  <p className="vs-rung-copy" style={{ color: 'var(--vs-warning-700, #a16207)' }}>
                    Not available for your catalog category — Google restricts these product listings.
                  </p>
                )}
                {shelves && shelves.length > 0 && (
                  <p className="vs-rung-shelves">
                    Your shelves: {shelves.join(', ')}
                  </p>
                )}
                <div className="vs-rung-foot">
                  <span className="vs-rung-price">
                    {isFallback ? `from $${mode.priceMonthly}/mo` : `$${mode.priceMonthly}/mo`}
                  </span>
                  {mode.isPrimary && <span className="vs-rung-rec">Recommended</span>}
                </div>
              </article>
            ))}
          </div>
          <div className="vs-claim-card vs-claim-card--inset" style={{ background: 'var(--vs-paper)' }}>
            <p style={{ margin: 0, fontSize: '0.875rem', textAlign: 'center', fontWeight: 600 }}>
              Add-ons that run on what you already have
            </p>
            <AddonsStrip items={PACKAGE_ADDONS} hrefFor={solutionHref} className="mt-2" />
            <p className="vs-claim-sub vs-claim-sub--xs" style={{ textAlign: 'center', marginTop: '0.375rem' }}>
              {PACKAGE_ADDONS[0]?.tagline} — every option can add these as add-ons.
            </p>
          </div>
          <p className="vs-claim-sub vs-claim-sub--xs" style={{ textAlign: 'center' }}>
            Every option can add the others&apos; capabilities — register sync, coupons, funnels
            and social selling — as add-ons whenever you&apos;re ready. No plan switch, no rebuild.
          </p>
        </>
      )}
    </div>
  );
}
