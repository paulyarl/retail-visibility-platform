'use client';

/**
 * SurfacePolicyReadoutCard (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md §3.2)
 *
 * Admin cockpit card — resolves and renders the §3.1 SurfacePolicyReadout
 * for a tenant, or the category-level readout for a pre-tenant surface
 * (seed detail). Renders nothing while loading or when the readout fails.
 */
import { useEffect, useState } from 'react';
import SurfacePolicyNotice from './SurfacePolicyNotice';
import surfacePolicyAdminService from '@/services/SurfacePolicyAdminService';
import type {
  SurfacePolicyCategoryReadout,
  SurfacePolicyReadout,
} from '@/lib/policy-copy';

interface SurfacePolicyReadoutCardProps {
  tenantId?: string | null;
  category?: string | null;
}

export default function SurfacePolicyReadoutCard({
  tenantId,
  category,
}: SurfacePolicyReadoutCardProps) {
  const [readout, setReadout] = useState<SurfacePolicyReadout | null>(null);
  const [categoryReadout, setCategoryReadout] = useState<SurfacePolicyCategoryReadout | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoaded(false);
    const done = () => {
      if (!cancelled) setLoaded(true);
    };
    if (tenantId) {
      surfacePolicyAdminService
        .getTenantReadout(tenantId)
        .then((r) => {
          if (!cancelled) setReadout(r);
        })
        .catch(() => {
          if (!cancelled) setReadout(null);
        })
        .finally(done);
    } else if (category) {
      setReadout(null);
      surfacePolicyAdminService
        .getCategoryReadout(category)
        .then((r) => {
          if (!cancelled) setCategoryReadout(r);
        })
        .catch(() => {
          if (!cancelled) setCategoryReadout(null);
        })
        .finally(done);
    } else {
      done();
    }
    return () => {
      cancelled = true;
    };
  }, [tenantId, category]);

  if (!loaded) return null;

  if (readout) {
    return (
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow border border-gray-200 dark:border-gray-700 p-4">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">
          Surface policy
        </h3>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm mb-3">
          <dt className="text-gray-500">Tenant regulated</dt>
          <dd className="text-gray-900 dark:text-white">{readout.tenantRegulated ? 'Yes' : 'No'}</dd>
          <dt className="text-gray-500">Matched category</dt>
          <dd className="text-gray-900 dark:text-white">{readout.matchedCategory || '—'}</dd>
          <dt className="text-gray-500">Flagged items</dt>
          <dd className="text-gray-900 dark:text-white">{readout.flaggedItemCount}</dd>
          <dt className="text-gray-500">Eligible items</dt>
          <dd className="text-gray-900 dark:text-white">{readout.eligibleItemCount}</dd>
        </dl>
        <SurfacePolicyNotice readout={readout} />
      </section>
    );
  }

  if (categoryReadout && categoryReadout.policies.length > 0) {
    return (
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow border border-gray-200 dark:border-gray-700 p-4">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">
          Surface policy
        </h3>
        <SurfacePolicyNotice categoryReadout={categoryReadout} />
      </section>
    );
  }

  return null;
}
