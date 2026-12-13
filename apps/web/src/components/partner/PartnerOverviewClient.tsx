'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Users, Crown, FlaskConical, ArrowRight, ShieldCheck, DollarSign, MailPlus } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import PartnerClientsTable from './PartnerClientsTable';
import { clientLogger } from '@/lib/client-logger';

interface PartnerAnalytics {
  consent: { authorized: number; coveragePct: number };
  funnel: { invitesPending: number; claimsPending: number };
  revenue: {
    wholesale: { periodCents: number; lifetimeCents: number };
    revshare: { accruedCents: number; paidCents: number };
  };
}

function fmtMoney(cents: number) {
  return `$${(cents / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export default function PartnerOverviewClient() {
  const { organization, tenants, heroTenantId } = usePartnerPortal();
  const [analytics, setAnalytics] = useState<PartnerAnalytics | null>(null);

  useEffect(() => {
    fetch('/api/partner/analytics', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => setAnalytics(b?.analytics ?? null))
      .catch((err) => clientLogger.warn('[PartnerOverview] analytics failed', { detail: err }));
  }, []);

  const linkedClients = tenants.filter((t) => t.metadata?.agencyClient === true);
  const pilotClients = linkedClients.filter((t) => t.metadata?.pilot === true);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="vs-org-panel p-4">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Users className="h-3.5 w-3.5" /> Locations
          </div>
          <div className="text-2xl font-semibold mt-1">{tenants.length}</div>
        </div>
        <div className="vs-org-panel p-4">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Users className="h-3.5 w-3.5" /> Linked clients
          </div>
          <div className="text-2xl font-semibold mt-1">{linkedClients.length}</div>
        </div>
        <div className="vs-org-panel p-4">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <FlaskConical className="h-3.5 w-3.5" /> Pilot clients
          </div>
          <div className="text-2xl font-semibold mt-1">{pilotClients.length}</div>
        </div>
        <div className="vs-org-panel p-4">
          <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
            <Crown className="h-3.5 w-3.5" /> Agency tier
          </div>
          <div className="text-2xl font-semibold mt-1 capitalize">{organization.agencyTier}</div>
        </div>
      </div>

      {analytics && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="vs-org-panel p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <ShieldCheck className="h-3.5 w-3.5" /> Consent coverage
            </div>
            <div className="text-2xl font-semibold mt-1">{analytics.consent.coveragePct}%</div>
            <div className="text-xs text-gray-400">{analytics.consent.authorized} authorized</div>
          </div>
          <div className="vs-org-panel p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <MailPlus className="h-3.5 w-3.5" /> In-flight onboarding
            </div>
            <div className="text-2xl font-semibold mt-1">{analytics.funnel.invitesPending + analytics.funnel.claimsPending}</div>
            <div className="text-xs text-gray-400">{analytics.funnel.invitesPending} invites · {analytics.funnel.claimsPending} claims</div>
          </div>
          <div className="vs-org-panel p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <DollarSign className="h-3.5 w-3.5" /> Wholesale this month
            </div>
            <div className="text-2xl font-semibold mt-1">{fmtMoney(analytics.revenue.wholesale.periodCents)}</div>
            <div className="text-xs text-gray-400">{fmtMoney(analytics.revenue.wholesale.lifetimeCents)} lifetime</div>
          </div>
          <div className="vs-org-panel p-4">
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <DollarSign className="h-3.5 w-3.5" /> Rev-share accrued
            </div>
            <div className="text-2xl font-semibold mt-1">{fmtMoney(analytics.revenue.revshare.accruedCents)}</div>
            <div className="text-xs text-gray-400">{fmtMoney(analytics.revenue.revshare.paidCents)} paid out</div>
          </div>
        </div>
      )}

      <div className="vs-org-panel p-0">
        <div className="vs-org-panel__head px-5">
          <span className="vs-org-panel__title">Client roster</span>
          <Link href="/partner/app/clients" className="text-sm text-blue-600 hover:underline dark:text-blue-400 ml-auto inline-flex items-center gap-1">
            All clients <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <PartnerClientsTable tenants={tenants.slice(0, 8)} heroTenantId={heroTenantId} />
      </div>
    </div>
  );
}
