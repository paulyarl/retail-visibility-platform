"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { getUpcomingOccasions } from '@/lib/hours-utils';
import { useStoreStatus } from '@/hooks/useStoreStatus';
import { HoursStatusBadge } from '@/components/storefront/HoursStatusBadge';
import { HoursStatusMessage } from '@/components/storefront/HoursStatusMessage';
import { resolveStatusVisual, STATUS_ROW_TONES, type HoursStatusData } from '@/lib/store-status';

interface BusinessHoursCollapsibleProps {
  businessHours?: any;
  isRetailStore?: boolean;
  /** Tighter rows with single-line times — for narrow sidebar columns. */
  compact?: boolean;
  /**
   * Resolved open/closed status (e.g. a parent's `hoursStatus`) — renders the
   * same badge + message line as the store cards. When omitted and `tenantId`
   * is provided, status is fetched via useStoreStatus (public scope; the
   * service dedupes against the card's own fetch). Pass `null` explicitly to
   * suppress fetching for a tenant known to have no status.
   */
  status?: HoursStatusData | null;
  /** Tenant id for the live status fetch when `status` is not provided. */
  tenantId?: string;
  /** Animate the status badge — mirrors each surface's showsAnimatedHours flag. */
  statusAnimated?: boolean;
  /** Start with the weekly grid open. /place seeds pass false — the header
   *  already carries today's summary + status, so the week stays an expand
   *  (PLACE_ENTRY_PAGE_COHESION_SPEC P1-5). */
  defaultExpanded?: boolean;
}

function formatTime(time24: string): string {
  if (!time24) return "";
  const [h, m] = time24.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 || 12;
  const mmStr = m.toString().padStart(2, "0");
  return `${hour12}:${mmStr} ${period}`;
}

function getTimezoneLabel(timezone?: string): string {
  if (!timezone) return "";
  try {
    const tzAbbrev = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'short'
    }).formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value;
    return tzAbbrev || timezone;
  } catch (e) {
    return timezone;
  }
}

