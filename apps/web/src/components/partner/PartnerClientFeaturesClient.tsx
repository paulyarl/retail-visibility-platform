'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import AccessDenied from '@/components/AccessDenied';
import { clientLogger } from '@/lib/client-logger';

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
  const { organization } = usePartnerPortal();

  const [tenant, setTenant] = useState<ClientTenant | null>(null);
  const [grants, setGrants] = useState<FeatureGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/partner/${organization.id}/clients/${clientId}/features`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          if (res.status === 404) setNotFound(true);
          else setError(body?.error || `Request failed (${res.status})`);
          return;
        }
        setTenant(body.tenant);
        setGrants(body.grants || []);
      } catch (err) {
        clientLogger.error('[PartnerPortal] client features failed', { detail: err });
        if (!cancelled) setError('Failed to load client features');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [organization.id, clientId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading client features" />
      </div>
    );
  }

  if (notFound) {
    return <AccessDenied title="Client not found" message="This location is not a member of your agency organization." />;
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
