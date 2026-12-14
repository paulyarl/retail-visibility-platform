'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MailPlus, RotateCw, Search, X } from 'lucide-react';
import { clientLogger } from '@/lib/client-logger';
import { partnerErrorMessage } from '@/lib/partner-errors';

const SCOPES = [
  { key: 'claim', label: 'Claim listing' },
  { key: 'pos', label: 'Connect POS' },
  { key: 'billing', label: 'Manage billing' },
  { key: 'gbp', label: 'Manage Google profile' },
] as const;

interface ClaimInvite {
  token_id: string;
  seed_id: string;
  business_name: string | null;
  city: string | null;
  state: string | null;
  bound_email: string | null;
  status: 'pending' | 'claimed' | 'expired';
  invited_at: string;
  expires_at: string;
}

interface ClaimableSeed {
  seed_id: string;
  business_name: string | null;
  city: string | null;
  state: string | null;
  category: string | null;
  has_contact: boolean;
}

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
  const [claims, setClaims] = useState<ClaimInvite[]>([]);
  const [claimOpen, setClaimOpen] = useState(false);
  const [seedQuery, setSeedQuery] = useState('');
  const [seedResults, setSeedResults] = useState<ClaimableSeed[]>([]);
  const [seedSearching, setSeedSearching] = useState(false);
  const [claimEmail, setClaimEmail] = useState('');
  const [claimSeed, setClaimSeed] = useState<ClaimableSeed | null>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const loadClaims = useCallback(async () => {
    try {
      const res = await fetch('/api/partner/merchants/claims', { credentials: 'include' });
      const body = await res.json().catch(() => ({}));
      if (res.ok) setClaims(body.claims || []);
    } catch (err) {
      clientLogger.warn('[PartnerClaims] load failed', { detail: err });
    }
  }, []);

  useEffect(() => { load(); loadClaims(); }, [load, loadClaims]);

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const q = seedQuery.trim();
    if (q.length < 2) { setSeedResults([]); setSeedSearching(false); return; }
    setSeedSearching(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/partner/seeds/search?q=${encodeURIComponent(q)}`, { credentials: 'include' });
        const body = await res.json().catch(() => ({}));
        if (res.ok) setSeedResults(body.seeds || []);
      } catch (err) {
        clientLogger.warn('[PartnerClaims] seed search failed', { detail: err });
      } finally {
        setSeedSearching(false);
      }
    }, 300);
  }, [seedQuery]);

  const submitClaim = async () => {
    if (!claimSeed) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/partner/merchants/claims', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seedId: claimSeed.seed_id,
          ...(claimEmail.trim() ? { merchantEmail: claimEmail.trim() } : {}),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(
          body.emailSent
            ? `Claim link emailed to the owner of ${body.businessName || 'the listing'}.`
            : body.operatorApprovalRequired
              ? 'Claim invite created — no owner contact on file, so the claim will need operator approval. Share the link below.'
              : 'Claim invite created, but the email could not be sent.',
        );
        setClaimSeed(null);
        setClaimEmail('');
        setSeedQuery('');
        setSeedResults([]);
        setClaimOpen(false);
        await loadClaims();
      } else if (body?.error === 'merchant_contact_required') {
        setError('This listing has no owner contact on file. Enter the merchant\u2019s email so we can bind the claim link to them.');
      } else {
        setError(partnerErrorMessage(body?.error, res.status));
      }
    } catch (err) {
      clientLogger.error('[PartnerClaims] create failed', { detail: err });
      setError('Failed to create the claim invite');
    } finally {
      setSubmitting(false);
    }
  };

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
        setError(partnerErrorMessage(body?.error, res.status));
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
        setError(partnerErrorMessage(body?.error, res.status));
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
    <div className="space-y-6">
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

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Claim a listing</span>
          <button
            type="button"
            onClick={() => { setClaimOpen((o) => !o); setError(null); }}
            className="ml-auto inline-flex items-center gap-1.5 h-8 px-3 text-sm rounded border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 min-h-[36px]"
          >
            <Search className="h-3.5 w-3.5" aria-hidden />
            Find a listing
          </button>
        </div>

        <div className="px-5 py-4 space-y-4">
          {claimOpen && (
            <div className="border border-gray-200 dark:border-gray-700 rounded-md p-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="claim-seed-search">
                  Business name or city
                </label>
                <input
                  id="claim-seed-search"
                  type="text"
                  value={seedQuery}
                  onChange={(e) => setSeedQuery(e.target.value)}
                  placeholder="Search unclaimed listings…"
                  className="h-9 w-full max-w-sm px-3 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              {seedSearching && (
                <p className="text-xs text-gray-400 inline-flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden /> Searching…
                </p>
              )}
              {!seedSearching && seedQuery.trim().length >= 2 && seedResults.length === 0 && (
                <p className="text-xs text-gray-400">No unclaimed listings match.</p>
              )}
              {seedResults.length > 0 && (
                <ul className="divide-y divide-gray-100 dark:divide-gray-800 border border-gray-100 dark:border-gray-800 rounded max-w-2xl">
                  {seedResults.map((s) => (
                    <li key={s.seed_id}>
                      <button
                        type="button"
                        onClick={() => { setClaimSeed(s); setSeedResults([]); setSeedQuery(s.business_name || ''); }}
                        className={`w-full text-left px-3 py-2 text-sm hover:bg-blue-50 dark:hover:bg-blue-950/40 ${claimSeed?.seed_id === s.seed_id ? 'bg-blue-50 dark:bg-blue-950/40' : ''}`}
                      >
                        <span className="text-gray-800 dark:text-gray-200">{s.business_name || 'Listing'}</span>
                        <span className="text-gray-400 ml-2 text-xs">{[s.city, s.state].filter(Boolean).join(', ')}{s.category ? ` · ${s.category}` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {claimSeed && (
                <div className="space-y-3">
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    Sending a claim link for <strong>{claimSeed.business_name || 'this listing'}</strong>
                    {claimSeed.has_contact
                      ? ' — it goes to the owner contact on file.'
                      : ' — this listing has no owner contact on file, so enter the merchant\u2019s email.'}
                  </p>
                  {!claimSeed.has_contact && (
                    <input
                      type="email"
                      value={claimEmail}
                      onChange={(e) => setClaimEmail(e.target.value)}
                      placeholder="Merchant email"
                      aria-label="Merchant email"
                      className="h-9 w-full max-w-sm px-3 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  )}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={submitClaim}
                      disabled={submitting || (!claimSeed.has_contact && !claimEmail.trim())}
                      className="h-9 px-4 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    >
                      {submitting ? 'Sending…' : 'Send claim link'}
                    </button>
                    <p className="text-xs text-gray-400">The owner verifies the listing through the normal claim flow; your agency link activates on claim.</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {claims.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              No claim invites yet. Find an unclaimed listing and send the owner a claim link. The agency link activates when they claim it.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-gray-400 border-b border-gray-100 dark:border-gray-800">
                  <th className="py-2 pr-3 font-medium">Listing</th>
                  <th className="py-2 pr-3 font-medium">Location</th>
                  <th className="py-2 pr-3 font-medium">Sent to</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 pr-3 font-medium">Sent</th>
                  <th className="py-2 font-medium">Expires</th>
                </tr>
              </thead>
              <tbody>
                {claims.map((c) => (
                  <tr key={c.token_id} className="border-b border-gray-50 dark:border-gray-800/60 last:border-0">
                    <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">{c.business_name || 'Listing'}</td>
                    <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{[c.city, c.state].filter(Boolean).join(', ')}</td>
                    <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{c.bound_email || '—'}</td>
                    <td className="py-2 pr-3">
                      <span className={`text-xs font-medium ${
                        c.status === 'pending' ? 'text-amber-600' :
                        c.status === 'claimed' ? 'text-emerald-600' : 'text-gray-400'
                      }`}>{c.status}</span>
                    </td>
                    <td className="py-2 pr-3 text-gray-500 dark:text-gray-400">{fmtDate(c.invited_at)}</td>
                    <td className="py-2 text-gray-500 dark:text-gray-400">{fmtDate(c.expires_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
