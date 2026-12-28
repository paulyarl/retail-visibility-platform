"use client";
import React, { useEffect, useState, useRef } from "react";
import TimeInput from "./TimeInput";
import GoogleHoursPaste from "@/components/business-hours/GoogleHoursPaste";
import { DAYS, type DayHours } from "@/lib/business-hours";
import { computeStoreStatus } from "@/lib/hours-utils";
import { tenantManagementService } from "@/services/TenantManagementService";
import { platformHomeService } from "@/services/PlatformHomeSingletonService";
import { clientLogger } from '@/lib/client-logger';

type Period = { day: string; open: string; close: string };
type SpecialHour = { date: string; end_date?: string | null; isClosed: boolean; open?: string; close?: string; note?: string };

// Convert 24-hour to 12-hour format
function to12Hour(time24: string): string {
  if (!time24) return "";
  const [h, m] = time24.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  const hour12 = h % 12 || 12;
  return `${hour12}:${m.toString().padStart(2, "0")} ${period}`;
}

// Convert 12-hour to 24-hour format
function to24Hour(time12: string): string {
  if (!time12) return "";
  const match = time12.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return time12; // Return as-is if not in 12-hour format
  let [, h, m, period] = match;
  let hour = parseInt(h);
  if (period.toUpperCase() === "PM" && hour !== 12) hour += 12;
  if (period.toUpperCase() === "AM" && hour === 12) hour = 0;
  return `${hour.toString().padStart(2, "0")}:${m}`;
}

