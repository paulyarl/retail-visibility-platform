'use client';

import { useState } from 'react';
import {
  Building2,
  Network,
  X,
  Check,
} from 'lucide-react';
import NextLink from 'next/link';
import { TenantActionsMenu } from './TenantActionsMenu';
import {
  getTierBadgeClass,
  formatTierDisplay,
  getTenantTierKey,
  getStatusDotClass,
  tenantLocationLabel,
  type TenantItem,
} from './types';

interface TenantListRowProps {
  tenant: TenantItem;
  index: number;
  canEdit?: boolean;
  canDelete?: boolean;
  canRename?: boolean;
  onSelect: () => void;
  onViewItems: () => void;
  onEditProfile: () => void;
  onViewStorefront: () => void;
  onStatusChange: (tenant: TenantItem) => void;
  onRename: (id: string, newName: string) => Promise<void>;
  onDelete: () => void;
}

export function TenantListRow({
  tenant,
  canEdit = false,
  canDelete = false,
  canRename = false,
  onSelect,
  onEditProfile,
  onViewStorefront,
  onStatusChange,
  onRename,
  onDelete,
}: TenantListRowProps) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(tenant.name);
  const [saving, setSaving] = useState(false);
  const tierKey = getTenantTierKey(tenant.subscriptionTier);

  const save = async () => {
    if (!value.trim() || value.trim() === tenant.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    await onRename(tenant.id, value);
    setSaving(false);
    setEditing(false);
  };

  return (
    <tr
      className="cursor-pointer border-b border-neutral-200 transition-colors last:border-b-0 hover:bg-blue-50/40 active:bg-blue-100/50 dark:border-neutral-800 dark:hover:bg-neutral-800/50"
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,a,input')) return;
        onSelect();
      }}
    >
      {/* Logo, name, organization, and ID */}
      <td className="px-4 py-3 align-middle">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-neutral-100 dark:border-neutral-700 dark:bg-neutral-800">
            {tenant.tenantLogo ? (
              <img
                src={tenant.tenantLogo}
                className="h-full w-full object-cover"
                alt={tenant.name}
              />
            ) : (
              <Building2 className="w-5 h-5 text-neutral-400 dark:text-neutral-600" />
            )}
          </div>

          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="flex items-center gap-2">
                <input
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') save();
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  autoFocus
                  className="h-8 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
                />
                <button
                  type="button"
                  onClick={save}
                  disabled={saving}
                  aria-label="Save location name"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-green-600 transition-colors hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-green-100 disabled:opacity-50 dark:hover:bg-green-900/20"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setValue(tenant.name);
                  }}
                  aria-label="Cancel rename"
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200 dark:hover:bg-neutral-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <button
                    type="button"
                    onClick={onSelect}
                    className="max-w-full truncate rounded text-left text-sm font-medium text-neutral-900 transition-colors hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:text-blue-800 dark:text-neutral-100 dark:hover:text-blue-400"
                  >
                    {tenant.name}
                    {tenantLocationLabel(tenant) && (
                      <span className="font-normal text-neutral-400 dark:text-neutral-500">
                        {' '}— {tenantLocationLabel(tenant)}
                      </span>
                    )}
                  </button>
                  {tenant.organization && (
                    <NextLink
                      href={`/t/${tenant.id}/settings/organization`}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded text-xs text-cyan-700 transition-colors hover:text-cyan-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-cyan-400"
                    >
                      <Network className="w-3 h-3" /> {tenant.organization.name}
                    </NextLink>
                  )}
                  {tenant.seedStatus && tenant.seedStatus !== 'claimed' && (
                    <span
                      title={`Unclaimed directory seed (${tenant.seedStatus}) — claim converts it into a member location`}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-900/20 dark:text-amber-400"
                    >
                      seed {tenant.seedStatus}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate font-mono text-xs text-neutral-400 dark:text-neutral-500">
                  {tenant.id}
                </div>
              </>
            )}
          </div>
        </div>
      </td>

      {/* Tier badge */}
      <td className="px-3 py-3 text-center align-middle">
        {!editing && (
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${getTierBadgeClass(
              tierKey,
            )}`}
          >
            {formatTierDisplay(tierKey)}
          </span>
        )}
      </td>

      {/* Status */}
      <td className="px-3 py-3 text-center align-middle">
        {!editing && (
          <span className="inline-flex items-center justify-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${getStatusDotClass(
                tenant.locationStatus ||
                  tenant.subscriptionStatus ||
                  'active',
              )}`}
            />
            <span className="text-xs capitalize text-neutral-600 dark:text-neutral-400">
              {tenant.locationStatus || 'active'}
            </span>
          </span>
        )}
      </td>

      {/* Products */}
      <td className="px-3 py-3 text-center align-middle">
        {!editing && (
          <span className="text-sm tabular-nums text-neutral-700 dark:text-neutral-300">
            {tenant._count?.items ?? 0}
          </span>
        )}
      </td>

      {/* Users */}
      <td className="px-3 py-3 text-center align-middle">
        {!editing && (
          <span className="text-sm tabular-nums text-neutral-700 dark:text-neutral-300">
            {tenant._count?.users ?? 0}
          </span>
        )}
      </td>

      {/* Actions */}
      <td className="px-3 py-3 text-right align-middle">
        {!editing && (
          <TenantActionsMenu
            tenant={tenant}
            canEdit={canEdit}
            canDelete={canDelete}
            canRename={canRename}
            onEditProfile={onEditProfile}
            onViewStorefront={onViewStorefront}
            onStatusChange={onStatusChange}
            onRename={() => setEditing(true)}
            onDelete={onDelete}
          />
        )}
      </td>
    </tr>
  );
}
