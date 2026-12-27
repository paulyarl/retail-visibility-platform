'use client';

import { useState } from 'react';
import {
  Building2,
  Network,
  Package,
  Users,
  Calendar,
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

function formatRelativeDate(dateStr?: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  return `${Math.floor(diffDays / 365)}y ago`;
}

interface TenantCardV2Props {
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

export function TenantCardV2({
  tenant,
  index,
  canEdit = false,
  canDelete = false,
  canRename = false,
  onSelect,
  onViewItems,
  onEditProfile,
  onViewStorefront,
  onStatusChange,
  onRename,
  onDelete,
}: TenantCardV2Props) {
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
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm transition-colors hover:border-blue-300 dark:border-neutral-800 dark:bg-neutral-900 dark:hover:border-blue-700">
      {/* Header zone */}
      <div
        className={`relative overflow-hidden border-b border-neutral-200 dark:border-neutral-800 ${
          tenant.tenantLogo
            ? 'h-24 bg-neutral-100 dark:bg-neutral-800'
            : 'h-12 bg-neutral-50 dark:bg-neutral-800/50'
        }`}
      >
        {tenant.tenantLogo ? (
          <img
            src={tenant.tenantLogo}
            alt={tenant.name}
            className="h-full w-full object-cover"
            loading={index === 0 ? 'eager' : 'lazy'}
          />
        ) : (
          !tenant.organization && (
            <div className="flex h-full items-center px-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-200 bg-white dark:border-neutral-700 dark:bg-neutral-800">
                <Building2 className="w-4 h-4 text-neutral-400 dark:text-neutral-500" />
              </div>
            </div>
          )
        )}
        {tenant.organization && (
          <NextLink
            href={`/t/${tenant.id}/settings/organization`}
            target="_blank"
            className="absolute left-2 top-2 inline-flex max-w-[calc(100%-2rem)] items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2 py-1 text-xs font-medium text-cyan-700 transition-colors hover:bg-cyan-50 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-neutral-700 dark:bg-neutral-900 dark:text-cyan-300"
          >
            <Network className="w-3 h-3 shrink-0" />
            <span className="truncate">{tenant.organization.name}</span>
          </NextLink>
        )}
        <span
          className={`absolute right-2 top-2 h-2.5 w-2.5 rounded-full ${getStatusDotClass(
            tenant.locationStatus || tenant.subscriptionStatus || 'active',
          )} ring-2 ring-white dark:ring-neutral-900`}
        />
      </div>

      {/* Body */}
      <div className="space-y-2 p-4">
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
              className="h-9 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-2 text-sm text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-100"
            />
            <button
              type="button"
              onClick={save}
              disabled={saving}
              aria-label="Save location name"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-green-600 transition-colors hover:bg-green-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-green-100 disabled:opacity-50 dark:hover:bg-green-900/20"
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-neutral-200 dark:hover:bg-neutral-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            <button
              type="button"
              onClick={onSelect}
              className="line-clamp-2 w-full break-words rounded text-left transition-colors hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:text-blue-800 dark:hover:text-blue-400"
            >
              {tenant.name}
            </button>
          </h3>
        )}
        {!editing && tenantLocationLabel(tenant) && (
          <p className="truncate text-xs text-neutral-400 dark:text-neutral-500">
            {tenantLocationLabel(tenant)}
          </p>
        )}

        {/* Tier badge */}
        {!editing && (
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${getTierBadgeClass(
              tierKey,
            )}`}
          >
            {formatTierDisplay(tierKey)}
          </span>
        )}

        {/* Subscription status badge (non-active) */}
        {tenant.subscriptionStatus &&
          tenant.subscriptionStatus !== 'active' &&
          !editing && (
            <span className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300">
              {tenant.subscriptionStatus
                .replace('_', ' ')
                .replace(/\b\w/g, (l) => l.toUpperCase())}
            </span>
          )}

        {/* Unclaimed directory seed badge */}
        {tenant.seedStatus && tenant.seedStatus !== 'claimed' && !editing && (
          <span
            title={`Unclaimed directory seed (${tenant.seedStatus}) — claim converts it into a member location`}
            className="inline-block px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400"
          >
            seed {tenant.seedStatus}
          </span>
        )}

        {/* Stats */}
        {!editing && (
          <div className="flex items-center gap-3 text-sm text-neutral-500 dark:text-neutral-400">
            <span className="flex items-center gap-1">
              <Package className="w-3.5 h-3.5" />
              <span className="tabular-nums">{tenant._count?.items ?? 0}</span> products
            </span>
            <span className="flex items-center gap-1">
              <Users className="w-3.5 h-3.5" />
              <span className="tabular-nums">{tenant._count?.users ?? 0}</span> users
            </span>
          </div>
        )}

        {/* Created date */}
        {tenant.createdAt && !editing && (
          <span className="flex items-center gap-1 text-xs text-neutral-400 dark:text-neutral-500">
            <Calendar className="w-3 h-3" />
            {formatRelativeDate(tenant.createdAt)}
          </span>
        )}
      </div>

      {/* Actions */}
      {!editing && (
        <div className="flex items-center gap-2 border-t border-neutral-100 px-4 py-3 dark:border-neutral-800">
          <button
            type="button"
            onClick={onViewItems}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-800"
          >
            <Package className="w-4 h-4" />
            View Inventory
          </button>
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
        </div>
      )}
    </div>
  );
}
