'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import PartnerClientsTable from './PartnerClientsTable';
import PartnerInvitationsPanel from './PartnerInvitationsPanel';

export default function PartnerClientsClient() {
  const { tenants, heroTenantId } = usePartnerPortal();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tenants;
    return tenants.filter(
      (t) =>
        (t.name || '').toLowerCase().includes(q) ||
        (t.slug || '').toLowerCase().includes(q) ||
        (t.metadata?.packageKey || '').toLowerCase().includes(q),
    );
  }, [tenants, query]);

  return (
    <div className="space-y-4">
    <PartnerInvitationsPanel />
    <div className="vs-org-panel p-0">
      <div className="vs-org-panel__head px-5">
        <span className="vs-org-panel__title">Clients</span>
        <div className="ml-auto relative">
          <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter clients"
            aria-label="Filter clients"
            className="pl-7 pr-3 h-8 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500 w-48"
          />
        </div>
      </div>
      {filtered.length === 0 && tenants.length > 0 ? (
        <div className="text-center py-12 px-5">
          <p className="text-gray-500 dark:text-gray-400">No clients match “{query}”.</p>
        </div>
      ) : (
        <PartnerClientsTable tenants={filtered} heroTenantId={heroTenantId} />
      )}
    </div>
    </div>
  );
}
