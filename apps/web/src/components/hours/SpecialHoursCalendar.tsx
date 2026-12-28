"use client";
import React, { useEffect, useMemo, useState, useRef } from "react";
import TimeInput from "./TimeInput";
import { tenantManagementService } from "@/services/TenantManagementService";
import { clientLogger } from '@/lib/client-logger';

type Override = {
  date: string; end_date?: string | null; open?: string; close?: string; note?: string; isClosed?: boolean;
  period_index?: number; holiday_key?: string | null; occasion_label?: string | null; recurs_annually?: boolean;
};

type ResolvedHoliday = { holiday_key: string; label: string; date: string; occasion_label?: string };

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
  if (!time12) return time12;
  const match = time12.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return time12;
  let [, h, m, period] = match;
  let hour = parseInt(h);
  if (period.toUpperCase() === "PM" && hour !== 12) hour += 12;
  if (period.toUpperCase() === "AM" && hour === 12) hour = 0;
  return `${hour.toString().padStart(2, "0")}:${m}`;
}

const DISMISS_KEY = (tenantId: string, holidayKey: string, year: number) =>
  `sh-dismissed:${tenantId}:${holidayKey}:${year}`;

export default function SpecialHoursCalendar({ tenantId, onOverridesChange }: {
  tenantId: string;
  onOverridesChange?: (overrides: Override[]) => void;
}) {
  const [overrides, setOverrides] = useState<Override[]>([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const mountedRef = useRef(true);

  // Preset picker state
  const [packs, setPacks] = useState<Array<{ key: string; label: string }>>([]);
  const [packKey, setPackKey] = useState('');
  const [packYear, setPackYear] = useState(new Date().getFullYear());
  const [packHolidays, setPackHolidays] = useState<ResolvedHoliday[]>([]);
  const [packSelected, setPackSelected] = useState<Set<string>>(new Set());
  const [packLoading, setPackLoading] = useState(false);

  // Awareness banner
  const [nudge, setNudge] = useState<ResolvedHoliday | null>(null);

  // Past-dates pruning
  const [showPast, setShowPast] = useState(false);

  // Draft name when promoting ungrouped dates into an occasion (avoids losing focus on keystroke 1)
  const [newOccasionName, setNewOccasionName] = useState('');

  const todayStr = new Date().toLocaleDateString('en-CA');

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const data = await tenantManagementService.getSpecialBusinessHours(tenantId);
        if (mountedRef.current) {
          setOverrides(Array.isArray(data?.overrides) ? data.overrides : []);
        }
      } catch (error) {
        clientLogger.error('Failed to load special hours:', { detail: error });
      }
    };
    load();
  }, [tenantId]);

  // Load pack list once (all packs resolved for this+next year for the nudge)
  useEffect(() => {
    const loadPacks = async () => {
      try {
        const res = await fetch(`/api/tenant/${tenantId}/holiday-presets`);
        const json = await res.json();
        if (mountedRef.current && json?.data?.packs) {
          setPacks(json.data.packs.map((p: any) => ({ key: p.key, label: p.label })));
          // Nudge: nearest upcoming us_federal date within 45 days with no override
          const federal = json.data.packs.find((p: any) => p.key === 'us_federal');
          if (federal?.holidays) computeNudge(federal.holidays as ResolvedHoliday[]);
        }
      } catch { /* presets are additive — silent */ }
    };
    loadPacks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId]);

  // Recompute the nudge when overrides change
  const overridesRef = useRef<Override[]>([]);
  overridesRef.current = overrides;
  const computeNudge = async (holidays?: ResolvedHoliday[]) => {
    try {
      const list = holidays ??
        ((await (await fetch(`/api/tenant/${tenantId}/holiday-presets?pack=us_federal&year=${new Date().getFullYear()}`)).json())?.data?.holidays as ResolvedHoliday[] | undefined);
      if (!list) return;
      const now = new Date();
      const horizon = new Date(now); horizon.setDate(horizon.getDate() + 45);
      const horizonStr = horizon.toLocaleDateString('en-CA');
      const todayLocal = now.toLocaleDateString('en-CA');
      const covered = new Set(overridesRef.current.map(o => `${o.holiday_key}|${o.date}`));
      const coveredByRow = (d: string) =>
        overridesRef.current.some(o => o.date <= d && (o.end_date ?? o.date) >= d);
      const next = list.find(h =>
        h.date >= todayLocal && h.date <= horizonStr &&
        !covered.has(`${h.holiday_key}|${h.date}`) && !coveredByRow(h.date) &&
        !localStorage.getItem(DISMISS_KEY(tenantId, h.holiday_key, Number(h.date.slice(0, 4)))));
      setNudge(next ?? null);
    } catch { /* silent */ }
  };
  useEffect(() => { computeNudge(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [overrides]);

  // Report the draft upward so the settings page's live preview can compute
  // status from unsaved edits.
  useEffect(() => {
    onOverridesChange?.(overrides);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overrides]);

  const loadPackHolidays = async (pk: string, year: number) => {
    setPackLoading(true);
    try {
      const res = await fetch(`/api/tenant/${tenantId}/holiday-presets?pack=${pk}&year=${year}`);
      const json = await res.json();
      if (mountedRef.current) {
        setPackHolidays(json?.data?.holidays ?? []);
        setPackSelected(new Set((json?.data?.holidays ?? []).map((h: ResolvedHoliday) => h.holiday_key)));
      }
    } catch { setPackHolidays([]); }
    setPackLoading(false);
  };

  const applyPack = () => {
    const existing = new Set(overrides.map(o => `${o.holiday_key}|${o.date}`));
    const toAdd = packHolidays
      .filter(h => packSelected.has(h.holiday_key) && !existing.has(`${h.holiday_key}|${h.date}`))
      .map(h => ({
        date: h.date,
        isClosed: true,
        holiday_key: h.holiday_key,
        occasion_label: h.occasion_label ?? h.label,
        note: h.label,
      }));
    if (toAdd.length === 0) return;
    setOverrides([...overrides, ...toAdd].sort((a, b) => a.date.localeCompare(b.date)));
    setMsg(`✓ Added ${toAdd.length} holiday${toAdd.length > 1 ? 's' : ''} — review and Save`);
    setTimeout(() => setMsg(null), 3000);
  };

  const applyNudge = () => {
    if (!nudge) return;
    setOverrides([...overrides, {
      date: nudge.date, isClosed: true, holiday_key: nudge.holiday_key,
      occasion_label: nudge.occasion_label ?? nudge.label, note: nudge.label,
    }].sort((a, b) => a.date.localeCompare(b.date)));
    setNudge(null);
  };

  const dismissNudge = () => {
    if (!nudge) return;
    localStorage.setItem(DISMISS_KEY(tenantId, nudge.holiday_key, Number(nudge.date.slice(0, 4))), '1');
    setNudge(null);
  };

  // ---- grouping -----------------------------------------------------------
  // Groups: labelled occasions keyed by label; unlabelled rows collapse into
  // one trailing "Other dates" card (label field empty → stays ungrouped).
  const groups = useMemo(() => {
    const byLabel = new Map<string, number[]>();
    const unlabelled: number[] = [];
    overrides.forEach((o, i) => {
      const label = o.occasion_label || null;
      if (label) {
        const l = byLabel.get(label) ?? [];
        l.push(i);
        byLabel.set(label, l);
      } else {
        unlabelled.push(i);
      }
    });
    const g: { label: string | null; indexes: number[] }[] =
      [...byLabel.entries()].map(([label, indexes]) => ({ label, indexes }));
    if (unlabelled.length > 0) g.push({ label: null, indexes: unlabelled });
    return g;
  }, [overrides]);

  const update = (i: number, k: keyof Override, v: any) => {
    const next = overrides.slice();
    if ((k === "open" || k === "close") && v) v = to24Hour(v);
    next[i] = { ...next[i], [k]: v } as Override;
    setOverrides(next);
  };

  const updateGroupLabel = (indexes: number[], label: string) => {
    const next = overrides.slice();
    for (const i of indexes) next[i] = { ...next[i], occasion_label: label || null };
    setOverrides(next);
  };

  const updateGroupRecurrence = (indexes: number[], on: boolean) => {
    const next = overrides.slice();
    for (const i of indexes) next[i] = { ...next[i], recurs_annually: on };
    setOverrides(next);
  };

  const remove = (i: number) => setOverrides(overrides.filter((_, idx) => idx !== i));

  const addToGroup = (label: string | null, template?: Override) => {
    setOverrides([...overrides, {
      date: template?.date ?? todayStr,
      open: template?.open ?? "10:00",
      close: template?.close ?? "14:00",
      note: template?.note ?? "",
      isClosed: template?.isClosed ?? false,
      occasion_label: label,
    }]);
  };

  const addPeriod = (o: Override) => {
    setOverrides([...overrides, {
      date: o.date, open: "14:00", close: "17:00", note: o.note,
      occasion_label: o.occasion_label ?? null, holiday_key: o.holiday_key ?? null,
      recurs_annually: o.recurs_annually,
    }]);
  };

  // A span counts toward its end date — an in-progress multi-day row isn't "past".
  const effectiveEnd = (o: Override) => (o.end_date && o.end_date > o.date ? o.end_date : o.date);
  const clearPast = () => setOverrides(overrides.filter(o => effectiveEnd(o) >= todayStr));

  // M4 — regenerate-next-year: resolve the group's holiday keys for next
  // year via the preset resolver and append missing dates, copying each
  // key's current hours/note/occasion. Manual (non-keyed) rows don't move.
  const repeatNextYear = async (g: { label: string | null; indexes: number[] }) => {
    const keys = [...new Set(g.indexes.map(i => overrides[i].holiday_key).filter((k): k is string => !!k))];
    if (keys.length === 0) return;
    const nextYear = new Date().getFullYear() + 1;
    try {
      const res = await fetch(`/api/tenant/${tenantId}/holiday-presets?year=${nextYear}`);
      const json = await res.json();
      const all = ((json?.data?.packs ?? []) as Array<{ holidays?: ResolvedHoliday[] }>).flatMap(p => p.holidays ?? []);
      const byKey = new Map(all.map(h => [h.holiday_key, h]));
      const existing = new Set(overrides.map(o => `${o.holiday_key}|${o.date}`));
      const toAdd: Override[] = [];
      for (const key of keys) {
        const h = byKey.get(key);
        if (!h || existing.has(`${key}|${h.date}`)) continue;
        const template = overrides[g.indexes.find(i => overrides[i].holiday_key === key)!];
        toAdd.push({
          date: h.date, isClosed: template.isClosed, open: template.open, close: template.close,
          note: template.note || h.label, holiday_key: key,
          occasion_label: g.label ?? h.occasion_label ?? h.label,
          recurs_annually: true,
        });
      }
      if (toAdd.length === 0) {
        setMsg(`✓ ${nextYear} is already covered`);
        setTimeout(() => setMsg(null), 3000);
        return;
      }
      setOverrides([...overrides, ...toAdd].sort((a, b) => a.date.localeCompare(b.date)));
      setMsg(`✓ Added ${toAdd.length} date${toAdd.length > 1 ? 's' : ''} for ${nextYear} — review and Save`);
      setTimeout(() => setMsg(null), 4000);
    } catch { /* presets are additive — silent */ }
  };

  const save = async () => {
    const invalidOverrides = overrides.filter(o => {
      if (o.isClosed || !o.open || !o.close) return false;
      if (o.end_date && o.end_date > o.date) return false; // multi-day: close lands on the end date
      return o.open === o.close;
    });
    if (invalidOverrides.length > 0) {
      setMsg("✗ Open and close times must differ");
      setTimeout(() => setMsg(null), 3000);
      return;
    }

    const badSpan = overrides.find(o => o.end_date && o.end_date < o.date);
    if (badSpan) {
      setMsg("✗ End date can't be before the start date");
      setTimeout(() => setMsg(null), 3000);
      return;
    }

    const dateGroups = overrides.reduce((acc, o) => {
      (acc[o.date] = acc[o.date] || []).push(o);
      return acc;
    }, {} as Record<string, typeof overrides>);

    // An overnight close counts as end-of-day for same-date overlap — the
    // post-midnight segment belongs to the following date. A multi-day row
    // also covers the rest of its start date.
    const sameDayEnd = (o: { open?: string; close?: string; date?: string; end_date?: string | null }) =>
      o.end_date && o.date && o.end_date > o.date ? '24:00'
        : o.open && o.close && o.close > o.open ? o.close : '24:00';

    for (const [date, dateOverrides] of Object.entries(dateGroups)) {
      for (let i = 0; i < dateOverrides.length; i++) {
        for (let j = i + 1; j < dateOverrides.length; j++) {
          const o1 = dateOverrides[i], o2 = dateOverrides[j];
          if (o1.isClosed || o2.isClosed) continue;
          if (o1.open && o1.close && o2.open && o2.close) {
            if (o1.open < sameDayEnd(o2) && o2.open < sameDayEnd(o1)) {
              setMsg(`✗ Overlapping hours on ${date}`);
              setTimeout(() => setMsg(null), 3000);
              return;
            }
          }
        }
      }
    }

    // Stamp deterministic period_index per date (sorted by open time).
    const stamped: Override[] = [];
    for (const [date, list] of Object.entries(dateGroups)) {
      list
        .slice()
        .sort((a, b) => (a.open ?? '00:00').localeCompare(b.open ?? '00:00'))
        .forEach((o, idx) => stamped.push({
          ...o,
          period_index: idx,
          // end_date only means something strictly after the start date.
          end_date: o.end_date && o.end_date > o.date ? o.end_date : null,
        }));
      void date;
    }

    setSaving(true);
    setMsg(null);
    try {
      await tenantManagementService.updateSpecialBusinessHours(tenantId, stamped);
      setSaving(false);
      setMsg("✓ Saved");
      setTimeout(() => setMsg(null), 2000);
    } catch (error) {
      clientLogger.error('Failed to save special hours:', { detail: error });
      setSaving(false);
      setMsg("✗ Failed");
      setTimeout(() => setMsg(null), 2000);
    }
  };

  const pastIndexes = overrides.map((o, i) => ({ o, i })).filter(({ o }) => effectiveEnd(o) < todayStr);
  const upcomingGroups = useMemo(() =>
    groups
      .map(g => ({ ...g, indexes: g.indexes.filter(i => effectiveEnd(overrides[i]) >= todayStr) }))
      .filter(g => g.indexes.length > 0),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [groups, overrides]);

  const renderRow = (i: number) => {
    const o = overrides[i];
    const isMultiDay = !!o.end_date && o.end_date > o.date;
    const isInvalid = !o.isClosed && !isMultiDay && o.open && o.close && o.open === o.close;
    const isOvernight = !isInvalid && !isMultiDay && !o.isClosed && o.open && o.close && o.open > o.close;
    const rowEnd = (t: { open?: string; close?: string; date?: string; end_date?: string | null }) =>
      t.end_date && t.date && t.end_date > t.date ? '24:00'
        : t.open && t.close && t.close > t.open ? t.close : '24:00';
    const hasOverlap = overrides.some((other, j) => {
      if (i === j || o.date !== other.date || o.isClosed || other.isClosed) return false;
      if (!o.open || !o.close || !other.open || !other.close) return false;
      return o.open < rowEnd(other) && other.open < rowEnd(o);
    });
    const hasSameDate = overrides.filter((other, j) => i !== j && o.date === other.date).length > 0;
    const hasError = isInvalid || hasOverlap;
    const spanDays = isMultiDay
      ? Math.round((Date.parse(`${o.end_date}T00:00:00Z`) - Date.parse(`${o.date}T00:00:00Z`)) / 86400000) + 1
      : 0;

    const toggleMultiDay = () => {
      if (isMultiDay) {
        update(i, 'end_date', null);
      } else {
        const next = new Date(`${o.date || todayStr}T00:00:00Z`);
        next.setUTCDate(next.getUTCDate() + 1);
        update(i, 'end_date', next.toISOString().slice(0, 10));
      }
    };

    const statusBadge = isInvalid ? (
      <span className="text-xs font-medium text-tz-accent shrink-0">Invalid time range</span>
    ) : hasOverlap ? (
      <span className="text-xs font-medium text-tz-accent shrink-0">Overlaps another period</span>
    ) : isMultiDay ? (
      <span className="text-xs font-medium text-tz-muted shrink-0">
        {o.isClosed ? `Closed ${spanDays} days` : `Continuous · ${spanDays} days`}
      </span>
    ) : isOvernight ? (
      <span className="text-xs font-medium text-tz-muted shrink-0">Closes next day</span>
    ) : hasSameDate ? (
      <span className="text-xs font-medium text-tz-muted shrink-0">Multiple periods</span>
    ) : null;

    return (
      <div
        key={i}
        className={`px-3 py-3 border-b border-tz-rule last:border-b-0 transition-colors ${
          hasError
            ? 'bg-tz-accent-soft/60 border-l-[3px] border-l-tz-accent'
            : hasSameDate
              ? 'bg-tz-paper/70'
              : 'bg-tz-plate'
        }`}
      >
        {/* Line 1: date, Open/Closed toggle, non-wrapping time range, row actions */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Special hours date"
            className="h-9 px-2.5 border border-tz-rule-strong rounded-none bg-tz-plate font-mono text-sm font-medium tabular-nums text-tz-ink hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-[-1px]"
            value={o.date}
            onChange={(e) => update(i, "date", e.target.value)}
          />

          {/* Square edge-to-edge segmented toggle (Open | Closed) */}
          <div className="inline-flex shrink-0 border border-tz-ink" role="group" aria-label="Store status for date">
            <button
              type="button"
              onClick={() => update(i, "isClosed", false)}
              aria-pressed={!o.isClosed}
              className={`h-9 px-3 text-xs font-medium rounded-none transition-colors active:opacity-80 cursor-pointer ${
                !o.isClosed
                  ? 'bg-tz-ink text-tz-ink-soft'
                  : 'bg-tz-plate text-tz-muted hover:bg-tz-paper hover:text-tz-ink'
              }`}
            >
              Open
            </button>
            <button
              type="button"
              onClick={() => update(i, "isClosed", true)}
              aria-pressed={!!o.isClosed}
              className={`h-9 px-3 text-xs font-medium rounded-none border-l border-tz-ink transition-colors active:opacity-80 cursor-pointer ${
                o.isClosed
                  ? 'bg-tz-ink text-tz-ink-soft'
                  : 'bg-tz-plate text-tz-muted hover:bg-tz-paper hover:text-tz-ink'
              }`}
            >
              Closed
            </button>
          </div>

          {!o.isClosed && (
            <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
              <TimeInput
                value={to12Hour(o.open || "09:00")}
                onChange={(val) => update(i, "open", val)}
                placeholder="Open time"
              />
              <span className="text-tz-faint text-xs select-none" aria-hidden="true">to</span>
              {isMultiDay && (
                <input
                  type="date"
                  aria-label="End date"
                  className="h-9 px-2 border border-tz-rule-strong rounded-none bg-tz-plate font-mono text-sm font-medium tabular-nums text-tz-ink hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-[-1px]"
                  value={o.end_date ?? ''}
                  min={o.date}
                  onChange={(e) => update(i, "end_date", e.target.value)}
                />
              )}
              <TimeInput
                value={to12Hour(o.close || "17:00")}
                onChange={(val) => update(i, "close", val)}
                placeholder="Close time"
              />
            </div>
          )}

          {o.isClosed && isMultiDay && (
            <span className="flex items-center gap-1.5 shrink-0 text-xs text-tz-muted">
              through
              <input
                type="date"
                aria-label="Closed through date"
                className="h-9 px-2 border border-tz-rule-strong rounded-none bg-tz-plate font-mono text-sm font-medium tabular-nums text-tz-ink hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-[-1px]"
                value={o.end_date ?? ''}
                min={o.date}
                onChange={(e) => update(i, "end_date", e.target.value)}
              />
            </span>
          )}

          <div className="ml-auto flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleMultiDay}
              title={isMultiDay ? 'Back to a single day' : 'Run continuously across multiple days'}
              aria-pressed={isMultiDay}
              className={`h-9 px-2.5 text-xs font-medium border rounded-none transition-colors active:translate-y-px cursor-pointer ${
                isMultiDay
                  ? 'border-tz-ink bg-tz-ink text-tz-ink-soft'
                  : 'border-transparent text-tz-ink hover:border-tz-rule-strong hover:bg-tz-paper'
              }`}
            >
              Multi-day
            </button>
            <button
              type="button"
              onClick={() => addPeriod(o)}
              title="Add another time period for this date"
              className="h-9 px-2.5 text-xs font-medium text-tz-ink border border-transparent hover:border-tz-rule-strong hover:bg-tz-paper active:translate-y-px rounded-none transition-colors cursor-pointer"
            >
              + Split
            </button>
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label="Remove special hours"
              title="Remove"
              className="h-9 w-9 inline-flex items-center justify-center text-tz-muted hover:text-tz-accent hover:bg-tz-accent-soft/60 active:translate-y-px rounded-none transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden="true">
                <path strokeLinecap="square" strokeLinejoin="miter" d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
              </svg>
            </button>
          </div>
        </div>

        {/* Line 2: full-width note + dedicated status slot */}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            className="flex-1 min-w-[200px] h-8 px-2.5 text-sm bg-tz-paper-soft border border-tz-rule rounded-none text-tz-ink placeholder:text-tz-faint hover:border-tz-rule-strong focus:bg-tz-plate focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent focus-visible:outline-offset-[-1px]"
            value={o.note || ''}
            onChange={(e) => update(i, "note", e.target.value)}
            placeholder="Note shown on storefront (optional, e.g. Christmas Day)"
          />
          {statusBadge}
        </div>
      </div>
    );
  };

  const commitNewOccasion = (indexes: number[]) => {
    const trimmed = newOccasionName.trim();
    if (!trimmed) return;
    updateGroupLabel(indexes, trimmed);
    setNewOccasionName('');
  };

  return (
    <div className="space-y-4 text-tz-ink">
      {/* Holiday-awareness nudge */}
      {nudge && (
        <div className="flex flex-wrap items-center gap-3 px-3.5 py-2.5 rounded-none border border-tz-ink border-l-[3px] border-l-tz-accent bg-tz-accent-soft">
          <span className="text-sm text-tz-ink font-medium flex-1 min-w-[200px]">
            {nudge.label} is coming up (<span className="font-mono tabular-nums">{nudge.date}</span>): set holiday hours?
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="h-8 px-3 bg-tz-ink text-tz-ink-soft rounded-none text-xs font-medium hover:bg-tz-accent active:translate-y-px transition-colors cursor-pointer"
              onClick={applyNudge}
            >
              Set holiday hours
            </button>
            <button
              type="button"
              className="h-8 px-2.5 text-tz-ink text-xs font-medium underline underline-offset-4 decoration-tz-rule-dash hover:decoration-tz-accent active:opacity-75 cursor-pointer"
              onClick={dismissNudge}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Preset picker */}
      <div className="p-3.5 rounded-none border border-tz-rule-mid bg-tz-paper space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-tz-ink mr-1">Holiday presets</span>
          <select
            className="h-9 border border-tz-rule-strong rounded-none px-2.5 text-sm bg-tz-plate text-tz-ink hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent cursor-pointer"
            value={packKey}
            onChange={(e) => { setPackKey(e.target.value); if (e.target.value) loadPackHolidays(e.target.value, packYear); }}
          >
            <option value="">Choose a pack…</option>
            {packs.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <select
            className="h-9 border border-tz-rule-strong rounded-none px-2.5 font-mono text-sm tabular-nums bg-tz-plate text-tz-ink hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent cursor-pointer"
            value={packYear}
            onChange={(e) => { const y = Number(e.target.value); setPackYear(y); if (packKey) loadPackHolidays(packKey, y); }}
          >
            {[new Date().getFullYear(), new Date().getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        {packLoading && <div className="text-xs text-tz-muted">Loading holidays…</div>}
        {packHolidays.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 border-t border-tz-rule-mid pt-2 gap-x-4 gap-y-0.5">
              {packHolidays.map(h => {
                const exists = overrides.some(o => o.holiday_key === h.holiday_key && o.date === h.date);
                return (
                  <label
                    key={`${h.holiday_key}-${h.date}`}
                    className={`flex items-center gap-2 text-sm px-1.5 py-1.5 rounded-none ${
                      exists ? 'text-tz-faint' : 'text-tz-ink cursor-pointer hover:bg-tz-paper-hover'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="w-4 h-4 accent-tz-ink rounded-none"
                      disabled={exists}
                      checked={exists || packSelected.has(h.holiday_key)}
                      onChange={(e) => {
                        const next = new Set(packSelected);
                        if (e.target.checked) next.add(h.holiday_key); else next.delete(h.holiday_key);
                        setPackSelected(next);
                      }}
                    />
                    <span className="flex-1 truncate">{h.label}</span>
                    <span className="font-mono text-xs tabular-nums text-tz-muted shrink-0">
                      {h.date}{exists ? ' · added' : ''}
                    </span>
                  </label>
                );
              })}
            </div>
            <button
              type="button"
              className="h-9 px-3.5 bg-tz-ink text-tz-ink-soft rounded-none text-xs sm:text-sm font-medium whitespace-nowrap hover:bg-tz-accent active:translate-y-px transition-colors cursor-pointer"
              onClick={applyPack}
            >
              Add selected as closed days (edit after)
            </button>
          </>
        )}
      </div>

      {/* Occasion-grouped editor */}
      <div className="space-y-4">
        {upcomingGroups.map((g) => {
          const isNamed = g.label !== null;
          return (
            <div
              key={isNamed ? `occ-${g.label}` : '__ungrouped__'}
              className={
                isNamed
                  ? 'border-2 border-tz-ink rounded-none bg-tz-plate shadow-[4px_4px_0_var(--color-tz-offset)]'
                  : 'border border-tz-rule-mid rounded-none bg-tz-plate'
              }
            >
              <div
                className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 bg-tz-paper ${
                  isNamed ? 'border-b border-tz-ink' : 'border-b border-tz-rule-mid'
                }`}
              >
                {isNamed ? (
                  <input
                    className="h-9 flex-1 min-w-[200px] max-w-xs border border-tz-rule-strong bg-tz-plate px-2.5 rounded-none text-sm font-medium text-tz-ink placeholder:text-tz-faint hover:border-tz-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent"
                    value={g.label ?? ''}
                    placeholder="Occasion name (e.g. Winter holidays)"
                    onChange={(e) => updateGroupLabel(g.indexes, e.target.value)}
                  />
                ) : (
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                    <span className="text-sm font-medium text-tz-ink">Single dates</span>
                    <input
                      className="h-8 w-52 max-w-full border border-tz-rule-mid bg-tz-plate px-2 rounded-none text-xs text-tz-ink placeholder:text-tz-faint focus:outline-none focus-visible:outline-2 focus-visible:outline-tz-accent"
                      value={newOccasionName}
                      placeholder="Name occasion (optional)…"
                      onChange={(e) => setNewOccasionName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          commitNewOccasion(g.indexes);
                        }
                      }}
                      onBlur={() => commitNewOccasion(g.indexes)}
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-medium text-tz-muted cursor-pointer whitespace-nowrap select-none">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-tz-ink rounded-none"
                    checked={g.indexes.every(i => overrides[i].recurs_annually)}
                    onChange={(e) => updateGroupRecurrence(g.indexes, e.target.checked)}
                  />
                  Repeats every year
                </label>

                <div className="ml-auto flex items-center gap-3 shrink-0">
                  {g.indexes.every(i => overrides[i].recurs_annually) &&
                    g.indexes.some(i => overrides[i].holiday_key) && (
                    <button
                      type="button"
                      className="text-xs font-medium text-tz-ink underline underline-offset-4 decoration-tz-rule-dash hover:decoration-tz-accent active:opacity-75 cursor-pointer"
                      onClick={() => repeatNextYear(g)}
                      title="Resolve this occasion's holidays for next year and add missing dates"
                    >
                      ↻ Repeat {new Date().getFullYear() + 1}
                    </button>
                  )}
                  <button
                    type="button"
                    className="text-xs font-medium text-tz-ink underline underline-offset-4 decoration-tz-ink hover:text-tz-accent hover:decoration-tz-accent active:opacity-75 cursor-pointer"
                    onClick={() => addToGroup(g.label, overrides[g.indexes[g.indexes.length - 1]])}
                  >
                    + Add day
                  </button>
                </div>
              </div>
              <div>
                {g.indexes.map(renderRow)}
              </div>
            </div>
          );
        })}

        <button
          type="button"
          className="w-full py-2.5 border border-dashed border-tz-rule-dash rounded-none bg-transparent text-sm font-medium text-tz-ink hover:border-tz-ink hover:bg-tz-paper active:translate-y-px transition-colors cursor-pointer"
          onClick={() => addToGroup(null)}
        >
          + Add special hours
        </button>
      </div>

      {/* Past dates */}
      {pastIndexes.length > 0 && (
        <div className="border border-tz-rule-mid rounded-none bg-tz-plate">
          <button
            type="button"
            className="w-full flex items-center justify-between px-3 py-2.5 text-sm text-tz-muted hover:bg-tz-paper active:opacity-80 rounded-none transition-colors cursor-pointer"
            onClick={() => setShowPast(!showPast)}
          >
            <span>
              Past dates (<span className="font-mono tabular-nums">{pastIndexes.length}</span>)
            </span>
            <span className="flex items-center gap-3 text-xs">
              <span
                className="text-tz-accent font-medium underline underline-offset-4 hover:opacity-80"
                onClick={(e) => { e.stopPropagation(); clearPast(); }}
              >
                Clear all
              </span>
              <span className="font-mono text-tz-faint" aria-hidden="true">{showPast ? '▲' : '▼'}</span>
            </span>
          </button>
          {showPast && (
            <div className="border-t border-tz-rule-mid opacity-75">
              {pastIndexes.map(({ i }) => renderRow(i))}
            </div>
          )}
        </div>
      )}

      {/* Save bar */}
      <div className="flex items-center gap-3 pt-1 pb-2">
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

      {/* Test It Live Banner */}
      <div className="border border-tz-rule-mid border-t-2 border-t-tz-ink rounded-none bg-tz-paper p-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex-1 min-w-[220px]">
            <h4 className="font-semibold text-sm text-tz-ink mb-1">Test It Live</h4>
            <p className="text-sm text-tz-muted">
              Want to see your special hours in action? Create a special hours entry for <strong className="text-tz-ink">today</strong> with times around the current time, save it, then visit your storefront to see the real-time status update.
            </p>
          </div>
          <a
            href={`/tenant/${tenantId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 h-9 px-3.5 bg-tz-plate text-tz-ink border border-tz-ink rounded-none hover:bg-tz-ink hover:text-tz-ink-soft active:translate-y-px transition-colors font-medium text-xs shrink-0"
          >
            View Your Storefront
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path strokeLinecap="square" strokeLinejoin="miter" d="M10 6H6v12h12v-4M14 4h6v6M10 14L20 4" />
            </svg>
          </a>
        </div>
      </div>

      {/* Info Guide */}
      <div className="border border-tz-rule-mid rounded-none bg-tz-plate p-4">
        <h4 className="font-semibold text-sm text-tz-ink pb-2 mb-2 border-b border-tz-rule">
          Special Hours Guide
        </h4>
        <dl className="divide-y divide-tz-rule text-sm">
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Occasions</dt>
            <dd className="text-tz-muted">Group dates under a name (e.g. &ldquo;Winter holidays&rdquo;): they show up together on your storefront as one holiday-hours block.</dd>
          </div>
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Multiple periods</dt>
            <dd className="text-tz-muted">Use &ldquo;+ Split&rdquo; for split shifts (e.g., 9 AM to 2 PM and 6 PM to 12 AM). Make sure periods don&rsquo;t overlap.</dd>
          </div>
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Multi-day</dt>
            <dd className="text-tz-muted">For continuous events — e.g. a 48-hour marathon — toggle &ldquo;Multi-day&rdquo; and pick the end date; the close time applies to that date. On a Closed row it means closed through the end date.</dd>
          </div>
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Repeats every year</dt>
            <dd className="text-tz-muted">Marks an occasion for next-year regeneration when its dates pass.</dd>
          </div>
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Google sync</dt>
            <dd className="text-tz-muted">Special hours automatically sync to Google Business Profile. Google supports multiple periods per day, but may have limits (typically 2 to 3 periods).</dd>
          </div>
          <div className="py-2 grid grid-cols-1 sm:grid-cols-[160px_1fr] gap-1">
            <dt className="font-medium text-tz-ink">Notes</dt>
            <dd className="text-tz-muted">Notes appear on your storefront to explain changes to customers. They are not synced to Google Business Profile.</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
