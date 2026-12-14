'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2, Plug } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import AccessDenied from '@/components/AccessDenied';
import { clientLogger } from '@/lib/client-logger';
import { partnerErrorMessage } from '@/lib/partner-errors';

/** §4.2 agency grant menu — label → tenant_feature_purchases keys. */
const GRANTABLE_FEATURES: Array<{ label: string; keys: string[] }> = [
  { label: 'POS Sync (Clover)', keys: ['integration_clover'] },
  { label: 'POS Sync (Square)', keys: ['integration_square'] },
  { label: 'Google Merchant Center', keys: ['integration_gmc_sync'] },
  { label: 'Google Business Profile', keys: ['integration_gbp'] },
  { label: 'Storefront (PWA)', keys: ['storefront_enabled'] },
  { label: 'Storefront Layout: Editorial', keys: ['storefront_layouts_editorial'] },
  { label: 'Storefront Layout: Immersive', keys: ['storefront_layouts_immersive'] },
  { label: 'Deposit Checkout', keys: ['commerce_deposit_only'] },
  { label: 'Full Payment', keys: ['commerce_full_payment'] },
  { label: 'BOPIS / Curbside', keys: ['fulfillment_pickup', 'fulfillment_delivery'] },
  { label: 'Automated Review Management', keys: ['gbp_ai_response'] },
  { label: 'GBP Posts Scheduler', keys: ['gbp_posts_scheduler'] },
  { label: 'GBP Media Management', keys: ['gbp_media_upload'] },
  { label: 'Social Cross-Posting', keys: ['social_posting_enabled'] },
];

interface FeatureGrant {
  feature_key: string;
  source: string;
  status: string;
  purchased_at: string;
  expires_at: string | null;
}

interface ClientTenant {
  id: string;
  name: string;
  slug?: string | null;
  subscription_tier?: string | null;
  subscription_status?: string | null;
  metadata?: Record<string, any> | null;
}

