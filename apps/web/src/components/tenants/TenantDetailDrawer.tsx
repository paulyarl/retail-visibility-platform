'use client';

import { useEffect, useRef } from 'react';
import NextLink from 'next/link';
import {
  Building2,
  LayoutDashboard,
  Network,
  X,
  Trash2,
} from 'lucide-react';
import {
  getTierBadgeClass,
  formatTierDisplay,
  getTenantTierKey,
  getStatusDotClass,
  locationLabels,
  type TenantItem,
} from './types';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const KIND_LABELS: Record<string, string> = {
  agency: 'Agency',
  white_label: 'White-label',
};
function kindLabel(type: string | null | undefined): string {
  if (!type) return 'Organization';
  return (
    KIND_LABELS[type] ||
    type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

const actionLinkClass =
  'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-blue-600 px-3 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-900/20 dark:active:bg-blue-900/30';

function DetailRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 px-1 py-3 text-sm">
      <dt className="text-neutral-500 dark:text-neutral-400">{label}</dt>
      <dd className="min-w-0 text-neutral-900 dark:text-neutral-100">
        {children}
      </dd>
    </div>
  );
}

interface TenantDetailDrawerProps {
  tenant: TenantItem;
  canEdit: boolean;
  canDelete: boolean;
  // Every location in the tenant's organization, including `tenant` itself.
  // Empty for standalone locations.
  orgLocations: TenantItem[];
  onClose: () => void;
  onSelectTenant: (tenant: TenantItem) => void;
  onStatusChange: (tenant: TenantItem) => void;
  onDelete: (tenant: TenantItem) => void;
}

