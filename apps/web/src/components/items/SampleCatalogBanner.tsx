'use client';

/**
 * SampleCatalogBanner — state indicator while template sample items remain
 * in the catalog (TENANT_PACKAGE_TEMPLATE_SPEC §6). Renders only when the
 * tenant has TEMPLATE_DEMO rows: the sample shelf is scaffolding that the
 * merchant clears (replace) or claims (convert-all) once real inventory is
 * in. Not dismissible — it disappears when the samples do.
 */

import { useCallback, useEffect, useState } from 'react';
import { Package, Trash2, CheckCheck } from 'lucide-react';
import { sampleCatalogService } from '@/services/SampleCatalogService';

export default function SampleCatalogBanner({ tenantId }: { tenantId: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<'replace' | 'convert' | null>(null);

  const refresh = useCallback(async () => {
    const status = await sampleCatalogService.getStatus(tenantId).catch(() => null);
    setRemaining(status?.demo_items_remaining ?? null);
  }, [tenantId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!remaining) return null;

  const run = async (action: 'replace' | 'convert') => {
    setBusy(true);
    try {
      if (action === 'replace') {
        await sampleCatalogService.replace(tenantId);
      } else {
        await sampleCatalogService.convertAll(tenantId);
      }
      setConfirming(null);
      await refresh();
      // Item list itself is owned by other caches — simplest correct refresh.
      window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-900/20 px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <Package className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div className="flex-1 text-xs text-sky-800 dark:text-sky-200">
          <p>
            <span className="font-semibold">Sample shelf</span>
            {` — ${remaining} labeled sample product${remaining === 1 ? '' : 's'} show how your
            store looks. They never sync to your POS. Remove them once your real products are
            in, or keep them as your own.`}
          </p>
          {confirming === 'replace' ? (
            <div className="mt-2 flex items-center gap-2">
              <span className="font-medium">Remove all {remaining} samples?</span>
              <button
                onClick={() => void run('replace')}
                disabled={busy}
                className="px-2 py-1 rounded bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {busy ? 'Removing…' : 'Remove'}
              </button>
              <button
                onClick={() => setConfirming(null)}
                className="px-2 py-1 text-xs underline"
              >
                Cancel
              </button>
            </div>
          ) : confirming === 'convert' ? (
            <div className="mt-2 flex items-center gap-2">
              <span className="font-medium">Keep all {remaining} as your products?</span>
              <button
                onClick={() => void run('convert')}
                disabled={busy}
                className="px-2 py-1 rounded bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 disabled:opacity-50"
              >
                {busy ? 'Keeping…' : 'Keep them'}
              </button>
              <button
                onClick={() => setConfirming(null)}
                className="px-2 py-1 text-xs underline"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-2">
              <button
                onClick={() => setConfirming('replace')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400 dark:border-sky-600 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/40"
              >
                <Trash2 className="w-3 h-3" /> Remove samples
              </button>
              <button
                onClick={() => setConfirming('convert')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-sky-400 dark:border-sky-600 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-900/40"
              >
                <CheckCheck className="w-3 h-3" /> Keep as my products
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
