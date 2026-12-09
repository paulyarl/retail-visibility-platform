'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import { MarketingOpsNavShell } from '@/components/marketing-ops/MarketingOpsPageShell';
import directoryPresenceAdminService, {
  type DirectoryAnnounceQueueRow,
} from '@/services/DirectoryPresenceAdminService';
import AnnounceQueueTable from './AnnounceQueueTable';
import ProspectTouchLogModal from '@/components/marketing-ops/ProspectTouchLogModal';
import SendAnnounceEmailModal from '@/components/marketing-ops/SendAnnounceEmailModal';
import SeedOutreachHistoryModal from '@/components/marketing-ops/SeedOutreachHistoryModal';
import { ArrowLeft, Clock, List, RefreshCw } from 'lucide-react';

export const dynamic = 'force-dynamic';

function AnnounceQueueContent() {
  const [rows, setRows] = useState<DirectoryAnnounceQueueRow[]>([]);
  const [queueState, setQueueState] = useState<'pending' | 'announced' | 'all'>('pending');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [marketFilter, setMarketFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busySeedId, setBusySeedId] = useState<string | null>(null);
  const [logRow, setLogRow] = useState<DirectoryAnnounceQueueRow | null>(null);
  const [emailRow, setEmailRow] = useState<DirectoryAnnounceQueueRow | null>(null);
  const [historyRow, setHistoryRow] = useState<DirectoryAnnounceQueueRow | null>(null);

  const fetchQueue = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setRows(await directoryPresenceAdminService.listAnnounceQueue({ state: queueState }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the announce queue');
    } finally {
      setLoading(false);
    }
  }, [queueState]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const categories = useMemo(
    () =>
      Array.from(new Set(rows.map((r) => r.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [rows],
  );

  const markets = useMemo(
    () =>
      Array.from(
        new Set(
          rows
            .map((r) => (r.city && r.state ? `${r.city}, ${r.state}` : r.city || r.state || ''))
            .filter(Boolean),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [rows],
  );

  const filteredRows = useMemo(
    () =>
      rows.filter((r) => {
        if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
        const market = r.city && r.state ? `${r.city}, ${r.state}` : r.city || r.state || '';
        if (marketFilter !== 'all' && market !== marketFilter) return false;
        return true;
      }),
    [rows, categoryFilter, marketFilter],
  );

  const isFiltered = categoryFilter !== 'all' || marketFilter !== 'all';

  const handleMarkAnnounced = async (row: DirectoryAnnounceQueueRow) => {
    setBusySeedId(row.seedId);
    setError(null);
    setSuccess(null);
    try {
      const channel =
        row.channel === 'call' || row.channel === 'email' ? row.channel : undefined;
      const result = await directoryPresenceAdminService.markAnnounceDelivered(row.seedId, {
        channel,
      });
      if (!result.delivered) {
        setError(
          result.reason === 'already_delivered'
            ? 'This seed was already marked announced.'
            : 'Could not mark the announce delivered.',
        );
      } else {
        setSuccess(`${row.businessName || 'Seed'} marked announced.`);
      }
      await fetchQueue();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark the announce delivered');
    } finally {
      setBusySeedId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Announce queue"
        description="Published seeds that have not been announced yet, oldest first. Marking a seed announced records the delivery marker the cascade reads."
        icon={<Clock className="w-6 h-6" />}
        actions={
          <Link
            href="/settings/admin/directory/presence-seeds"
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to seeds
          </Link>
        }
      />

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          {success}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-100 p-0.5 text-xs font-medium dark:border-neutral-700 dark:bg-neutral-800">
            {(
              [
                { id: 'pending', label: 'Awaiting announce' },
                { id: 'announced', label: 'Announced' },
                { id: 'all', label: 'All' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueState(tab.id)}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  queueState === tab.id
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-neutral-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-200"
          >
            <option value="all">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by market"
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-200"
          >
            <option value="all">All markets</option>
            {markets.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          {isFiltered && (
            <button
              type="button"
              onClick={() => {
                setCategoryFilter('all');
                setMarketFilter('all');
              }}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Clear filters
            </button>
          )}
          <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
            <List className="w-4 h-4" />
            {loading
              ? 'Loading…'
              : `${filteredRows.length}${isFiltered ? ` of ${rows.length}` : ''} ${
                  queueState === 'pending'
                    ? 'awaiting announce'
                    : queueState === 'announced'
                      ? 'announced'
                      : 'total'
                }`}
          </p>
        </div>
        <button
          type="button"
          onClick={fetchQueue}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="rounded-lg border border-gray-200 bg-white p-8 text-center text-sm text-gray-500 dark:border-neutral-700 dark:bg-neutral-800 dark:text-gray-400">
          Loading the announce queue…
        </div>
      ) : (
        <AnnounceQueueTable
          rows={filteredRows}
          busySeedId={busySeedId}
          onMarkAnnounced={handleMarkAnnounced}
          onLogAnnounce={(row) => setLogRow(row)}
          onSendEmail={(row) => setEmailRow(row)}
          onViewHistory={(row) => setHistoryRow(row)}
        />
      )}

      {historyRow && (
        <SeedOutreachHistoryModal
          row={historyRow}
          onClose={() => setHistoryRow(null)}
          onFollowUpEmail={(r) => {
            setHistoryRow(null);
            setEmailRow(r);
          }}
          onLogTouch={(r) => {
            setHistoryRow(null);
            setLogRow(r);
          }}
        />
      )}

      {emailRow && (
        <SendAnnounceEmailModal
          row={emailRow}
          onClose={() => setEmailRow(null)}
          onSent={async (to) => {
            const name = emailRow.businessName || 'Seed';
            setEmailRow(null);
            setSuccess(`Announce email sent to ${to} for ${name}.`);
            await fetchQueue();
          }}
        />
      )}

      {logRow && (
        <ProspectTouchLogModal
          entry={{
            id: logRow.seedId,
            business_name: logRow.businessName,
            title: null,
            business_snapshot: {
              verified_nap: {
                phone: logRow.ownerPhone || logRow.listingPhone,
                email: logRow.ownerEmail || logRow.listingEmail,
              },
            },
          }}
          seedId={logRow.seedId}
          onClose={() => setLogRow(null)}
          onLogged={async () => {
            setLogRow(null);
            await fetchQueue();
          }}
        />
      )}
    </div>
  );
}

export default function AnnounceQueuePage() {
  return (
    <MarketingOpsNavShell>
      <AnnounceQueueContent />
    </MarketingOpsNavShell>
  );
}