export default function BusinessHoursCollapsible({
  businessHours,
  isRetailStore = true,
  compact = false,
  status,
  tenantId,
  statusAnimated = true,
  defaultExpanded = true
}: BusinessHoursCollapsibleProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  // Fetch only when the caller didn't hand us a resolved status.
  const { status: fetchedStatus } = useStoreStatus(status === undefined ? tenantId : undefined, true);
  const hoursStatus = status !== undefined ? status : fetchedStatus;
  // Today row echoes the resolved status color (red closed, orange closing,
  // occasion hue for holidays); blue is the neutral default.
  const statusColor = resolveStatusVisual(hoursStatus)?.config.color;
  const todayTone = STATUS_ROW_TONES[statusColor ?? ''] ?? STATUS_ROW_TONES.blue;
  const tz = businessHours?.timezone;
  const tzLabel = getTimezoneLabel(tz);

  if (!businessHours) return null;

  // "Today" is the store's today, not the visitor's — resolve the weekday in
  // the business's timezone so an out-of-tz visitor sees the right row lit.
  const todayDayName = (() => {
    try {
      return new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: tz || undefined });
    } catch {
      return new Date().toLocaleDateString('en-US', { weekday: 'long' });
    }
  })();

  // The chip is a today-glance — today's window in short form. Special hours
  // covering today (closures, spans, occasions) win over the weekly grid.
  const shortTime = (t?: string | null): string => (t ? formatTime(t).replace(':00 ', ' ') : '');
  const todaySummary = (() => {
    const { today } = getUpcomingOccasions(businessHours);
    if (today.length > 0) {
      const open = today.filter(e => !e.isClosed);
      if (open.length === 0) return 'Closed today';
      return `Today ${open.map(e =>
        e.end_date && e.end_date > e.date
          ? `thru ${new Date(e.end_date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
          : `${shortTime(e.open)} – ${shortTime(e.close)}`
      ).join(', ')}`;
    }
    const slots: { open: string; close: string }[] =
      businessHours?.periods && Array.isArray(businessHours.periods)
        ? businessHours.periods.filter((p: any) => p.day === todayDayName.toUpperCase())
        : (businessHours?.[todayDayName] ? [businessHours[todayDayName]] : []);
    return slots.length > 0
      ? `Today ${slots.map(s => `${shortTime(s.open)} – ${shortTime(s.close)}`).join(', ')}`
      : 'Closed today';
  })();

  return (
    <div className={`bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700 overflow-hidden ${compact ? '' : 'mb-5'}`}>
      {/* Collapsible Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between gap-3 p-4 hover:bg-neutral-50 dark:hover:bg-neutral-700/50 transition-colors"
      >
        <div className="flex flex-col items-start gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h2 className="text-lg font-semibold text-neutral-900 dark:text-white">
              Store Hours
            </h2>
            <HoursStatusBadge status={hoursStatus} animate={statusAnimated} />
            <span className={`text-sm px-3 py-1 rounded-full ${todayTone.chip}`} title="Today's hours">
              {todaySummary}
            </span>
            {tzLabel && (
              <span
                className="text-xs px-2 py-1 rounded-full border border-neutral-300 dark:border-neutral-600 text-neutral-600 dark:text-neutral-300 font-medium whitespace-nowrap"
                title={`All times shown in the business's local timezone (${tz || tzLabel})`}
              >
                {tzLabel}
              </span>
            )}
          </div>
          <HoursStatusMessage status={hoursStatus} />
        </div>
        {isExpanded ? (
          <ChevronUp className="w-5 h-5 flex-shrink-0 text-neutral-500 dark:text-neutral-400" />
        ) : (
          <ChevronDown className="w-5 h-5 flex-shrink-0 text-neutral-500 dark:text-neutral-400" />
        )}
      </button>

      {/* Collapsible Content */}
      {isExpanded && isRetailStore && (
        <div className={`border-t-2 border-neutral-900 dark:border-neutral-400 ${compact ? 'px-3 pb-3' : 'px-4 pb-4'}`}>
          <div className={`bg-white dark:bg-neutral-800 rounded-lg border border-neutral-200 dark:border-neutral-700 ${compact ? 'p-3' : 'p-6'}`}>
            <div className={`grid grid-cols-1 ${compact ? 'gap-2' : 'gap-3'}`}>
              {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => {
                const isToday = todayDayName === day;
                const dayAbbr = day.slice(0, 3);

                // Check if we have periods format (multiple periods per day)
                const hasPeriodsFormat = businessHours?.periods && Array.isArray(businessHours.periods);
                let timeSlots: { open: string; close: string }[] = [];
                let hasHours = false;

                if (hasPeriodsFormat) {
                  // New format: periods array
                  const dayUpper = day.toUpperCase();
                  const dayPeriods = businessHours.periods.filter((p: any) => p.day === dayUpper);
                  hasHours = dayPeriods.length > 0;
                  if (hasHours) {
                    timeSlots = dayPeriods.map((period: any) => ({
                      open: shortTime(period.open),
                      close: shortTime(period.close),
                    }));
                  }
                } else {
                  // Old format: single period per day
                  const dayHours = businessHours?.[day];
                  hasHours = !!dayHours;
                  if (hasHours) {
                    timeSlots = [{
                      open: shortTime(dayHours.open),
                      close: shortTime(dayHours.close),
                    }];
                  }
                }

                return (
                  <div
                    key={day}
                    className={`flex flex-wrap items-start justify-between rounded-lg border gap-4 ${compact ? 'p-2.5' : 'p-4'} ${
                      isToday
                        ? todayTone.box
                        : 'bg-neutral-50 dark:bg-neutral-800/50 border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 flex-shrink-0">
                      <span className={`font-semibold text-sm ${isToday ? todayTone.day : 'text-neutral-900 dark:text-neutral-100'} min-w-[40px]`}>
                        {dayAbbr}
                      </span>
                      {isToday && <span className={`text-xs px-2 py-1 rounded-full font-medium whitespace-nowrap ${todayTone.chip}`}>Today</span>}
                    </div>
                    <div className={`font-medium flex-shrink-0 text-right text-sm ${
                      isToday
                        ? todayTone.time
                        : hasHours ? 'text-neutral-700 dark:text-neutral-300' : 'text-neutral-500 dark:text-neutral-400'
                    }`}>
                      {hasHours ? (
                        <span className="whitespace-nowrap">
                          {timeSlots.map(slot => `${slot.open} – ${slot.close}`).join(', ')}
                        </span>
                      ) : (
                        <span>Closed</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Special Hours - Today & Upcoming (occasion-grouped) */}
            {(() => {
              const { today: todayHours, groups } = getUpcomingOccasions(businessHours);
              if (todayHours.length === 0 && groups.length === 0) return null;

              const formatTime = (time24: string): string => {
                if (!time24) return "";
                const [h, m] = time24.split(":").map(Number);
                const period = h >= 12 ? "PM" : "AM";
                const hour12 = h % 12 || 12;
                const mmStr = m.toString().padStart(2, "0");
                
                // Add timezone abbreviation if timezone is available
                if (businessHours?.timezone) {
                  try {
                    const tzAbbrev = new Intl.DateTimeFormat('en-US', { 
                      timeZone: businessHours.timezone, 
                      timeZoneName: 'short' 
                    }).formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value;
                    return `${hour12}:${mmStr} ${period} ${tzAbbrev || businessHours.timezone}`;
                  } catch (e) {
                    // Fallback to timezone string if abbreviation fails
                    return `${hour12}:${mmStr} ${period} ${businessHours.timezone}`;
                  }
                }
                
                return `${hour12}:${mmStr} ${period}`;
              };

              const formatDate = (dateStr: string): string => {
                const date = new Date(dateStr + 'T00:00:00');
                return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
              };

              // A row whose end_date exceeds its date is a continuous span —
              // "9:00 AM → Dec 28 at 6:00 PM" for open runs, "Closed through
              // Dec 28" for multi-day closures.
              const spanText = (e: { date: string; end_date?: string | null; isClosed?: boolean; open?: string | null; close?: string | null }): string => {
                const end = e.end_date;
                if (!end || end <= e.date) {
                  return e.isClosed ? 'Closed' : `${formatTime(e.open!)} - ${formatTime(e.close!)}`;
                }
                if (e.isClosed) return `Closed through ${formatDate(end)}`;
                return `${formatTime(e.open!)} → ${formatDate(end)} at ${formatTime(e.close!)}`;
              };

              return (
                <div className="mt-6 pt-6 border-t border-neutral-200 dark:border-neutral-700">
                  <h3 className="text-lg font-semibold text-neutral-900 dark:text-white mb-4 flex items-center gap-2">
                    <svg className="h-5 w-5 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
                    </svg>
                    Special Hours
                  </h3>
                  <div className="space-y-3">
                    {/* Today's Special Hours */}
                    {todayHours.map((sh, idx) => (
                      <div key={`today-${sh.date}-${idx}`} className="flex flex-col gap-2 p-4 bg-amber-50 dark:bg-amber-900/20 rounded-lg border border-amber-200 dark:border-amber-800">
                        <div className="flex justify-between items-start">
                          <span className="font-medium text-amber-900 dark:text-amber-100 flex-shrink-0">Today</span>
                          <span className="text-amber-800 dark:text-amber-200 whitespace-nowrap">
                            {spanText(sh)}
                          </span>
                        </div>
                        {sh.note && (
                          <span className="text-sm text-amber-700 dark:text-amber-300 italic">{sh.note}</span>
                        )}
                      </div>
                    ))}

                    {/* Upcoming — grouped by occasion */}
                    {groups.map((g, gi) => {
                      const periodsFor = (d: typeof g.dates[number]) =>
                        d.entries.map(e => spanText(e)).join(', ');
                      const noteFor = (d: typeof g.dates[number]) =>
                        d.entries.find(e => e.note)?.note;

                      if (g.label === null) {
                        // Ungrouped one-off rows keep the per-date card look
                        const d = g.dates[0];
                        return (
                          <div key={`one-${gi}`} className="flex flex-col gap-2 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                            <div className="flex justify-between items-start">
                              <span className="font-medium text-blue-900 dark:text-blue-100 flex-shrink-0">{formatDate(d.date)}</span>
                              <span className="text-blue-800 dark:text-blue-200 whitespace-nowrap">{periodsFor(d)}</span>
                            </div>
                            {noteFor(d) && <span className="text-sm text-blue-700 dark:text-blue-300 italic">{noteFor(d)}</span>}
                          </div>
                        );
                      }

                      // Occasion block — Kloudz-style "Holiday hours: Dec 24–25, Dec 31, Jan 1"
                      return (
                        <div key={`occ-${gi}`} className="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
                          <div className="font-medium text-blue-900 dark:text-blue-100 mb-2">{g.label}</div>
                          <div className="space-y-1.5">
                            {g.dates.map(d => (
                              <div key={d.date} className="flex justify-between items-start gap-3">
                                <span className="text-blue-800 dark:text-blue-200 flex-shrink-0">{formatDate(d.date)}</span>
                                <span className="text-blue-800 dark:text-blue-200 text-right">{periodsFor(d)}</span>
                              </div>
                            ))}
                          </div>
                          {g.dates.map(noteFor).find(Boolean) && (
                            <span className="text-sm text-blue-700 dark:text-blue-300 italic">{g.dates.map(noteFor).find(Boolean)}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
