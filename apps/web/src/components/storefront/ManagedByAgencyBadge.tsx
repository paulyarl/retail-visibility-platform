'use client';

import { useEffect, useState } from 'react';

/**
 * §9.5.4 "Managed by [Agency]" badge — shown on the merchant's public
 * storefront when the tenant belongs to an agency org. Read-only, public,
 * fails closed (renders nothing when the tenant is not agency-managed or
 * the lookup fails).
 */
export default function ManagedByAgencyBadge({ tenantId, className = '' }: { tenantId: string; className?: string }) {
  const [agencyName, setAgencyName] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantId) return;
    let cancelled = false;
    fetch(`/api/partner/managed-badge/${encodeURIComponent(tenantId)}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (!cancelled && body?.managed && body?.agencyName) setAgencyName(body.agencyName);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [tenantId]);

  if (!agencyName) return null;

  return (
    <div className={`text-center text-xs text-neutral-500 dark:text-neutral-400 ${className}`}>
      Managed by {agencyName}
    </div>
  );
}
