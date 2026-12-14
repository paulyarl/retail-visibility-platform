'use client';

import Link from 'next/link';
import { Crown, FlaskConical } from 'lucide-react';
import type { PartnerTenant } from './PartnerPortalShell';

function tenantMeta(t: PartnerTenant): Record<string, any> {
  return t.metadata && typeof t.metadata === 'object' ? t.metadata : {};
}

function statusBadge(status?: string | null) {
  const s = (status || '').toLowerCase();
  const cls =
    s === 'active' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
    : s === 'trial' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${cls}`}>{status || '—'}</span>;
}

export default function PartnerClientsTable({ tenants, heroTenantId }: { tenants: PartnerTenant[]; heroTenantId: string | null }) {
  if (tenants.length === 0) {
    return (
      <div className="text-center py-12 px-5">
        <p className="text-gray-500 dark:text-gray-400">No clients yet.</p>
        <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">
          Invite your first merchant — they approve each permission, you keep the margin.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="vs-org-table">
        <thead>
          <tr>
            <th>Client</th>
            <th>Package</th>
            <th>Billing</th>
            <th>Tier</th>
            <th>Status</th>
            <th>Flags</th>
            <th>Consent</th>
            <th className="text-right"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {tenants.map((t) => {
            const meta = tenantMeta(t);
            const isHero = t.id === heroTenantId || meta.isHeroLocation === true;
            const isPilot = meta.pilot === true;
            const billingMode = meta.billingMode || (meta.agencyClient ? 'agency_billed' : null);
            return (
              <tr key={t.id}>
                <td>
                  <Link href={`/partner/app/clients/${t.id}/features`} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                    {t.name || t.slug || t.id}
                  </Link>
                </td>
                <td className="text-sm">{meta.packageKey || '—'}</td>
                <td className="text-sm">{billingMode ? billingMode.replace('_', ' ') : '—'}</td>
                <td className="text-sm">{t.subscription_tier || '—'}</td>
                <td>{statusBadge(t.subscription_status)}</td>
                <td>
                  <span className="inline-flex items-center gap-1.5">
                    {isHero && (
                      <span className="inline-flex items-center gap-0.5 text-xs text-amber-600 dark:text-amber-400" title="Your agency's home location">
                        <Crown className="h-3.5 w-3.5" /> Hero
                      </span>
                    )}
                    {isPilot && (
                      <span className="inline-flex items-center gap-0.5 text-xs text-purple-600 dark:text-purple-400" title="Pilot client — free wholesale during the pilot">
                        <FlaskConical className="h-3.5 w-3.5" /> Pilot
                      </span>
                    )}
                    {!isHero && !isPilot && <span className="text-xs text-gray-400">—</span>}
                  </span>
                </td>
                <td>
                  {t.consentScopes && t.consentScopes.length > 0 ? (
                    <span className="inline-flex flex-wrap gap-1">
                      {t.consentScopes.map((s) => (
                        <span key={s} className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-300 capitalize">{s}</span>
                      ))}
                    </span>
                  ) : (
                    <span className="text-xs text-gray-400">—</span>
                  )}
                </td>
                <td className="text-right">
                  <Link href={`/partner/app/clients/${t.id}/features`} className="text-sm text-blue-600 hover:underline dark:text-blue-400">
                    View
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
