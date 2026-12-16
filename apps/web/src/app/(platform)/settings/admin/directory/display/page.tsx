'use client';

/**
 * Directory Card Display Admin Page
 *
 * Platform toggles for what public directory store cards show. Backed by
 * platform_feature_flags_list — writes upsert via
 * /api/admin/platform-flags/:flag; public surfaces read via
 * /api/platform-flags/:flag.
 */

import { useState, useEffect } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import { adminPlatformFlagsService } from '@/services/AdminPlatformFlagsService';
import { UNCLAIMED_BADGE_FLAG } from '@/components/directory/ListingClaimBadge';
import { clientLogger } from '@/lib/client-logger';

export const dynamic = 'force-dynamic';

interface DisplayToggle {
  flag: string;
  title: string;
  description: string;
}

const DISPLAY_TOGGLES: DisplayToggle[] = [
  {
    flag: UNCLAIMED_BADGE_FLAG,
    title: 'Show "Unclaimed" badge on store cards',
    description:
      'When off, seed listings show no claim-state chip on directory cards — only the green "Claimed" badge appears on claimed tenants. Default is off (silenced).',
  },
];

export default function DirectoryDisplayPage() {
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [savingFlag, setSavingFlag] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const fetchFlags = async () => {
      try {
        const rows = await adminPlatformFlagsService.getPlatformFlags();
        const map: Record<string, boolean> = {};
        for (const row of rows || []) {
          map[row.flag] = row.enabled === true;
        }
        setFlags(map);
      } catch (err) {
        clientLogger.error('Failed to load platform flags:', { detail: err });
      } finally {
        setLoading(false);
      }
    };
    fetchFlags();
  }, []);

  const handleToggle = async (toggle: DisplayToggle, enabled: boolean) => {
    setSavingFlag(toggle.flag);
    setMessage(null);
    const saved = await adminPlatformFlagsService.updatePlatformFlag(
      toggle.flag,
      { enabled, description: toggle.title },
    );
    setSavingFlag(null);
    if (saved) {
      setFlags((prev) => ({ ...prev, [toggle.flag]: enabled }));
      setMessage({ type: 'success', text: `${toggle.title} — ${enabled ? 'enabled' : 'disabled'}.` });
    } else {
      setMessage({ type: 'error', text: 'Failed to save. Please try again.' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <PageHeader
        title="Directory Card Display"
        description="Control which badges and chips appear on public directory store cards. Platform-wide settings."
        actions={
          <Link
            href="/settings/admin/directory"
            className="px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md hover:bg-gray-50 dark:hover:bg-gray-700"
          >
            ← Directory Panel
          </Link>
        }
      />

      <div className="mt-8 space-y-4">
        {DISPLAY_TOGGLES.map((toggle) => {
          const enabled = flags[toggle.flag] === true;
          const saving = savingFlag === toggle.flag;
          return (
            <div
              key={toggle.flag}
              className="bg-white dark:bg-gray-800 rounded-xl shadow border border-gray-200 dark:border-gray-700 p-6 flex items-start justify-between gap-6"
            >
              <div>
                <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                  {toggle.title}
                </h3>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                  {toggle.description}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={toggle.title}
                disabled={loading || saving}
                onClick={() => handleToggle(toggle, !enabled)}
                className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                  enabled ? 'bg-blue-600' : 'bg-gray-300 dark:bg-gray-600'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {message && (
        <p
          className={`mt-4 text-sm font-medium ${
            message.type === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {message.text}
        </p>
      )}

      <div className="mt-8 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          These toggles are platform-wide and take effect on the next page load
          (public flag reads are cached ~15 minutes). Off means the element is
          hidden for every visitor.
        </p>
      </div>
    </div>
  );
}
