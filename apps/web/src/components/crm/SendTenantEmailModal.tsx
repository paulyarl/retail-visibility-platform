'use client';

import { useEffect, useState } from 'react';
import { X, Mail, Loader2 } from 'lucide-react';
import { crmAdminService } from '@/services/crm/CrmAdminService';

/**
 * SendTenantEmailModal — free-form operator email to a tenant. The tenant-side
 * counterpart of SendAnnounceEmailModal: same live/test split, but no scripted
 * announce packet — the operator writes the subject and body. A live send
 * lands as a `touch` row on the tenant's crm_activities ledger; a test send
 * prefixes [TEST] and writes nothing.
 */

interface SendTenantEmailModalProps {
  tenantId: string;
  tenantName?: string;
  onClose: () => void;
  onSent: (result: { to: string; test: boolean }) => void | Promise<void>;
}

export default function SendTenantEmailModal({ tenantId, tenantName, onClose, onSent }: SendTenantEmailModalProps) {
  const [recipients, setRecipients] = useState<string[]>([]);
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [test, setTest] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const detail = await crmAdminService.getTenantDetail(tenantId);
        if (cancelled) return;
        // Recipient candidates: the tenant account email first, then contacts
        // (primary first). Deduped — contacts often repeat the account email.
        const seen = new Set<string>();
        const candidates = [
          detail.email,
          ...(detail.contacts || [])
            .sort((a, b) => Number(b.is_primary) - Number(a.is_primary))
            .map((c) => c.email),
        ].filter((e): e is string => {
          if (!e || seen.has(e)) return false;
          seen.add(e);
          return true;
        });
        setRecipients(candidates);
        setTo(candidates[0] || '');
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load tenant details');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [tenantId]);

  const handleSend = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await crmAdminService.sendTenantEmail(tenantId, {
        to: to.trim(),
        subject: subject.trim(),
        body: body.trim(),
        test,
      });
      await onSent({ to: result.to, test: Boolean(result.test) });
    } catch (err: any) {
      setError(err.message || 'Failed to send email');
      setBusy(false);
    }
  };

  const canSend = to.trim().length > 0 && subject.trim().length > 0 && body.trim().length > 0 && !busy;

  return (
    <div
      className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 p-6 max-w-lg w-full max-h-[90vh] overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3 mb-4">
          <Mail className="w-5 h-5 text-blue-500 flex-shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Send email</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 truncate">
              {tenantName || tenantId} · free-form — logged to the tenant&apos;s activity feed
            </p>
          </div>
          <button onClick={onClose} disabled={busy} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">To</label>
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          disabled={loading}
          placeholder={loading ? 'Loading tenant contacts…' : 'recipient@example.com'}
          className="w-full mb-1 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white disabled:opacity-60"
        />
        {recipients.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1">
            {recipients.map((email) => (
              <button
                key={email}
                type="button"
                onClick={() => setTo(email)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  to === email
                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300'
                    : 'bg-gray-100 text-gray-500 hover:text-gray-700 dark:bg-neutral-700 dark:text-gray-400'
                }`}
              >
                {email}
              </button>
            ))}
          </div>
        )}
        {recipients.length <= 1 && <div className="mb-3" />}

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Subject</label>
        <input
          type="text"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        />

        <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">Body</label>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={8}
          placeholder={`Hi ${tenantName || 'there'},\n\n`}
          className="w-full mb-3 px-2 py-1.5 text-xs border border-gray-300 dark:border-neutral-600 rounded-lg bg-white dark:bg-neutral-900 text-gray-900 dark:text-white"
        />

        <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-400 mb-4">
          <input
            type="checkbox"
            checked={test}
            onChange={(e) => setTest(e.target.checked)}
            className="rounded"
          />
          Send as test — adds [TEST] to the subject and skips the activity log
        </label>

        <div className="flex justify-end gap-2">
          <button
            onClick={onClose}
            disabled={busy}
            className="px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-700 rounded-lg"
          >
            Cancel
          </button>
          <button
            onClick={handleSend}
            disabled={!canSend}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
            {test ? 'Send test' : 'Send email'}
          </button>
        </div>
      </div>
    </div>
  );
}
