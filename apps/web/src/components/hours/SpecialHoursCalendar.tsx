"use client";
import React, { useEffect, useMemo, useState, useRef } from "react";
import TimeInput from "./TimeInput";
import { tenantManagementService } from "@/services/TenantManagementService";
import { clientLogger } from '@/lib/client-logger';

type Override = {
  date: string; open?: string; close?: string; note?: string; isClosed?: boolean;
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
      const coveredDates = new Set(overridesRef.current.map(o => o.date));
      const next = list.find(h =>
        h.date >= todayLocal && h.date <= horizonStr &&
        !covered.has(`${h.holiday_key}|${h.date}`) && !coveredDates.has(h.date) &&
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

  const clearPast = () => setOverrides(overrides.filter(o => o.date >= todayStr));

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
      return o.open === o.close;
    });
    if (invalidOverrides.length > 0) {
      setMsg("✗ Open and close times must differ");
      setTimeout(() => setMsg(null), 3000);
      return;
    }

    const dateGroups = overrides.reduce((acc, o) => {
      (acc[o.date] = acc[o.date] || []).push(o);
      return acc;
    }, {} as Record<string, typeof overrides>);

    // An overnight close counts as end-of-day for same-date overlap — the
    // post-midnight segment belongs to the following date.
    const sameDayEnd = (o: { open?: string; close?: string }) =>
      o.open && o.close && o.close > o.open ? o.close : '24:00';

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
        .forEach((o, idx) => stamped.push({ ...o, period_index: idx }));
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

  const pastIndexes = overrides.map((o, i) => ({ o, i })).filter(({ o }) => o.date < todayStr);
  const upcomingGroups = useMemo(() =>
    groups
      .map(g => ({ ...g, indexes: g.indexes.filter(i => overrides[i].date >= todayStr) }))
      .filter(g => g.indexes.length > 0),
  [groups, overrides]);

  const renderRow = (i: number) => {
    const o = overrides[i];
    const isInvalid = !o.isClosed && o.open && o.close && o.open === o.close;
    const isOvernight = !isInvalid && !o.isClosed && o.open && o.close && o.open > o.close;
    const rowEnd = (t: { open?: string; close?: string }) =>
      t.open && t.close && t.close > t.open ? t.close : '24:00';
    const hasOverlap = overrides.some((other, j) => {
      if (i === j || o.date !== other.date || o.isClosed || other.isClosed) return false;
      if (!o.open || !o.close || !other.open || !other.close) return false;
      return o.open < rowEnd(other) && other.open < rowEnd(o);
    });
    const hasSameDate = overrides.filter((other, j) => i !== j && o.date === other.date).length > 0;

    return (
      <div key={i} className={`flex flex-wrap gap-2 items-center p-2 rounded-lg ${isInvalid || hasOverlap ? 'bg-red-50 border border-red-200' : hasSameDate ? 'bg-blue-50 border border-blue-200' : 'border border-gray-200'}`}>
        <input
          type="date"
          className="border border-gray-300 px-3 py-2 rounded-lg"
          value={o.date}
          onChange={(e) => update(i, "date", e.target.value)}
        />
        <label className="flex gap-2 items-center px-3 py-2 border border-gray-300 rounded-lg bg-white cursor-pointer hover:bg-gray-50">
          <input
            type="checkbox"
            checked={!!o.isClosed}
            onChange={(e) => update(i, "isClosed", e.target.checked)}
            className="w-4 h-4"
          />
          <span className="font-medium text-sm">Closed</span>
        </label>
        {!o.isClosed && (
          <>
            <TimeInput value={to12Hour(o.open || "09:00")} onChange={(val) => update(i, "open", val)} placeholder="9:00 AM" />
            <span className="text-gray-400">to</span>
            <TimeInput value={to12Hour(o.close || "17:00")} onChange={(val) => update(i, "close", val)} placeholder="5:00 PM" />
          </>
        )}
        <input
          className="border border-gray-300 px-3 py-2 rounded-lg flex-1 min-w-[200px]"
          value={o.note || ''}
          onChange={(e) => update(i, "note", e.target.value)}
          placeholder="Note (e.g., Christmas Day, Thanksgiving)"
        />
        {isInvalid && <span className="text-red-600 text-sm font-medium">Invalid time range</span>}
        {isOvernight && <span className="text-indigo-600 text-sm font-medium">Closes next day</span>}
        {!isInvalid && hasOverlap && <span className="text-red-600 text-sm font-medium">Overlaps with another period</span>}
        {!isInvalid && !hasOverlap && hasSameDate && <span className="text-blue-600 text-sm font-medium">Multiple periods for this date</span>}
        <button className="text-blue-600 hover:text-blue-700 px-2 py-2 rounded-lg hover:bg-blue-50 font-medium text-sm" onClick={() => addPeriod(o)}>+ period</button>
        <button className="text-red-600 hover:text-red-700 px-3 py-2 rounded-lg hover:bg-red-50 font-medium" onClick={() => remove(i)}>Remove</button>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* Holiday-awareness nudge */}
      {nudge && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-lg border border-amber-300 bg-amber-50">
          <span className="text-sm text-amber-900 font-medium">
            {nudge.label} is coming up ({nudge.date}) — set holiday hours?
          </span>
          <button className="px-3 py-1.5 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700" onClick={applyNudge}>Set holiday hours</button>
          <button className="px-3 py-1.5 text-amber-800 rounded-lg text-sm hover:bg-amber-100" onClick={dismissNudge}>Dismiss</button>
        </div>
      )}

      {/* Preset picker */}
      <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-indigo-900">Holiday presets</span>
          <select
            className="border border-indigo-300 rounded-lg px-2 py-1.5 text-sm bg-white"
            value={packKey}
            onChange={(e) => { setPackKey(e.target.value); if (e.target.value) loadPackHolidays(e.target.value, packYear); }}
          >
            <option value="">Choose a pack…</option>
            {packs.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <select
            className="border border-indigo-300 rounded-lg px-2 py-1.5 text-sm bg-white"
            value={packYear}
            onChange={(e) => { const y = Number(e.target.value); setPackYear(y); if (packKey) loadPackHolidays(packKey, y); }}
          >
            {[new Date().getFullYear(), new Date().getFullYear() + 1].map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        {packLoading && <div className="text-sm text-indigo-700">Loading holidays…</div>}
        {packHolidays.length > 0 && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              {packHolidays.map(h => {
                const exists = overrides.some(o => o.holiday_key === h.holiday_key && o.date === h.date);
                return (
                  <label key={`${h.holiday_key}-${h.date}`} className={`flex items-center gap-2 text-sm px-2 py-1.5 rounded ${exists ? 'text-gray-400' : 'text-indigo-900 cursor-pointer hover:bg-indigo-100'}`}>
                    <input
                      type="checkbox"
                      className="w-4 h-4"
                      disabled={exists}
                      checked={exists || packSelected.has(h.holiday_key)}
                      onChange={(e) => {
                        const next = new Set(packSelected);
                        if (e.target.checked) next.add(h.holiday_key); else next.delete(h.holiday_key);
                        setPackSelected(next);
                      }}
                    />
                    <span className="flex-1">{h.label} — {h.date}{exists && ' (already added)'}</span>
                  </label>
                );
              })}
            </div>
            <button
              className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700"
              onClick={applyPack}
            >
              Add selected as closed days (edit after)
            </button>
          </>
        )}
      </div>

      {/* Occasion-grouped editor */}
      <div className="space-y-4">
        {upcomingGroups.map((g, gi) => (
          <div key={gi} className="border border-gray-200 rounded-lg">
            <div className="flex flex-wrap items-center gap-3 px-3 py-2 bg-gray-50 border-b border-gray-200">
              <input
                className="border border-gray-300 px-3 py-1.5 rounded-lg text-sm font-medium min-w-[220px]"
                value={g.label ?? ''}
                placeholder="Occasion name (optional, e.g. Winter holidays)"
                onChange={(e) => updateGroupLabel(g.indexes, e.target.value)}
              />
              <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-4 h-4"
                  checked={g.indexes.every(i => overrides[i].recurs_annually)}
                  onChange={(e) => updateGroupRecurrence(g.indexes, e.target.checked)}
                />
                Repeats every year
              </label>
              <span className="flex-1" />
              {g.indexes.every(i => overrides[i].recurs_annually) &&
                g.indexes.some(i => overrides[i].holiday_key) && (
                <button
                  className="text-blue-600 hover:text-blue-700 text-sm font-medium"
                  onClick={() => repeatNextYear(g)}
                  title="Resolve this occasion's holidays for next year and add missing dates"
                >
                  ↻ Repeat {new Date().getFullYear() + 1}
                </button>
              )}
              <button className="text-blue-600 hover:text-blue-700 text-sm font-medium" onClick={() => addToGroup(g.label, overrides[g.indexes[g.indexes.length - 1]])}>
                + add a day
              </button>
            </div>
            <div className="p-2 space-y-2">
              {g.indexes.map(renderRow)}
            </div>
          </div>
        ))}
        <button className="text-blue-600 hover:text-blue-700 font-medium" onClick={() => addToGroup(null)}>+ Add special hours</button>
      </div>

      {/* Past dates */}
      {pastIndexes.length > 0 && (
        <div className="border border-gray-200 rounded-lg">
          <button
            className="w-full flex items-center justify-between px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg"
            onClick={() => setShowPast(!showPast)}
          >
            <span>Past dates ({pastIndexes.length})</span>
            <span className="flex items-center gap-3">
              <span
                className="text-red-600 font-medium hover:underline"
                onClick={(e) => { e.stopPropagation(); clearPast(); }}
              >
                Clear all
              </span>
              {showPast ? '▲' : '▼'}
            </span>
          </button>
          {showPast && (
            <div className="p-2 space-y-2 opacity-70">
              {pastIndexes.map(({ i }) => renderRow(i))}
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 mb-6">
        <button
          disabled={saving}
          className="bg-black text-white px-4 py-2 rounded-lg hover:bg-gray-800 disabled:opacity-50"
          onClick={save}
        >
          {saving ? "Saving..." : "Save"}
        </button>
        {msg && <span className={msg.includes("✓") ? "text-green-600 font-medium" : "text-red-600 font-medium"}>{msg}</span>}
      </div>

      {/* Test It Live Banner */}
      <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 w-10 h-10 bg-green-500 rounded-full flex items-center justify-center">
            <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </div>
          <div className="flex-1">
            <h4 className="font-bold text-green-900 mb-1">Test It Live!</h4>
            <p className="text-sm text-green-800 mb-3">
              Want to see your special hours in action? Create a special hours entry for <strong>today</strong> with times around the current time, save it, then visit your storefront to see the real-time status update!
            </p>
            <a
              href={`/tenant/${tenantId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-semibold text-sm"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
              View Your Storefront
            </a>
          </div>
        </div>
      </div>

      {/* Info Guide */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <div className="flex items-start gap-3">
          <svg className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 000-1z" clipRule="evenodd" />
          </svg>
          <div className="flex-1 text-sm">
            <h4 className="font-semibold text-blue-900 mb-2">Special Hours Guide</h4>
            <div className="text-blue-800 space-y-2">
              <p><strong>Occasions:</strong> Group dates under a name (e.g. "Winter holidays") — they show up together on your storefront as one holiday-hours block.</p>
              <p><strong>Multiple periods per day:</strong> Use "+ period" for split shifts (e.g., 9 AM-2 PM and 6 PM-12 AM). Make sure periods don't overlap.</p>
              <p><strong>Repeats every year:</strong> Marks an occasion for next-year regeneration when its dates pass.</p>
              <p><strong>Google sync:</strong> Special hours automatically sync to Google Business Profile. Google supports multiple periods per day, but may have limits (typically 2-3 periods).</p>
              <p><strong>Notes:</strong> Notes appear on your storefront to explain changes to customers. They are not synced to Google Business Profile.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
