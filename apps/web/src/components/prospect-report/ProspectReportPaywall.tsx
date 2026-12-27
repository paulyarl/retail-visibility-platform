'use client';

/**
 * ProspectReportPaywall — the claimed-owner unlock modal for the Business
 * Visibility Report (spec §5.6 paid rung).
 *
 * Mirrors MarketIntelPaywall's scaffold flow:
 *   1. POST /:prospectId/unlock → clientSecret (Stripe PaymentIntent, $29)
 *   2. POST /:prospectId/unlock/confirm → records the unlock + revenue row,
 *      returns the minted tier=full /r/pr/{code} url
 *   3. onUnlocked(url) → the page redirects to the full report
 *
 * Stripe Elements confirmation is stubbed like the market-intel modal —
 * wire the real confirmCardPayment when Stripe.js lands in the frontend.
 */

import { useEffect, useState } from 'react';
import { X, Lock, Check, AlertCircle } from 'lucide-react';
import prospectReportCustomerService, {
  ProspectReportUnlockResult,
} from '@/services/ProspectReportCustomerService';
import { merchantErrorMessage } from '@/lib/merchant-errors';

interface ProspectReportPaywallProps {
  prospectId: string;
  /** Location scope — the report's subject seed on chain-shared
      prospects; keeps the unlock link on this location. */
  subjectSeedId?: string;
  lockedCount: number;
  priceCents: number;
  open: boolean;
  onClose: () => void;
  onUnlocked: (url: string | null) => void;
}

export function ProspectReportPaywall({
  prospectId,
  subjectSeedId,
  lockedCount,
  priceCents,
  open,
  onClose,
  onUnlocked,
}: ProspectReportPaywallProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlockResult, setUnlockResult] = useState<ProspectReportUnlockResult | null>(null);
  const [tenantRequired, setTenantRequired] = useState(false);

  useEffect(() => {
    if (!open) {
      setLoading(false);
      setError(null);
      setUnlockResult(null);
      setTenantRequired(false);
    }
  }, [open]);

  if (!open) return null;

  const price = `$${(priceCents / 100).toFixed(0)}`;

  const handleUnlock = async () => {
    setLoading(true);
    setError(null);
    setTenantRequired(false);

    const result = await prospectReportCustomerService.createUnlock(prospectId, subjectSeedId);
    setUnlockResult(result);

    if (result.error === 'tenant_required') {
      setTenantRequired(true);
      setLoading(false);
      return;
    }

    if (result.error) {
      setError(result.error === 'not_owner' ? 'This report is available to the claimed owner.' : result.error);
      setLoading(false);
      return;
    }

    if (result.alreadyUnlocked) {
      onUnlocked(result.url ?? null);
      onClose();
      return;
    }

    setLoading(false);
  };

  const handleConfirm = async () => {
    if (!unlockResult?.paymentIntentId) return;
    setLoading(true);
    setError(null);

    const result = await prospectReportCustomerService.confirmUnlock(prospectId, unlockResult.paymentIntentId, subjectSeedId);

    if (result.unlocked) {
      onUnlocked(result.url ?? null);
      onClose();
    } else {
      setError(merchantErrorMessage(result, 'Confirmation failed'));
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-md rounded-xl bg-white dark:bg-gray-800 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 p-4">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Unlock the Full Diagnostic
            </h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {tenantRequired && (
            <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-4">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
                    You&apos;ll need a business account for this
                  </p>
                  <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">
                    Reports are a business product — register or link your business
                    account to purchase.
                  </p>
                </div>
              </div>
            </div>
          )}

          {!tenantRequired && !unlockResult?.clientSecret && (
            <>
              <div className="space-y-2">
                <h3 className="text-base font-medium text-gray-900 dark:text-gray-100">
                  Business Visibility Report — full diagnostic
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  You&apos;re reading the free chapter. The full report opens
                  {lockedCount > 0 ? ` the other ${lockedCount} chapter${lockedCount !== 1 ? 's' : ''}` : ' the remaining chapters'} —
                  every finding, every fix, and the detailed page plan:
                </p>
                <ul className="space-y-1.5 text-sm text-gray-700 dark:text-gray-300">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                    Every chapter&apos;s costing-you-customers findings, with evidence
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                    The fix for each gap — scope notes + detailed page plan
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                    Problems and benefits annexes across all chapters
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-green-500 flex-shrink-0 mt-0.5" />
                    Permanent — your link keeps working; no subscription
                  </li>
                </ul>
              </div>
              <div className="border-t border-gray-200 dark:border-gray-700 pt-4">
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-gray-900 dark:text-gray-100">{price}</span>
                  <span className="text-sm text-gray-500">one-time, permanent</span>
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  For owners fixing it with their own team — if we take the
                  fix on, the full report is free.
                </p>
              </div>
            </>
          )}

          {unlockResult?.clientSecret && (
            <div className="space-y-3">
              <p className="text-sm text-gray-700 dark:text-gray-300">
                Payment intent created. Complete the payment to unlock the full report.
              </p>
              <p className="text-xs text-gray-400">
                Payment Intent ID: {unlockResult.paymentIntentId}
              </p>
              <p className="text-xs text-gray-400 italic">
                (Stripe Elements confirmation will be wired in the next iteration.
                For now, click confirm to simulate a successful payment.)
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-700 p-3">
              <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex gap-3 border-t border-gray-200 dark:border-gray-700 p-4">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
          >
            Cancel
          </button>
          {!unlockResult?.clientSecret && !tenantRequired && (
            <button
              onClick={handleUnlock}
              disabled={loading}
              className="flex-1 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors text-sm font-medium disabled:opacity-50"
            >
              {loading ? 'Creating...' : `Unlock for ${price}`}
            </button>
          )}
          {unlockResult?.clientSecret && (
            <button
              onClick={handleConfirm}
              disabled={loading}
              className="flex-1 px-4 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white transition-colors text-sm font-medium disabled:opacity-50"
            >
              {loading ? 'Confirming...' : 'Confirm Payment'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default ProspectReportPaywall;
