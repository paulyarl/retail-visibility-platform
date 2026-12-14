'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ShieldCheck, ShieldOff, Loader2 } from 'lucide-react';
import PageHeader, { Icons } from '@/components/PageHeader';
import { clientLogger } from '@/lib/client-logger';
import { merchantErrorMessage } from '@/lib/merchant-errors';

interface Authorization {
  id: string;
  organization_id: string;
  scope: string[];
  consented_at: string;
  consent_proof?: { kind?: string; ref?: string } | null;
  revoked_at: string | null;
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export default function AgencyClient() {
  const params = useParams();
  const tenantId = params.tenantId as string;

  const [agencyName, setAgencyName] = useState<string | null>(null);
  const [authorizations, setAuthorizations] = useState<Authorization[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [badgeRes, authRes] = await Promise.all([
        fetch(`/api/partner/managed-badge/${encodeURIComponent(tenantId)}`, { credentials: 'include' }),
        fetch(`/api/partner/client/${encodeURIComponent(tenantId)}/authorizations`, { credentials: 'include' }),
      ]);
      const badge = await badgeRes.json().catch(() => null);
      if (badge?.managed && badge?.agencyName) setAgencyName(badge.agencyName);
      else setAgencyName(null);

      const body = await authRes.json().catch(() => ({}));
      if (authRes.status === 403 || authRes.status === 401) {
        setForbidden(true);
        setAuthorizations([]);
      } else if (!authRes.ok) {
        setError(merchantErrorMessage(body, `Request failed (${authRes.status})`));
      } else {
        setAuthorizations(body.authorizations || []);
      }
    } catch (err) {
      clientLogger.error('[Agency settings] load failed', { detail: err });
      setError('Failed to load agency management data');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => { load(); }, [load]);

  const revoke = async () => {
    setRevoking(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/partner/client/${encodeURIComponent(tenantId)}/revoke-agency`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'merchant_revoked', linkDisposition: 'cleared' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(merchantErrorMessage(body, `Revoke failed (${res.status})`));
      } else {
        setNotice('Agency access revoked.');
        await load();
      }
    } catch (err) {
      clientLogger.error('[Agency settings] revoke failed', { detail: err });
      setNotice('Revoke request failed');
    } finally {
      setRevoking(false);
      setConfirming(false);
    }
  };

  const active = authorizations.filter((a) => !a.revoked_at);

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-900">
      <PageHeader
        title="Agency management"
        description="Third-party agencies authorized to act on behalf of this location"
        icon={Icons.Settings}
      />
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading" />
          </div>
        ) : forbidden ? (
          <div className="vs-org-panel p-6 text-sm text-gray-600 dark:text-gray-300">
            You need an owner or admin role on this location to view agency management.
          </div>
        ) : error ? (
          <div className="vs-org-panel p-6 text-sm text-red-600 dark:text-red-400">{error}</div>
        ) : active.length === 0 ? (
          <div className="vs-org-panel p-6">
            <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
              <ShieldCheck className="h-4 w-4 text-green-600" />
              No agency manages this location.
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
              If an agency partner manages this location for you, their authorizations will appear here.
            </p>
          </div>
        ) : (
          <>
            <div className="vs-org-panel p-6">
              <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200">
                <ShieldOff className="h-4 w-4 text-amber-600" />
                {agencyName ? <>Managed by <span className="font-medium">{agencyName}</span></> : 'Managed by an agency partner'}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
                You keep full ownership of your catalog, listings, and billing. You can revoke agency access at any time.
              </p>
            </div>

            <div className="vs-org-panel p-0">
              <div className="vs-org-panel__head px-5">
                <span className="vs-org-panel__title">Authorizations</span>
                <span className="text-sm text-gray-400 ml-auto">{active.length} active</span>
              </div>
              <div className="overflow-x-auto">
                <table className="vs-org-table">
                  <thead>
                    <tr>
                      <th>Scopes</th>
                      <th>Consented</th>
                      <th>Proof</th>
                    </tr>
                  </thead>
                  <tbody>
                    {active.map((a) => (
                      <tr key={a.id}>
                        <td>
                          <span className="inline-flex flex-wrap gap-1">
                            {a.scope.map((s) => (
                              <span key={s} className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-300 capitalize">{s}</span>
                            ))}
                          </span>
                        </td>
                        <td className="text-sm">{fmtDate(a.consented_at)}</td>
                        <td className="text-xs text-gray-500">{a.consent_proof?.kind || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="vs-org-panel p-6">
              {!confirming ? (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="h-10 px-4 text-sm font-medium rounded bg-red-600 text-white hover:bg-red-700 transition-colors"
                >
                  Revoke agency access
                </button>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-gray-700 dark:text-gray-200">
                    Revoke all agency authorizations for this location? The agency loses claim, POS, billing, and GBP permissions immediately.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={revoke}
                      disabled={revoking}
                      className="h-10 px-4 text-sm font-medium rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors inline-flex items-center gap-2"
                    >
                      {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Confirm revoke
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      disabled={revoking}
                      className="h-10 px-4 text-sm rounded border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {notice && <p className="text-sm text-gray-600 dark:text-gray-300 mt-3">{notice}</p>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
