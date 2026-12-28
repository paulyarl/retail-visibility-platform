"use client";

import { useEffect, useMemo, useState } from "react";
import { computeStoreStatus, getTodaySpecialHours } from "@/lib/hours-utils";

interface HoursPreviewProps {
  tenantId: string;
  /** Effective timezone — from the editor's loaded hours or the tz picker. */
  timezone?: string;
  /** Draft periods from the editor (null until the editor has loaded). */
  periods?: any[] | null;
  /** Draft special-hour overrides from the calendar (null until loaded). */
  specials?: any[] | null;
}

/**
 * Live preview computed client-side from the editors' draft state via the
 * shared status engine — it reflects unsaved edits and doesn't depend on the
 * API's cached status verdict.
 */
export default function HoursPreview({ timezone, periods, specials }: HoursPreviewProps) {
  // 30s tick so the verdict moves with the clock, not just with edits
  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNowTick(n => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const loading = periods === null || periods === undefined;

  const hours = useMemo(() => ({
    timezone,
    periods: periods ?? [],
    special: (specials ?? []).map((o: any) => ({
      date: o.date, endDate: o.end_date, open: o.open, close: o.close, isClosed: o.isClosed, note: o.note,
    })),
  }), [timezone, periods, specials]);

  const status = useMemo(() => {
    void nowTick; // re-evaluate on the tick
    return loading ? null : computeStoreStatus(hours);
  }, [hours, loading, nowTick]);

  const hasAnyHours = (periods?.length ?? 0) > 0 || (specials?.length ?? 0) > 0;
  const specialHours = loading ? null : getTodaySpecialHours(hours);

  if (loading) {
    return (
      <div className="bg-tz-plate border-2 border-tz-ink shadow-[4px_4px_0_var(--color-tz-offset)] rounded-none">
        <div className="px-5 py-4 border-b border-tz-ink bg-tz-paper">
          <h3 className="text-base font-bold text-tz-ink">Live Preview</h3>
          <p className="text-xs text-tz-muted mt-0.5">Loading…</p>
        </div>
        <div className="p-5 text-sm text-tz-muted">Reading current schedule.</div>
      </div>
    );
  }

  if (!status || !hasAnyHours) {
    return (
      <div className="bg-tz-plate border-2 border-tz-ink shadow-[4px_4px_0_var(--color-tz-offset)] rounded-none">
        <div className="px-5 py-4 border-b border-tz-ink bg-tz-paper">
          <h3 className="text-base font-bold text-tz-ink">Live Preview</h3>
          <p className="text-xs text-tz-muted mt-0.5">No hours configured yet</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-tz-muted">Set your business hours to see how they&apos;ll appear to customers.</p>
        </div>
      </div>
    );
  }

  const statusType = status.status; // 'open' | 'closed' | 'opening-soon' | 'closing-soon'

  let dotColor = 'bg-tz-faint';
  let statusText = 'Unknown';
  let statusColor = 'text-tz-ink';
  let accentBar = 'border-l-tz-rule-strong';

  if (statusType === 'open') {
    dotColor = 'bg-green-600';
    statusText = 'Open';
    statusColor = 'text-green-700';
    accentBar = 'border-l-green-600';
  } else if (statusType === 'closed') {
    dotColor = 'bg-tz-accent';
    statusText = 'Closed';
    statusColor = 'text-tz-accent';
    accentBar = 'border-l-tz-accent';
  } else if (statusType === 'opening-soon') {
    dotColor = 'bg-yellow-500';
    statusText = 'Opening Soon';
    statusColor = 'text-tz-ink';
    accentBar = 'border-l-yellow-500';
  } else if (statusType === 'closing-soon') {
    dotColor = 'bg-orange-500';
    statusText = 'Closing Soon';
    statusColor = 'text-tz-accent';
    accentBar = 'border-l-orange-500';
  }

  return (
    <div className="bg-tz-plate border-2 border-tz-ink shadow-[4px_4px_0_var(--color-tz-offset)] rounded-none sticky top-6">
      <div className="px-5 py-4 border-b border-tz-ink bg-tz-paper flex items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-tz-ink">Live Preview</h3>
          <p className="text-xs text-tz-muted mt-0.5">Updates every 30 seconds</p>
        </div>
        <span className={`inline-block w-3 h-3 shrink-0 ${dotColor}`} aria-hidden="true" />
      </div>

      <div className="p-5 space-y-3">
        {/* Storefront Preview */}
        <div className={`bg-tz-paper-soft border border-tz-rule-mid border-l-[3px] ${accentBar} rounded-none p-3.5`}>
          <div className="text-xs font-medium text-tz-muted mb-1.5">Storefront</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-block w-2.5 h-2.5 shrink-0 ${dotColor}`} aria-hidden="true" />
            <span className={`text-sm font-semibold ${statusColor}`}>{statusText}</span>
            <span className="text-tz-faint" aria-hidden="true">·</span>
            <span className="text-sm text-tz-ink">{status.label}</span>
          </div>
        </div>

        {/* Dashboard Preview */}
        <div className={`bg-tz-paper-soft border border-tz-rule-mid border-l-[3px] ${accentBar} rounded-none p-3.5`}>
          <div className="text-xs font-medium text-tz-muted mb-1.5">Dashboard</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-block w-2.5 h-2.5 shrink-0 ${dotColor}`} aria-hidden="true" />
            <span className={`text-sm font-semibold ${statusColor}`}>{statusText}</span>
            <span className="text-tz-faint" aria-hidden="true">·</span>
            <span className="text-sm text-tz-ink">{status.label}</span>
          </div>
        </div>

        {/* Special Hours - Today & Upcoming */}
        {specialHours && specialHours.length > 0 && (() => {
          const todayHours = specialHours.filter(sh => sh.label === 'today');
          const upcomingHours = specialHours.filter(sh => sh.label === 'upcoming');

          const formatTime = (time24: string): string => {
            if (!time24) return "";
            const [h, m] = time24.split(":").map(Number);
            const period = h >= 12 ? "PM" : "AM";
            const hour12 = h % 12 || 12;
            return `${hour12}:${m.toString().padStart(2, "0")} ${period}`;
          };

          const formatDate = (dateStr: string): string => {
            const date = new Date(dateStr + 'T00:00:00');
            return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
          };

          // Multi-day span — "9:00 AM → Dec 28 at 6:00 PM" / "Closed through Dec 28".
          const spanText = (e: { date: string; end_date?: string | null; isClosed?: boolean; open?: string | null; close?: string | null }): string => {
            const end = e.end_date;
            if (!end || end <= e.date) {
              return e.isClosed ? 'Closed' : `${formatTime(e.open!)} to ${formatTime(e.close!)}`;
            }
            if (e.isClosed) return `Closed through ${formatDate(end)}`;
            return `${formatTime(e.open!)} → ${formatDate(end)} at ${formatTime(e.close!)}`;
          };

          return (
            <div className="pt-3 border-t border-tz-rule">
              <div className="text-xs font-medium text-tz-muted mb-2">Special Hours</div>
              <div className="divide-y divide-tz-rule border border-tz-rule-mid bg-tz-plate">
                {/* Today's Special Hours */}
                {todayHours.map((sh, idx) => (
                  <div key={`today-${idx}`} className="p-2.5 bg-tz-accent-soft/60 border-l-[3px] border-l-tz-accent">
                    <div className="flex justify-between items-baseline gap-2 text-sm">
                      <span className="font-medium text-tz-ink">Today</span>
                      <span className="font-mono text-xs tabular-nums text-tz-ink shrink-0">
                        {spanText(sh)}
                      </span>
                    </div>
                    {sh.note && (
                      <p className="text-xs text-tz-muted mt-0.5">{sh.note}</p>
                    )}
                  </div>
                ))}

                {/* Upcoming Special Hours */}
                {upcomingHours.map((sh, idx) => (
                  <div key={`upcoming-${idx}`} className="p-2.5 bg-tz-plate">
                    <div className="flex justify-between items-baseline gap-2 text-sm">
                      <span className="font-medium text-tz-ink">
                        {formatDate(sh.date)}
                        {sh.daysAway ? (
                          <span className="text-xs font-normal text-tz-muted ml-1">
                            (in {sh.daysAway} day{sh.daysAway > 1 ? 's' : ''})
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-xs tabular-nums text-tz-muted shrink-0">
                        {spanText(sh)}
                      </span>
                    </div>
                    {sh.note && (
                      <p className="text-xs text-tz-muted mt-0.5">{sh.note}</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Info Footer */}
      <div className="px-5 py-3 border-t border-tz-rule bg-tz-paper">
        <p className="text-xs text-tz-muted">
          <strong className="text-tz-ink">Tip:</strong> This is how your hours will appear to customers on your storefront and in your dashboard.
        </p>
      </div>
    </div>
  );
}