export function TenantDetailDrawer({
  tenant,
  canEdit,
  canDelete,
  orgLocations,
  onClose,
  onSelectTenant,
  onStatusChange,
  onDelete,
}: TenantDetailDrawerProps) {
  const drawerRef = useRef<HTMLElement>(null);

  // Drawer keyboard handling — Escape closes, Tab stays inside while open.
  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    const frame = window.requestAnimationFrame(() =>
      drawerRef.current?.focus(),
    );

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== 'Tab' || !drawerRef.current) return;
      const focusable = Array.from(
        drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      );
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.body.style.overflow = 'hidden';

    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose]);

  const tierKey = getTenantTierKey(tenant.subscriptionTier);
  const status = tenant.locationStatus || tenant.subscriptionStatus || 'active';
  const sortedOrgLocations = [...orgLocations].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  // Same-named siblings get a "City, ST" suffix (org naming pattern),
  // street address added when name + city still collide.
  const orgLocationLabels = locationLabels(sortedOrgLocations);

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-neutral-950/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="location-drawer-title"
        tabIndex={-1}
        className="fixed inset-y-0 right-0 z-50 flex w-full max-w-xl flex-col border-l border-neutral-200 bg-white shadow-2xl outline-none dark:border-neutral-800 dark:bg-neutral-900"
      >
        <header className="flex items-start justify-between gap-4 border-b border-neutral-200 px-5 py-4 dark:border-neutral-800">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800">
              {tenant.tenantLogo ? (
                <img
                  src={tenant.tenantLogo}
                  className="h-full w-full object-cover"
                  alt=""
                />
              ) : (
                <Building2 className="h-5 w-5 text-neutral-400 dark:text-neutral-600" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="location-drawer-title"
                className="break-words text-lg font-semibold text-neutral-900 dark:text-neutral-100"
              >
                {tenant.name}
              </h2>
              <p className="mt-0.5 break-all font-mono text-xs text-neutral-500 dark:text-neutral-400">
                {tenant.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close location details"
            className="rounded-lg p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${getTierBadgeClass(tierKey)}`}
            >
              {formatTierDisplay(tierKey)}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
              <span
                className={`h-2 w-2 rounded-full ${getStatusDotClass(status)}`}
              />
              <span className="capitalize">{status}</span>
            </span>
            {tenant.organization && (
              <NextLink
                href={`/t/${tenant.id}/settings/organization`}
                target="_blank"
                className="inline-flex items-center gap-1 rounded-full bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-700 transition-colors hover:bg-cyan-100 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:bg-cyan-900/20 dark:text-cyan-300"
              >
                <Network className="h-3 w-3" />
                {tenant.organization.name}
              </NextLink>
            )}
          </div>

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Details
            </h3>
            <dl className="mt-2 divide-y divide-neutral-100 border-y border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              <DetailRow label="Kind">
                {tenant.organization ? 'Chain location' : 'Standalone'}
                {tenant.isHeroLocation ? ' · Hero' : ''}
              </DetailRow>
              <DetailRow label="Organization">
                {tenant.organization ? (
                  <>
                    {tenant.organization.name}
                    <span className="ml-1 text-neutral-500 dark:text-neutral-400">
                      ({kindLabel(tenant.organization.partnerType)})
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </DetailRow>
              <DetailRow label="Products">
                <span className="tabular-nums">
                  {tenant._count?.items ?? 0}
                </span>
              </DetailRow>
              <DetailRow label="Users">
                <span className="tabular-nums">
                  {tenant._count?.users ?? 0}
                </span>
              </DetailRow>
              <DetailRow label="Created">
                {tenant.createdAt
                  ? new Date(tenant.createdAt).toLocaleDateString()
                  : 'Unknown'}
              </DetailRow>
            </dl>
          </section>

          {tenant.organization && (
            <section className="mt-6">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                Locations in {tenant.organization.name} (
                {sortedOrgLocations.length})
              </h3>
              <ul className="mt-3 divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                {sortedOrgLocations.map((location) => {
                  const isCurrent = location.id === tenant.id;
                  const label = orgLocationLabels.get(location.id);
                  const locationStatus =
                    location.locationStatus ||
                    location.subscriptionStatus ||
                    'active';
                  return (
                    <li
                      key={location.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2.5 ${
                        isCurrent
                          ? 'bg-blue-50/60 dark:bg-blue-900/10'
                          : ''
                      }`}
                    >
                      {isCurrent ? (
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(locationStatus)}`}
                          />
                          <span
                            className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100"
                            title={label ? `${location.name} — ${label}` : undefined}
                          >
                            {location.name}
                            {label && (
                              <span className="font-normal text-neutral-400 dark:text-neutral-500">
                                {' '}— {label}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-xs text-blue-700 dark:text-blue-400">
                            This location
                          </span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelectTenant(location)}
                          className="flex min-w-0 items-center gap-2 rounded text-left transition-colors hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:hover:text-blue-400"
                        >
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${getStatusDotClass(locationStatus)}`}
                          />
                          <span
                            className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100"
                            title={label ? `${location.name} — ${label}` : undefined}
                          >
                            {location.name}
                            {label && (
                              <span className="font-normal text-neutral-400 dark:text-neutral-500">
                                {' '}— {label}
                              </span>
                            )}
                          </span>
                        </button>
                      )}
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs tabular-nums text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
                          {location._count?.items ?? 0} SKUs
                        </span>
                        {!isCurrent && (
                          <NextLink
                            href={`/t/${location.id}/dashboard`}
                            aria-label={`Open ${location.name} dashboard`}
                            title={`Open ${location.name} dashboard`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200 dark:hover:bg-neutral-800 dark:hover:text-blue-400"
                          >
                            <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
                          </NextLink>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="mt-6">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              Actions
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <NextLink
                href={`/t/${tenant.id}/dashboard`}
                className={actionLinkClass}
              >
                View Dashboard
              </NextLink>
              <NextLink
                href={`/t/${tenant.id}/items`}
                className={actionLinkClass}
              >
                View Inventory
              </NextLink>
              <a
                href={`/tenant/${tenant.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className={actionLinkClass}
              >
                View Storefront
              </a>
              {canEdit && (
                <NextLink
                  href={`/t/${tenant.id}/onboarding`}
                  className={actionLinkClass}
                >
                  Edit Profile
                </NextLink>
              )}
              {tenant.organization && (
                <NextLink
                  href={`/t/${tenant.id}/settings/organization`}
                  className={actionLinkClass}
                >
                  Organization Dashboard
                </NextLink>
              )}
              {canEdit && (
                <button
                  type="button"
                  className={actionLinkClass}
                  onClick={() => onStatusChange(tenant)}
                >
                  Change Status
                </button>
              )}
            </div>
          </section>

          {canDelete && (
            <section className="mt-8 border-t border-red-200 pt-5 dark:border-red-900/40">
              <h3 className="text-sm font-semibold text-red-700 dark:text-red-400">
                Danger zone
              </h3>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Permanently deletes this location and all data associated with
                it.
              </p>
              <button
                type="button"
                onClick={() => onDelete(tenant)}
                className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 active:bg-red-100 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/20"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete location
              </button>
            </section>
          )}
        </div>
      </aside>
    </>
  );
}
