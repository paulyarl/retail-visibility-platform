'use client';

/**
 * RequestReportModal — the public "request your report" intake.
 *
 * mode='unlisted' (default): a business that isn't in the system proves
 *   its info on the form → the request lands on the operator prospect
 *   queue via POST /api/public/marketing/intel-report-request and a real
 *   audit runs — the report is never fabricated from the form alone
 *   (ANY_BUSINESS_INTEL_REPORT_SPEC §4/M2).
 *
 * mode='fix': the engage-to-fix lane beside the $29 unlock — the owner
 *   describes the pain and the platform is asked to fix it; the report
 *   comes free with the engagement (operator grants it from the queue).
 *   Seed/prospect references carry the identity, so only the pain and a
 *   contact field are asked.
 */

import { useEffect, useState } from 'react';
import { X, Send, Loader2, CheckCircle2 } from 'lucide-react';
import prospectReportPublicService from '@/services/ProspectReportPublicService';

interface RequestReportModalProps {
  open: boolean;
  onClose: () => void;
  /** 'unlisted' (default) collects business proof; 'fix' is the owner's
      engage-to-fix ask — report comes free with the engagement. */
  mode?: 'unlisted' | 'fix';
  seedId?: string;
  prospectId?: string;
  prefillBusinessName?: string;
  prefillWebsiteUrl?: string;
}

const inputCls =
  'w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500';

export function RequestReportModal({
  open,
  onClose,
  mode = 'unlisted',
  seedId,
  prospectId,
  prefillBusinessName,
  prefillWebsiteUrl,
}: RequestReportModalProps) {
  const isFix = mode === 'fix';
  const [form, setForm] = useState({
    business_name: '',
    category: '',
    city: '',
    state: '',
    phone: '',
    email: '',
    website_url: '',
    pain: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setForm((f) => ({
        ...f,
        business_name: prefillBusinessName ?? f.business_name,
        website_url: prefillWebsiteUrl ?? f.website_url,
      }));
      return;
    }
    setSubmitting(false);
    setSubmitted(false);
    setError(null);
  }, [open, prefillBusinessName, prefillWebsiteUrl]);

  if (!open) return null;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async () => {
    if (isFix && !form.pain.trim()) {
      setError('Tell us what\'s hurting so we know where to start.');
      return;
    }
    if (!isFix && !form.business_name.trim() && !seedId) {
      setError('Your business name is required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await prospectReportPublicService.requestReport({
      seedId,
      prospectId,
      business: {
        business_name: form.business_name.trim() || prefillBusinessName || '',
        category: form.category.trim() || undefined,
        city: form.city.trim() || undefined,
        state: form.state.trim() || undefined,
        phone: form.phone.trim() || undefined,
        email: form.email.trim() || undefined,
        website_url: form.website_url.trim() || undefined,
      },
      note: isFix ? `Engage-to-fix ask (full report granted on engagement). Pain: ${form.pain.trim()}` : undefined,
    });
    setSubmitting(false);
    if (result.success) {
      setSubmitted(true);
    } else {
      setError(result.error === 'rate_limited'
        ? 'Too many requests — please try again later.'
        : result.error || 'Something went wrong — please try again.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="relative w-full max-w-md rounded-xl bg-white dark:bg-gray-800 shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 p-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {isFix ? 'Ask us to fix it' : 'Request your Business Visibility Report'}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="p-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {isFix ? 'We got it' : 'Request received'}
            </p>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {isFix
                ? 'We\'ll look at the pain you described and come back with how we\'d fix it — the full report is on us with the engagement.'
                : 'We\'ll verify your business details and run the diagnostic. You\'ll hear from us when your report is ready.'}
            </p>
            <button
              onClick={onClose}
              className="mt-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="p-5 space-y-3">
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {isFix
                  ? 'Describe the pain — when we take it on, your full report documents it end to end, free with the engagement.'
                  : 'Tell us enough to find and verify your business — a real audit runs against it before anything reaches you.'}
              </p>
              {isFix ? (
                <>
                  <textarea
                    className={`${inputCls} min-h-[90px]`}
                    placeholder="What's hurting? (e.g. calls go to voicemail after hours)"
                    value={form.pain}
                    onChange={set('pain')}
                  />
                  <input className={inputCls} placeholder="Business name" value={form.business_name} onChange={set('business_name')} />
                  <input className={inputCls} placeholder="Email (optional)" type="email" value={form.email} onChange={set('email')} />
                </>
              ) : (
                <>
                  <input className={inputCls} placeholder="Business name *" value={form.business_name} onChange={set('business_name')} />
                  <input className={inputCls} placeholder="Category (e.g. smoke shop, dentist)" value={form.category} onChange={set('category')} />
                  <div className="grid grid-cols-2 gap-3">
                    <input className={inputCls} placeholder="City" value={form.city} onChange={set('city')} />
                    <input className={inputCls} placeholder="State" value={form.state} onChange={set('state')} />
                  </div>
                  <input className={inputCls} placeholder="Phone" value={form.phone} onChange={set('phone')} />
                  <input className={inputCls} placeholder="Email" type="email" value={form.email} onChange={set('email')} />
                  <input className={inputCls} placeholder="Website URL" value={form.website_url} onChange={set('website_url')} />
                </>
              )}
              {error && (
                <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
              )}
            </div>
            <div className="flex gap-3 border-t border-gray-200 dark:border-gray-700 p-4">
              <button
                onClick={onClose}
                className="flex-1 px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors text-sm font-medium disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {submitting ? 'Sending…' : 'Send request'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default RequestReportModal;
