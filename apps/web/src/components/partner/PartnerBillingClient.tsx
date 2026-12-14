'use client';

import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { usePartnerPortal } from './PartnerPortalShell';
import { clientLogger } from '@/lib/client-logger';
import { partnerErrorMessage } from '@/lib/partner-errors';

interface WholesaleLine {
  tenantId: string;
  tenantName: string | null;
  packageKey: string;
  wholesaleCents: number;
  pilot: boolean;
  prorateDays: number | null;
  status: string;
}

interface WholesaleInvoice {
  period: string;
  status: string;
  netTerms: string;
  currency: string;
  totalCents: number;
  lines: WholesaleLine[];
}

interface RevshareLine {
  tenantId: string;
  tenantName: string | null;
  retailCents: number;
  sharePct: number;
  payoutCents: number;
  status: string;
}

interface RevsharePayout {
  period: string;
  status: string;
  currency: string;
  totalRetailCents: number;
  totalPayoutCents: number;
  lines: RevshareLine[];
}

const fmt = (cents: number, currency = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(cents / 100);

/** Last N closed months (YYYY-MM) — the current month isn't accrued until the 1st-of-month job runs. */
function recentPeriods(n = 6): string[] {
  const out: string[] = [];
  const d = new Date();
  d.setUTCDate(1);
  for (let i = 0; i < n; i++) {
    d.setUTCMonth(d.getUTCMonth() - 1);
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}

function statusBadge(status: string) {
  const cls =
    status === 'paid' ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
    : status === 'invoiced' || status === 'payable' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300'
    : status === 'accrued' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
  return <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium capitalize ${cls}`}>{status}</span>;
}

export default function PartnerBillingClient() {
  const { organization } = usePartnerPortal();
  const agencyBilled = organization.billingMode === 'agency_billed';
  const periods = useMemo(() => recentPeriods(6), []);
  const [period, setPeriod] = useState(periods[0]);
  const [invoice, setInvoice] = useState<WholesaleInvoice | null>(null);
  const [payout, setPayout] = useState<RevsharePayout | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      setInvoice(null);
      setPayout(null);
      const kind = agencyBilled ? 'invoice' : 'payout';
      try {
        const res = await fetch(`/api/partner/${organization.id}/billing/${kind}/${period}`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        const body = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok) {
          setError(partnerErrorMessage(body?.error, res.status));
          return;
        }
        if (agencyBilled) setInvoice(body.invoice);
        else setPayout(body.payout);
      } catch (err) {
        clientLogger.error('[PartnerPortal] billing render failed', { detail: err });
        if (!cancelled) setError('Failed to load billing data');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [organization.id, period, agencyBilled]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3 flex-wrap">
        <label htmlFor="partner-period" className="text-sm text-gray-600 dark:text-gray-300">Period</label>
        <select
          id="partner-period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="h-9 px-3 text-sm rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800"
        >
          {periods.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <span className="text-sm text-gray-400">
          {agencyBilled ? 'Wholesale invoice — net-30, paid out of band' : 'Revenue share payout — paid to your agency monthly'}
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-gray-400" aria-label="Loading billing" />
        </div>
      ) : error ? (
        <div className="vs-org-panel p-6 text-center text-sm text-red-600 dark:text-red-400">{error}</div>
      ) : agencyBilled && invoice ? (
        <div className="vs-org-panel p-0">
          <div className="vs-org-panel__head px-5">
            <span className="vs-org-panel__title">Wholesale invoice — {invoice.period}</span>
            <span className="ml-auto flex items-center gap-3">
              {statusBadge(invoice.status)}
              <span className="text-sm font-semibold">{fmt(invoice.totalCents, invoice.currency)}</span>
            </span>
          </div>
          {invoice.lines.length === 0 ? (
            <div className="text-center py-12 px-5">
              <p className="text-gray-500 dark:text-gray-400">No accruals for {invoice.period}.</p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">Lines accrue on the first of each month.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="vs-org-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Package</th>
                    <th className="text-right">Wholesale</th>
                    <th>Status</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((l) => (
                    <tr key={`${l.tenantId}-${l.packageKey}`}>
                      <td className="font-medium">{l.tenantName || l.tenantId}</td>
                      <td className="text-sm">{l.packageKey}</td>
                      <td className="text-right">{l.pilot ? fmt(0, invoice.currency) : fmt(l.wholesaleCents, invoice.currency)}</td>
                      <td>{statusBadge(l.status)}</td>
                      <td className="text-xs text-gray-400">
                        {l.pilot ? 'Pilot — comped' : l.prorateDays != null ? `Prorated ${l.prorateDays}d` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : payout ? (
        <div className="vs-org-panel p-0">
          <div className="vs-org-panel__head px-5">
            <span className="vs-org-panel__title">Revenue share payout — {payout.period}</span>
            <span className="ml-auto flex items-center gap-3">
              {statusBadge(payout.status)}
              <span className="text-sm font-semibold">{fmt(payout.totalPayoutCents, payout.currency)}</span>
            </span>
          </div>
          {payout.lines.length === 0 ? (
            <div className="text-center py-12 px-5">
              <p className="text-gray-500 dark:text-gray-400">No client payments accrued for {payout.period}.</p>
              <p className="text-sm text-gray-400 dark:text-gray-500 mt-1">Shares accrue from client payments on the first of each month.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="vs-org-table">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th className="text-right">Client payment</th>
                    <th className="text-right">Share</th>
                    <th className="text-right">Payout</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payout.lines.map((l, i) => (
                    <tr key={`${l.tenantId}-${i}`}>
                      <td className="font-medium">{l.tenantName || l.tenantId}</td>
                      <td className="text-right">{fmt(l.retailCents, payout.currency)}</td>
                      <td className="text-right">{l.sharePct}%</td>
                      <td className="text-right">{fmt(l.payoutCents, payout.currency)}</td>
                      <td>{statusBadge(l.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
