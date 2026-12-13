'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, MailPlus, RotateCw, X } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';

const SCOPES = [
  { key: 'claim', label: 'Claim listing' },
  { key: 'pos', label: 'Connect POS' },
  { key: 'billing', label: 'Manage billing' },
  { key: 'gbp', label: 'Manage Google profile' },
] as const;

interface Invitation {
  id: string;
  tenant_id: string;
  tenant_name: string | null;
  merchant_email: string;
  scope: string[];
  status: string;
  invited_at: string;
  expires_at: string;
}

function fmtDate(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
}

export default function PartnerInvitationsPanel() {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [scope, setScope] = useState<string[]>(['claim']);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/merchants/invitations', { credentials: 'include' });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setInvitations(body.invitations || []);
    } catch (err) {
      clientLogger.warn('[PartnerInvitations] load failed', { detail: err });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleScope = (key: string) => {
    setScope((prev) => (prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]));
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/partner/merchants', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ merchantEmail: email.trim(), scope }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(body.emailSent ? 'Consent link emailed to the merchant.' : 'Invite created, but the email could not be sent; resend it below.');
        setEmail('');
        setScope(['claim']);
        setOpen(false);
        await load();
      } else if (body?.error === 'merchant_ambiguous') {
        setError('That merchant has more than one storefront. Ask them which one, or contact support to link it.');
      } else if (body?.error === 'merchant_not_found') {
        setError('No merchant account found for that email. They need a VisibleShelf account first, or ask support to link them.');
      } else {
        setError(body?.error || `Request failed (${res.status})`);
      }
    } catch (err) {
      clientLogger.error('[PartnerInvitations] create failed', { detail: err });
      setError('Failed to create the invite');
    } finally {
      setSubmitting(false);
    }
  };

  const act = async (id: string, action: 'resend' | 'cancel') => {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/partner/merchants/invitations/${id}/${action}`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
      if (res.ok) {
        setNotice(action === 'resend' ? 'Consent link re-sent.' : 'Invite cancelled.');
        await load();
      } else {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || `Request failed (${res.status})`);
      }
    } catch (err) {
      clientLogger.error(`[PartnerInvitations] ${action} failed`, { detail: err });
      setError(`Failed to ${action} the invite`);
    } finally {
      setBusyId(null);
    }
  };

  const pending = invitations.filter((i) => i.status === 'pending');
  const resolved = invitations.filter((i) => i.status !== 'pending').slice(0, 10);

  return (
    <div className="vs-org-panel p-0">
      <div className="vs-org-panel__head px-5">
        <span className="vs-org-panel__title">Client invitations</span>
        <button
          type="button"
          onClick={() => { setOpen((o) => !o); setError(null); }}
          className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 text-sm rounded border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 min-h-[36px]"
        >
          <MailPlus className="h-3.5 w-3.5" aria-hidden />
          Invite client
        </button>
      </div>

      <div className="px-5 py-4 space-y-4">
        {open && (
          <div className="border border-gray-200 dark:border-gray-700 rounded-md p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="invite-email">
                Merchant account email
              </label>
              <input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@clientbusiness.com"
                className="h-9 w-full max-w-sm px-3 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 mb-1.5">Permissions to request</p>
              <div className="flex flex-wrap gap-2">
                {SCOPES.map((s) => (
                  <label key={s.key} className={`inline-flex items-center gap-1.5 h-8 px-3 text-sm rounded border cursor-pointer ${
                    scope.includes(s.key)
                      ? 'border-blue-600 text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40'
                      : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'
                  }`}>
                    <input
                      type="checkbox"
                      checked={scope.includes(s.key)}
                      onChange={() => toggleScope(s.key)}
                      className="sr-only"
                    />
                    {s.label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={submit}
                disabled={submitting || !email.trim() || scope.length === 0}
                className="h-9 px-4 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? 'Sending…' : 'Send consent link'}
              </button>
              <p className="text-xs text-gray-400">We email the merchant a link to review and approve each permission.</p>
            </div>
          </div>
        )}

        {error && <p className="text-sm text-red-600">{error}</p>}
        {notice && <p className="text-sm text-emerald-600">{notice}</p>}

        {loading ? (
          <div className="flex items-center justify-center py-6">
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none text-gray-400" aria-label="Loading invitations" />
          </div>
        ) : pending.length === 0 && resolved.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            No invitations yet. Invite a client by their account email; they approve each permission before the link activates.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-400 border-b border-gray-100 dark:border-gray-800">
                <th className="py-2 pr-3 font-medium">Client</th>
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Scopes</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 font-medium">Sent</th>
                <th className="py-2 pr-3 font-medium">Expires</th>
                <th className="py-2 font-medium"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {[...pending, ...resolved].map((inv) => (
                <tr key={inv.id} className="border-b border-gray-50 dark:border-gray-800/60 last:border-0">
                  <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">{inv.tenant_name || 'Client'}</td>
                  <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{inv.merchant_email}</td>
                  <td className="py-2 pr-3">
                    <span className="inline-flex flex-wrap gap-1">
                      {inv.scope.map((s) => (
                        <span key={s} className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-300">{s}</span>
                      ))}
                    </span>
                  </td>
                  <td className="py-2 pr-3">
                    <span className={`text-xs font-medium ${
                      inv.status === 'pending' ? 'text-amber-600' :
                      inv.status === 'accepted' ? 'text-emerald-600' : 'text-gray-400'
                    }`}>{inv.status}</span>
                  </td>
                  <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{fmtDate(inv.invited_at)}</td>
                  <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{fmtDate(inv.expires_at)}</td>
                  <td className="py-2 text-right whitespace-nowrap">
                    {inv.status === 'pending' && (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => act(inv.id, 'resend')}
                          disabled={busyId === inv.id}
                          className="p-1.5 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50"
                          title="Resend consent link"
                          aria-label="Resend consent link"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => act(inv.id, 'cancel')}
                          disabled={busyId === inv.id}
                          className="p-1.5 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                          title="Cancel invite"
                          aria-label="Cancel invite"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
