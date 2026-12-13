'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { IconCheck, IconAlertCircle, IconMail, IconLoader2 } from '@tabler/icons-react';
import directoryClaimPublicService from '@/services/DirectoryClaimPublicService';

/**
 * Claimant email-confirmation landing (migration 358). The emailed link
 * verifies the claimant's inbox and files the pending claim request for
 * operator review. On success we link back to the claim page (proof
 * upload + pending-review screen) via the returned claimToken.
 *
 * Restyled to the claim redesign spec — same states and copy, Terrazzo
 * ruled-surface composition.
 */
export default function VerifyClaimClient() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<'verifying' | 'success' | 'already' | 'error'>('verifying');
  const [error, setError] = useState<string | null>(null);
  const [claimToken, setClaimToken] = useState<string | null>(null);
  const [businessName, setBusinessName] = useState<string | null>(null);

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setError('Verification link is missing or invalid.');
      setStatus('error');
      return;
    }

    const verify = async () => {
      const result = await directoryClaimPublicService.verifyClaimRequestEmail(token);
      if (result.claimToken) setClaimToken(result.claimToken);
      if (result.businessName) setBusinessName(result.businessName);

      if (result.success) {
        setStatus('success');
        if (typeof window !== 'undefined' && (window as any).gtag) {
          (window as any).gtag('event', 'claim_request_submitted', {
            event_category: 'claim',
          });
        }
      } else if (result.error === 'token_already_verified') {
        setStatus('already');
      } else {
        setError(
          result.error === 'token_expired'
            ? 'This confirmation link has expired. Go back to your claim link and submit again to get a fresh one.'
            : result.error === 'token_not_found'
              ? 'This confirmation link is invalid.'
              : result.error === 'already_claimed'
                ? 'This listing has already been claimed.'
                : result.error === 'rate_limited'
                  ? 'Too many attempts — please wait a moment and try the link again.'
                  : 'We could not confirm your email. Please try again.'
        );
        setStatus('error');
      }
    };

    verify();
  }, [searchParams]);

  const claimHref = claimToken ? `/directory/claim/${claimToken}` : '/directory';

  return (
    <div className="vs-claim">
      <div className="vs-claim-verify">
        <div className="vs-claim-card">
          {status === 'verifying' && (
            <div className="vs-claim-state">
              <div className="vs-claim-icon vs-claim-icon--info">
                <IconLoader2 size={28} className="animate-spin" />
              </div>
              <h1 className="vs-claim-h vs-claim-h--md">Confirming your email...</h1>
              <p className="vs-claim-sub">Please wait while we file your claim request.</p>
            </div>
          )}

          {status === 'success' && (
            <div className="vs-claim-state">
              <div className="vs-claim-icon vs-claim-icon--ok">
                <IconCheck size={28} />
              </div>
              <h1 className="vs-claim-h vs-claim-h--md">Claim request submitted</h1>
              <p className="vs-claim-sub">
                Thanks — your email is confirmed and your claim for{' '}
                <strong>{businessName || 'the listing'}</strong> is now in review.
                Our team will verify ownership, usually within 1–2 business days.
              </p>
              <div className="vs-claim-btnrow" style={{ flexDirection: 'column', width: '100%' }}>
                <Link href={claimHref} className="vs-claim-btn vs-claim-btn--block">
                  Back to your claim — upload proof of ownership
                </Link>
                <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--block">
                  Browse the directory
                </Link>
              </div>
            </div>
          )}

          {status === 'already' && (
            <div className="vs-claim-state">
              <div className="vs-claim-icon vs-claim-icon--info">
                <IconMail size={28} />
              </div>
              <h1 className="vs-claim-h vs-claim-h--md">Already confirmed</h1>
              <p className="vs-claim-sub">
                You&apos;ve already confirmed this email — your claim is in the review queue.
              </p>
              <div className="vs-claim-btnrow" style={{ flexDirection: 'column', width: '100%' }}>
                <Link href={claimHref} className="vs-claim-btn vs-claim-btn--block">
                  View your claim status
                </Link>
                <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--block">
                  Back to Directory
                </Link>
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="vs-claim-state">
              <div className="vs-claim-icon vs-claim-icon--err">
                <IconAlertCircle size={28} />
              </div>
              <h1 className="vs-claim-h vs-claim-h--md">Confirmation failed</h1>
              <p className="vs-claim-sub" style={{ color: 'var(--vs-c-err)' }}>{error}</p>
              <div className="vs-claim-btnrow" style={{ flexDirection: 'column', width: '100%' }}>
                <Link href={claimHref} className="vs-claim-btn vs-claim-btn--block">
                  Back to your claim
                </Link>
                <Link href="/directory" className="vs-claim-btn vs-claim-btn--subtle vs-claim-btn--block">
                  Back to Directory
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