function statusBadge(status?: string | null) {
  const s = (status || '').toLowerCase();
  const cls =
    s === 'active' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${cls}`}>{status || '—'}</span>;
}

function fmtDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString();
}

export default function PartnerClientFeaturesClient() {
  const params = useParams();
  const clientId = params.id as string;
  const { organization, tenants } = usePartnerPortal();

  const [tenant, setTenant] = useState<ClientTenant | null>(null);
  const [grants, setGrants] = useState<FeatureGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const [connecting, setConnecting] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connectLink, setConnectLink] = useState<{ provider: string; url: string; note: string } | null>(null);
  const [emailMerchant, setEmailMerchant] = useState(true);

  const consentScopes: string[] = useMemo(
    () => tenants.find((t) => t.id === clientId)?.consentScopes ?? [],
    [tenants, clientId],
  );
  const canManage = consentScopes.includes('billing');
  const canConnectPos = consentScopes.includes('pos');
  const canConnectGbp = consentScopes.includes('gbp');

  const activeKeys = useMemo(() => {
    const s = new Set<string>();
    for (const g of grants) if (g.status === 'active') s.add(g.feature_key);
    return s;
  }, [grants]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/partner/${organization.id}/clients/${clientId}/features`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 404) setNotFound(true);
        else setError(partnerErrorMessage(body?.error, res.status));
        return;
      }
      setTenant(body.tenant);
      setGrants(body.grants || []);
    } catch (err) {
      clientLogger.error('[PartnerPortal] client features failed', { detail: err });
      setError('Failed to load client features');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => { if (!cancelled) await load(); })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organization.id, clientId]);

  useEffect(() => {
    // Seed the checkbox grid from live grants whenever they reload.
    setSelected(new Set([...activeKeys]));
  }, [activeKeys]);

  const dirty = useMemo(() => {
    for (const k of selected) if (!activeKeys.has(k)) return true;
    for (const k of activeKeys) if (!selected.has(k)) return true;
    return false;
  }, [selected, activeKeys]);

  const toggleFeature = (keys: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const k of keys) {
        if (on) next.add(k); else next.delete(k);
      }
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const toGrant = [...selected].filter((k) => !activeKeys.has(k));
      const toRevoke = [...activeKeys].filter((k) => !selected.has(k));
      const res = await fetch(`/api/partner/${organization.id}/clients/${clientId}/features`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ grants: toGrant, revocations: toRevoke, reason: reason.trim() || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setSaveNotice(
          `${body.granted?.length ?? 0} granted, ${body.reactivated?.length ?? 0} reactivated, ${body.revoked?.length ?? 0} revoked.`,
        );
        setReason('');
        await load();
      } else if (body?.error === 'consent_scope_missing') {
        setSaveError('The merchant has not authorized billing management for this client. Request it via a client invite.');
      } else {
        setSaveError(partnerErrorMessage(body?.error, res.status));
      }
    } catch (err) {
      clientLogger.error('[PartnerPortal] save features failed', { detail: err });
      setSaveError('Failed to save feature changes');
    } finally {
      setSaving(false);
    }
  };

  const startConnect = async (provider: 'clover' | 'google') => {
    setConnecting(provider);
    setConnectError(null);
    setConnectLink(null);
    try {
      const res = await fetch(`/api/partner/${organization.id}/clients/${clientId}/connect`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider, emailMerchant }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setConnectLink({
          provider,
          url: body.connectUrl,
          note: body.emailSent
            ? `Emailed to ${body.emailedTo}. The merchant signs in with their ${provider === 'clover' ? 'Clover' : 'Google'} account to finish.`
            : 'Share this link with the merchant — they sign in with their provider account to finish.',
        });
      } else if (body?.error === 'consent_scope_missing') {
        setConnectError(`The merchant has not authorized ${provider === 'clover' ? 'POS' : 'Google profile'} management. Request it via a client invite.`);
      } else if (body?.error === 'already_connected') {
        setConnectError('This client already has a live Clover connection.');
      } else {
        setConnectError(partnerErrorMessage(body?.error, res.status));
      }
    } catch (err) {
      clientLogger.error('[PartnerPortal] connect failed', { detail: err });
      setConnectError('Failed to start the connection');
    } finally {
      setConnecting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading client features" />
      </div>
    );
  }

  if (notFound) {
    return <AccessDenied title="Client not found" message="This client isn't on your roster." />;
  }
  if (error) {
    return <AccessDenied title="Unable to load client" message={error} />;
  }

  const meta = tenant?.metadata && typeof tenant.metadata === 'object' ? tenant.metadata : {};

  return (
    <div className="space-y-4">
      <div className="vs-org-panel p-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h2 className="text-lg font-semibold">{tenant?.name || clientId}</h2>
          <span className="text-sm text-gray-500 dark:text-gray-400">{meta.packageKey || 'no package'}</span>
          <span className="text-sm text-gray-500 dark:text-gray-400">{tenant?.subscription_tier || '—'}</span>
          {statusBadge(tenant?.subscription_status)}
          {meta.billingMode && <span className="text-xs text-gray-400">{String(meta.billingMode).replace('_', ' ')}</span>}
          {meta.pilot === true && <span className="text-xs text-purple-600 dark:text-purple-400">Pilot</span>}
        </div>
      </div>

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Connections</span>
          {!canConnectPos && !canConnectGbp && (
            <span className="text-xs text-amber-600 ml-auto">Merchant has not authorized POS or Google connections</span>
          )}
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => startConnect('clover')}
              disabled={!canConnectPos || connecting !== null}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-sm rounded border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plug className="h-3.5 w-3.5" aria-hidden />
              {connecting === 'clover' ? 'Starting…' : 'Connect Clover POS'}
            </button>
            <button
              type="button"
              onClick={() => startConnect('google')}
              disabled={!canConnectGbp || connecting !== null}
              className="inline-flex items-center gap-1.5 h-9 px-4 text-sm rounded border border-blue-600 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plug className="h-3.5 w-3.5" aria-hidden />
              {connecting === 'google' ? 'Starting…' : 'Connect Google profile'}
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
              <input
                type="checkbox"
                checked={emailMerchant}
                onChange={(e) => setEmailMerchant(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-gray-300"
              />
              Email the link to the merchant
            </label>
          </div>
          <p className="text-xs text-gray-400">
            Starts the provider sign-in for this client. The merchant still signs in with their own account; the consent scope authorizes you to initiate.
          </p>
          {connectError && <p className="text-sm text-red-600">{connectError}</p>}
          {connectLink && (
            <div className="border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 rounded-md p-3 space-y-1.5">
              <p className="text-sm text-emerald-800 dark:text-emerald-200">{connectLink.note}</p>
              <p className="text-xs font-mono break-all text-gray-600 dark:text-gray-300 select-all">{connectLink.url}</p>
            </div>
          )}
        </div>
      </div>

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Manage features</span>
          {!canManage && (
            <span className="text-xs text-amber-600 ml-auto">Merchant has not authorized billing management</span>
          )}
        </div>
        <div className="px-5 py-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {GRANTABLE_FEATURES.map((f) => {
              const checked = f.keys.every((k) => selected.has(k));
              return (
                <label key={f.label} className={`inline-flex items-center gap-2 px-3 py-2 text-sm rounded border ${
                  checked
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-800 dark:text-blue-200'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                } ${canManage ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!canManage}
                    onChange={() => toggleFeature(f.keys, !checked)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  {f.label}
                </label>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={!canManage}
              placeholder="Reason (optional)"
              aria-label="Reason for feature change"
              className="h-9 flex-1 max-w-sm px-3 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={save}
              disabled={!canManage || !dirty || saving}
              className="h-9 px-4 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
          {saveError && <p className="text-sm text-red-600">{saveError}</p>}
          {saveNotice && <p className="text-sm text-emerald-600">{saveNotice}</p>}
          {!canManage && (
            <p className="text-xs text-gray-400">
              Feature changes need the billing consent scope. Invite the client from the Clients page with billing checked.
            </p>
          )}
        </div>
      </div>

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Feature grants</span>
          <span className="text-sm text-gray-400 ml-auto">{grants.length} grant{grants.length === 1 ? '' : 's'}</span>
        </div>
        {grants.length === 0 ? (
          <div className="text-center py-12 px-5">
            <p className="text-gray-500 dark:text-gray-400">No feature grants on this client.</p>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
              Grant changes are applied by the platform team during the pilot program.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="vs-org-table">
              <thead>
                <tr>
                  <th>Feature</th>
                  <th>Source</th>
                  <th>Status</th>
                  <th>Granted</th>
                  <th>Expires</th>
                </tr>
              </thead>
              <tbody>
                {grants.map((g) => (
                  <tr key={g.feature_key}>
                    <td className="font-mono text-xs">{g.feature_key}</td>
                    <td className="text-sm">{g.source}</td>
                    <td>{statusBadge(g.status)}</td>
                    <td className="text-sm">{fmtDate(g.purchased_at)}</td>
                    <td className="text-sm">{fmtDate(g.expires_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