// Parse time string (HH:MM) to minutes since midnight
function parseTimeToMinutes(time: string): number | null {
  if (!time) return null;
  const parts = time.split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

// Convert profile hours format to business hours periods format
function convertProfileHoursToPeriods(profileHours: Record<string, string>): Period[] {
  const dayMap: Record<string, string> = {
    'monday': 'MONDAY',
    'tuesday': 'TUESDAY', 
    'wednesday': 'WEDNESDAY',
    'thursday': 'THURSDAY',
    'friday': 'FRIDAY',
    'saturday': 'SATURDAY',
    'sunday': 'SUNDAY'
  };

  const periods: Period[] = [];

  Object.entries(profileHours).forEach(([day, hours]) => {
    const dayName = dayMap[day.toLowerCase()];
    if (!dayName) return;

    if (hours.toLowerCase() === 'closed') {
      // Skip closed days for now, or handle as needed
      return;
    }

    // Parse "9:00 AM - 5:00 PM" format
    const match = hours.match(/(\d{1,2}:\d{2}\s*[AP]M)\s*-\s*(\d{1,2}:\d{2}\s*[AP]M)/i);
    if (match) {
      const openTime = to24Hour(match[1]);
      const closeTime = to24Hour(match[2]);
      
      if (openTime && closeTime) {
        periods.push({
          day: dayName,
          open: openTime,
          close: closeTime
        });
      }
    }
  });

  return periods;
}

// Convert business hours periods format back to profile hours format
function convertPeriodsToProfileHours(periods: Period[]): Record<string, string> {
  const dayMap: Record<string, string> = {
    'MONDAY': 'monday',
    'TUESDAY': 'tuesday', 
    'WEDNESDAY': 'wednesday',
    'THURSDAY': 'thursday',
    'FRIDAY': 'friday',
    'SATURDAY': 'saturday',
    'SUNDAY': 'sunday'
  };

  const profileHours: Record<string, string> = {};

  // Initialize all days as closed
  Object.values(dayMap).forEach(day => {
    profileHours[day] = 'Closed';
  });

  // Convert periods to profile format
  periods.forEach(period => {
    const dayName = dayMap[period.day];
    if (!dayName) return;

    const openTime = to12Hour(period.open);
    const closeTime = to12Hour(period.close);
    
    if (openTime && closeTime) {
      profileHours[dayName] = `${openTime} - ${closeTime}`;
    }
  });

  return profileHours;
}



export default function HoursEditor({ tenantId, timezone: externalTimezone, specials, onDraftChange }: {
  tenantId: string;
  timezone?: string;
  specials?: SpecialHour[] | null;
  onDraftChange?: (periods: Period[], timezone: string) => void;
}) {
  const [timezone, setTimezone] = useState("America/New_York");
  const [periods, setPeriods] = useState<Period[]>([]);
  const [specialHours, setSpecialHours] = useState<SpecialHour[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const mountedRef = useRef(true);

  // Use external timezone if provided, otherwise use internal state
  const currentTimezone = externalTimezone || timezone;

  // Cleanup on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync with external timezone changes
  useEffect(() => {
    if (externalTimezone) {
      setTimezone(externalTimezone);
    }
  }, [externalTimezone]);

  // Report the draft (periods + effective timezone) upward so the settings
  // page's live preview can compute status from unsaved edits.
  useEffect(() => {
    if (!loaded) return; // don't report the pre-fetch empty draft
    onDraftChange?.(periods, currentTimezone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periods, currentTimezone, loaded]);

  // Re-render the status badge on a 30s tick — the open/closed verdict moves
  // with the clock even when nothing is edited.
  useEffect(() => {
    const t = setInterval(() => setNowTick(n => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        // Load regular business hours
        const hoursData = await tenantManagementService.getBusinessHours(tenantId);
        if (!mountedRef.current) return;
        setTimezone(hoursData?.timezone || "America/New_York");
        
        let businessHoursPeriods = Array.isArray(hoursData?.periods) ? hoursData.periods : [];
        
        // If no business hours exist, check profile for hours data and sync it
        if (businessHoursPeriods.length === 0) {
          try {
            const profileData = await platformHomeService.getOnboardingTenantData(tenantId);
            if (profileData?.hours && typeof profileData.hours === 'object') {
              console.log('[HoursEditor] Syncing profile hours to business hours:', profileData.hours);
              const convertedPeriods = convertProfileHoursToPeriods(profileData.hours);
              
              if (convertedPeriods.length > 0) {
                // Save the converted periods to business hours
                await tenantManagementService.updateBusinessHours(tenantId, {
                  timezone: hoursData?.timezone || "America/New_York",
                  periods: convertedPeriods
                });
                businessHoursPeriods = convertedPeriods;
                console.log('[HoursEditor] Successfully synced profile hours to business hours');
              }
            }
          } catch (syncError) {
            clientLogger.warn('[HoursEditor] Failed to sync profile hours:', { detail: syncError });
          }
        }
        
        setPeriods(businessHoursPeriods);
        
        // Load special hours
        const specialData = await tenantManagementService.getSpecialBusinessHours(tenantId);
        if (!mountedRef.current) return;
        setSpecialHours(Array.isArray(specialData?.overrides) ? specialData.overrides : []);
        setLoaded(true);
      } catch (error) {
        clientLogger.error('Failed to load business hours:', { detail: error });
      }
    };
    load();
  }, [tenantId]);

  const add = () => setPeriods([...periods, { day: "MONDAY", open: "09:00", close: "17:00" }]);
  const WEEK_DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  const nextDayOf = (day: string) => {
    const idx = WEEK_DAYS.indexOf(day);
    return WEEK_DAYS[(idx === -1 ? 0 : idx + 1) % WEEK_DAYS.length];
  };
  const duplicateToNextDay = (i: number) => {
    const source = periods[i];
    if (!source) return;
    const copy: Period = { day: nextDayOf(source.day), open: source.open, close: source.close };
    const next = periods.slice();
    next.splice(i + 1, 0, copy);
    setPeriods(next);
  };
  const update = (i: number, k: keyof Period, v: string) => {
    const next = periods.slice();
    // Convert 12-hour input to 24-hour for storage
    if (k === "open" || k === "close") {
      v = to24Hour(v);
    }
    next[i] = { ...next[i], [k]: v } as Period;
    setPeriods(next);
  };
  const remove = (i: number) => setPeriods(periods.filter((_, idx) => idx !== i));

  // Paste-and-parse emits the seed editor's per-day DayHours map — convert it
  // to this editor's Period[] shape (open days only). Pending until Save.
  const applyParsedHours = (parsed: Record<string, DayHours>) => {
    const next: Period[] = [];
    for (const day of DAYS) {
      const h = parsed[day];
      if (h && !h.closed) {
        next.push({ day: day.toUpperCase(), open: h.open, close: h.close });
      }
    }
    setPeriods(next);
    setMsg("✓ Hours parsed — review below, then Save");
    setTimeout(() => setMsg(null), 4000);
  };

  const save = async () => {
    // Zero-length periods are invalid; a close earlier than the open is a
    // valid overnight window (e.g. 11:00 AM – 3:00 AM closes next day).
    const invalidPeriods = periods.filter(p => {
      if (!p.open || !p.close) return false;
      const openMinutes = parseTimeToMinutes(p.open);
      const closeMinutes = parseTimeToMinutes(p.close);
      return openMinutes !== null && closeMinutes !== null && openMinutes === closeMinutes;
    });

    if (invalidPeriods.length > 0) {
      setMsg("✗ Invalid hours: open and close times must differ");
      setTimeout(() => setMsg(null), 3000);
      return;
    }

    setSaving(true);
    setMsg(null);
    try {
      // Save to business hours table
      await tenantManagementService.updateBusinessHours(tenantId, { timezone: currentTimezone, periods });
      
      // Also sync back to profile for consistency
      try {
        const profileHours = convertPeriodsToProfileHours(periods);
        await platformHomeService.saveOnboardingProfile(tenantId, {
          hours: { ...profileHours, timezone: currentTimezone },
        });
        console.log('[HoursEditor] Successfully synced business hours back to profile');
      } catch (profileSyncError) {
        clientLogger.warn('[HoursEditor] Failed to sync hours back to profile:', { detail: profileSyncError });
        // Don't fail the entire save if profile sync fails
      }
      
      setSaving(false);
      setMsg("✓ Saved");
      setTimeout(() => setMsg(null), 2000);
    } catch (error) {
      clientLogger.error('Failed to save business hours:', { detail: error });
      setSaving(false);
      setMsg("✗ Failed");
      setTimeout(() => setMsg(null), 2000);
    }
  };

  // Status badge — computed from the draft (unsaved edits included) via the
  // shared status engine; specials come from the page's shared state.
  const draftStatus = React.useMemo(() => {
    void nowTick; // re-evaluate on the 30s tick
    return computeStoreStatus({
      timezone: currentTimezone,
      periods,
      special: (specials || []).map(o => ({
        date: o.date, endDate: o.end_date, open: o.open, close: o.close, isClosed: o.isClosed, note: o.note,
      })),
    });
  }, [periods, specials, currentTimezone, nowTick]);

  const statusType = draftStatus?.status || 'closed';
  const statusMessage = draftStatus?.label || 'Closed';

  return (
    <div className="space-y-4 text-tz-ink">
      {/* Current Status Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-none bg-tz-paper border border-tz-rule-mid">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-block w-2.5 h-2.5 shrink-0 ${
              statusType === 'open' ? 'bg-green-600' :
              statusType === 'closed' ? 'bg-tz-accent' :
              statusType === 'opening-soon' ? 'bg-yellow-500' :
              statusType === 'closing-soon' ? 'bg-orange-500' :
              'bg-tz-faint'
            }`}
            aria-hidden="true"
          />
          <span className="text-sm font-medium text-tz-ink">{statusMessage}</span>
        </div>
        <span className="text-xs font-mono text-tz-muted">{currentTimezone}</span>
      </div>

      {/* Paste from Google Business Profile (same panel as the seed editor) */}
      <GoogleHoursPaste onApply={applyParsedHours} />

      <div className="border border-tz-rule-mid rounded-none bg-tz-plate divide-y divide-tz-rule">
        {periods.map((p, i) => {
          const isInvalid = p.open && p.close && p.open === p.close;
          const isOvernight = !isInvalid && p.open && p.close && p.open > p.close;

          // Check for overlaps with other periods on the same day — an
          // overnight close counts as end-of-day here since the post-midnight
          // segment belongs to the following day.
          const sameDayEnd = (t: { open: string; close: string }) => (t.close > t.open ? t.close : '24:00');
          const hasOverlap = periods.some((other, j) => {
            if (i === j || p.day !== other.day) return false;
            return p.open < sameDayEnd(other) && other.open < sameDayEnd(p);
          });

          const hasDuplicate = periods.filter((other, j) => i !== j && p.day === other.day).length > 0;
          const hasError = isInvalid || hasOverlap;

          return (
            <div
              key={i}
              className={`px-3 py-2.5 transition-colors ${
                hasError
                  ? 'bg-tz-accent-soft/60 border-l-[3px] border-l-tz-accent'
                  : hasDuplicate
                    ? 'bg-tz-paper/70'
                    : 'bg-tz-plate'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Day of week"
                  className="h-9 border border-tz-rule-strong rounded-none px-2.5 bg-tz-plate text-sm font-medium text-tz-ink w-36 hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent cursor-pointer"
                  value={p.day}
                  onChange={(e) => update(i, "day", e.target.value)}
                >
                  {"SUNDAY,MONDAY,TUESDAY,WEDNESDAY,THURSDAY,FRIDAY,SATURDAY".split(",").map((d) => (
                    <option key={d} value={d}>{d.charAt(0) + d.slice(1).toLowerCase()}</option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                  <TimeInput
                    value={to12Hour(p.open)}
                    onChange={(val) => update(i, "open", val)}
                    placeholder="Open time"
                  />
                  <span className="text-tz-faint text-xs select-none" aria-hidden="true">to</span>
                  <TimeInput
                    value={to12Hour(p.close)}
                    onChange={(val) => update(i, "close", val)}
                    placeholder="Close time"
                  />
                </div>
                <div className="ml-auto flex items-center gap-2 shrink-0">
                  {isInvalid && (
                    <span className="text-xs font-medium text-tz-accent">Invalid time range</span>
                  )}
                  {isOvernight && (
                    <span className="text-xs font-medium text-tz-muted">Closes next day</span>
                  )}
                  {!isInvalid && hasOverlap && (
                    <span className="text-xs font-medium text-tz-accent">Overlaps another period</span>
                  )}
                  {!isInvalid && !hasOverlap && hasDuplicate && (
                    <span className="text-xs font-medium text-tz-muted">Multiple periods</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Duplicate to ${nextDayOf(p.day).charAt(0) + nextDayOf(p.day).slice(1).toLowerCase()}`}
                    title={`Duplicate to ${nextDayOf(p.day).charAt(0) + nextDayOf(p.day).slice(1).toLowerCase()}`}
                    className="h-9 w-9 inline-flex items-center justify-center text-tz-muted hover:text-tz-ink hover:bg-tz-paper active:translate-y-px focus-visible:outline-2 focus-visible:outline-tz-accent rounded-none transition-colors cursor-pointer"
                    onClick={() => duplicateToNextDay(i)}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                      <path strokeLinecap="square" strokeLinejoin="miter" d="M8 8h12v12H8zM16 8V4H4v12h4" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    aria-label="Remove period"
                    title="Remove"
                    className="h-9 w-9 inline-flex items-center justify-center text-tz-muted hover:text-tz-accent hover:bg-tz-accent-soft/60 active:translate-y-px focus-visible:outline-2 focus-visible:outline-tz-accent rounded-none transition-colors cursor-pointer"
                    onClick={() => remove(i)}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                      <path strokeLinecap="square" strokeLinejoin="miter" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        className="w-full py-2.5 border border-dashed border-tz-rule-dash rounded-none bg-transparent text-sm font-medium text-tz-ink hover:border-tz-ink hover:bg-tz-paper active:translate-y-px transition-colors cursor-pointer"
        onClick={add}
      >
        + Add period
      </button>

      <div className="flex items-center gap-3 pt-1">
        <button
          type="button"
          disabled={saving}
          className="h-10 bg-tz-ink text-tz-ink-soft px-5 rounded-none text-sm font-medium hover:bg-tz-accent active:translate-y-px disabled:opacity-50 transition-colors cursor-pointer"
          onClick={save}
        >
          {saving ? "Saving..." : "Save"}
        </button>
        {msg && (
          <span className={`text-sm font-medium ${msg.includes("✓") ? "text-tz-ink" : "text-tz-accent"}`}>
            {msg}
          </span>
        )}
      </div>
    </div>
  );
}
