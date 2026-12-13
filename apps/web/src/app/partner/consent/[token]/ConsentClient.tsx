'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2, ShieldCheck, ShieldX } from 'lucide-react';
import PartnerChrome from '@/components/partner-marketing/PartnerChrome';
import { clientLogger } from '@/lib/client-logger';

const SCOPE_LABELS: Record<string, string> = {
  claim: 'Claim and manage your business listing',
  pos: 'Connect your point-of-sale system',
  billing: 'Manage your billing and subscription',
  gbp: 'Manage your Google Business Profile',
};

interface ConsentSummary {
  agencyName: string;
  businessName: string | null;
  scope: string[];
  merchantEmailMasked: string;
  expiresAt: string;
  legalDocuments: {
    terms: { label: string; path: string; version: string };
    privacy: { label: string; path: string; version: string };
  };
}

type Stage = 'loading' | 'summary' | 'otp' | 'done' | 'declined' | 'unavailable';

export default function ConsentClient() {
  const params = useParams();
  const token = params.token as string;

  const [stage, setStage] = useState<Stage>('loading');
  const [summary, setSummary] = useState<ConsentSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/partner/consent/${encodeURIComponent(token)}`, { credentials: 'include' });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !body?.agencyName) {
          setError(body?.error || `Request failed (${res.status})`);
          setStage('unavailable');
        } else {
          setSummary(body);
          setStage('summary');
        }
      } catch (err) {
        clientLogger.error('[PartnerConsent] load failed', { detail: err });
        if (!cancelled) { setError('Failed to load the authorization request'); setStage('unavailable'); }
      }
    })();
    return () => { cancelled = true; };
  }, [token]);

  const legalPayload = useCallback(() => ({
    accepted: true,
    termsVersion: summary?.legalDocuments.terms.version,
    privacyVersion: summary?.legalDocuments.privacy.version,
  }), [summary]);

  const sendOtp = useCallback(async () => {
    setSendingOtp(true);
    setError(null);
    try {
      const res = await fetch(`/api/partner/consent/${encodeURIComponent(token)}/send-otp`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) setError(body?.error || 'Failed to send the verification code');
      else setOtpSentTo(body.sentTo || 'your email');
    } catch (err) {
      clientLogger.error('[PartnerConsent] send-otp failed', { detail: err });
      setError('Failed to send the verification code');
    } finally {
      setSendingOtp(false);
    }
  }, [token]);

  const accept = useCallback(async (withOtp: boolean) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/partner/consent/${encodeURIComponent(token)}/accept`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          legalAcceptance: legalPayload(),
          ...(withOtp && otpCode.trim() ? { otpCode: otpCode.trim() } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setStage('done');
        return;
      }
      if (body?.error === 'otp_required' || body?.error === 'otp_not_sent') {
        setStage('otp');
        await sendOtp();
        return;
      }
      if (body?.error === 'invitation_expired' || body?.error === 'otp_expired' || res.status === 410) {
        setError(body?.error || 'This authorization request has expired');
        setStage('unavailable');
        return;
      }
      if (body?.error === 'invalid_otp') {
        setError('That code did not match. Check the email and try again.');
        return;
      }
      setError(body?.error || 'Failed to record the authorization');
    } catch (err) {
      clientLogger.error('[PartnerConsent] accept failed', { detail: err });
      setError('Failed to record the authorization');
    } finally {
      setSubmitting(false);
    }
  }, [token, otpCode, legalPayload, sendOtp]);

  const decline = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/partner/consent/${encodeURIComponent(token)}/decline`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (res.ok) setStage('declined');
      else {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || 'Failed to decline the request');
      }
    } catch (err) {
      clientLogger.error('[PartnerConsent] decline failed', { detail: err });
      setError('Failed to decline the request');
    } finally {
      setSubmitting(false);
    }
  }, [token]);

  return (
    <PartnerChrome>
      <section className="max-w-2xl mx-auto px-6 py-16">
        {stage === 'loading' && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin motion-reduce:animate-none text-gray-400" aria-label="Loading authorization request" />
          </div>
        )}

        {stage === 'unavailable' && (
          <div className="border border-gray-200 rounded-lg p-8 text-center">
            <ShieldX className="h-8 w-8 mx-auto text-gray-400" aria-hidden />
            <h1 className="text-xl font-semibold mt-4">Authorization unavailable</h1>
            <p className="text-sm text-gray-500 mt-2">
              {error === 'invitation_expired'
                ? 'This authorization request has expired. Ask your agency partner to send a new one.'
                : 'This link is invalid or has already been used.'}
            </p>
          </div>
        )}

        {stage === 'done' && (
          <div className="border border-gray-200 rounded-lg p-8 text-center">
            <ShieldCheck className="h-8 w-8 mx-auto text-emerald-600" aria-hidden />
            <h1 className="text-xl font-semibold mt-4">Authorization recorded</h1>
            <p className="text-sm text-gray-500 mt-2">
              {summary?.agencyName} is now authorized for the scopes you approved. You can review or revoke this
              at any time under Settings → Agency.
            </p>
          </div>
        )}

        {stage === 'declined' && (
          <div className="border border-gray-200 rounded-lg p-8 text-center">
            <ShieldX className="h-8 w-8 mx-auto text-gray-400" aria-hidden />
            <h1 className="text-xl font-semibold mt-4">Request declined</h1>
            <p className="text-sm text-gray-500 mt-2">
              No authorization was granted. {summary?.agencyName} will see that this request was declined.
            </p>
          </div>
        )}

        {(stage === 'summary' || stage === 'otp') && summary && (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <div className="p-6 border-b border-gray-200">
              <h1 className="text-xl font-semibold">
                {summary.agencyName}
              </h1>
              <p className="text-sm text-gray-500 mt-1">
                is requesting authorization to manage{' '}
                <strong className="text-gray-700">{summary.businessName || 'your business'}</strong> on VisibleShelf.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <p className="text-sm font-medium text-gray-700">Requested permissions</p>
                <ul className="mt-2 space-y-1.5">
                  {summary.scope.map((s) => (
                    <li key={s} className="text-sm text-gray-600 flex items-start gap-2">
                      <ShieldCheck className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" aria-hidden />
                      {SCOPE_LABELS[s] || s}
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-xs text-gray-400">
                Sent to {summary.merchantEmailMasked} · expires {new Date(summary.expiresAt).toLocaleDateString()}
              </p>

              <label className="flex items-start gap-2.5 text-sm text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={legalAccepted}
                  onChange={(e) => setLegalAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-gray-300"
                />
                <span>
                  I agree to the{' '}
                  <a href={summary.legalDocuments.terms.path} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                    {summary.legalDocuments.terms.label}
                  </a>{' '}
                  and{' '}
                  <a href={summary.legalDocuments.privacy.path} target="_blank" rel="noreferrer" className="text-blue-600 underline">
                    {summary.legalDocuments.privacy.label}
                  </a>
                  , and I authorize the scopes above.
                </span>
              </label>

              {stage === 'otp' && (
                <div className="border-t border-gray-100 pt-4 space-y-3">
                  <p className="text-sm text-gray-600">
                    We sent a verification code to <strong>{otpSentTo}</strong>. Enter it to confirm.
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-digit code"
                      aria-label="Verification code"
                      maxLength={6}
                      className="h-10 w-36 px-3 rounded border border-gray-300 text-center tracking-widest font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      onClick={sendOtp}
                      disabled={sendingOtp}
                      className="text-sm text-blue-600 underline disabled:opacity-50"
                    >
                      {sendingOtp ? 'Sending…' : 'Resend code'}
                    </button>
                  </div>
                </div>
              )}

              {error && <p className="text-sm text-red-600">{error}</p>}

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => accept(stage === 'otp')}
                  disabled={!legalAccepted || submitting}
                  className="h-11 px-6 rounded bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 min-w-[140px]"
                >
                  {submitting ? 'Working…' : stage === 'otp' ? 'Verify and authorize' : 'Authorize'}
                </button>
                <button
                  type="button"
                  onClick={decline}
                  disabled={submitting}
                  className="h-11 px-6 rounded border border-gray-300 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
                >
                  Decline
                </button>
              </div>

              <p className="text-xs text-gray-400">
                You keep ownership of your profile, catalog, and connected accounts. You can revoke this
                authorization at any time from Settings → Agency.
              </p>
            </div>
          </div>
        )}
      </section>
    </PartnerChrome>
  );
}
