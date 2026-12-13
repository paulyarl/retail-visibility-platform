'use client';

import Link from 'next/link';
import { Users, Crown, FlaskConical, ArrowRight } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import PartnerClientsTable from './PartnerClientsTable';

export default function PartnerOverviewClient() {
  const { organization, tenants, heroTenantId } = usePartnerPortal();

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
