/**
 * Shared utility for computing store open/closed status
 * Handles both regular and special hours with priority given to special hours
 */

function parseTimeToMinutes(time: string): number | null {
  if (!time) return null;
  const parts = time.split(':');
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function minutesToLabel(mins: number, timeZone?: string): string {
  const hour = Math.floor(mins / 60);
  const min = mins % 60;
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 || 12;
  const mmStr = min.toString().padStart(2, '0');
  
  let timeStr = `${hour12}:${mmStr} ${period}`;
  
  // Add timezone abbreviation if timezone is provided
  if (timeZone) {
    try {
      // Create a date at the specified time to get the timezone abbreviation
      const now = new Date();
      const timeInZone = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, min);
      const tzAbbr = new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone,
        timeZoneName: 'short'
      }).formatToParts(timeInZone).find(part => part.type === 'timeZoneName')?.value;
      
      if (tzAbbr && tzAbbr !== timeZone) {
        timeStr += ` ${tzAbbr}`;
      }
    } catch (error) {
      // Fallback: just use the timezone string if abbreviation fails
      timeStr += ` ${timeZone}`;
    }
  }
  
  return timeStr;
}

export interface StoreStatusOccasion {
  key?: string;
  label?: string;
}

export function computeStoreStatus(
  hours: any,
  now: Date = new Date()
): { isOpen: boolean; status: 'open' | 'closed' | 'opening-soon' | 'closing-soon' | 'unlisted'; label: string; occasion?: StoreStatusOccasion } | null {
  if (!hours || typeof hours !== 'object') return null;
  const locale = 'en-US';
  const timeZone: string | undefined = typeof hours.timezone === 'string' ? hours.timezone : undefined;
  const weekday = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', timeZone });
  const todayName = weekday(now);

  const todayDate = now.toLocaleDateString('en-CA', { timeZone }); // YYYY-MM-DD format
  const specialHours = hours.special as any[] | undefined;

  const occasionOf = (sh: any): StoreStatusOccasion | undefined =>
    sh?.holidayKey || sh?.occasionLabel
      ? { key: sh.holidayKey || undefined, label: sh.occasionLabel || undefined }
      : undefined;

  // Compute "now" in target timezone
  const fmt = new Intl.DateTimeFormat('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', timeZone: timeZone });
  const parts = fmt.formatToParts(now);
  const hh = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10);
  const mm = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
  const currentMins = hh * 60 + mm;

  const parseRange = (entry: any): { openM: number; closeM: number } | null => {
    if (!entry) return null;
    const openStr = entry.open || entry.start || entry.from;
    const closeStr = entry.close || entry.end || entry.to;
    const o = parseTimeToMinutes(openStr);
    const c = parseTimeToMinutes(closeStr);
    if (o == null || c == null) return null;
    return { openM: o, closeM: c };
  };

  // Overnight ranges (close earlier than open — e.g. 11:00–03:00) close the
  // next calendar day. The post-midnight segment belongs to the following
  // day, so "open now" is today's own [open, 24:00) segment plus the
  // [00:00, close) tail of yesterday's overnight ranges.
  const isOvernight = (r: { openM: number; closeM: number }) => r.closeM < r.openM;
  const coversNow = (r: { openM: number; closeM: number }) =>
    isOvernight(r) ? currentMins >= r.openM : currentMins >= r.openM && currentMins < r.closeM;
  const carriesIntoNow = (r: { openM: number; closeM: number }) =>
    isOvernight(r) && currentMins < r.closeM;
  const minutesUntilClose = (r: { openM: number; closeM: number }, carried: boolean) =>
    (carried || !isOvernight(r) ? r.closeM : r.closeM + 1440) - currentMins;

  // Multi-day specials (endDate > date) expand into synthetic per-date rows
  // so the per-date precedence + minute-of-day logic below covers continuous
  // intervals and multi-day closures: an open span [date@open, endDate@close)
  // emits [open→24:00) on the start date, [00:00→24:00) on middle dates and
  // [00:00→close) on the end date — each marked `continuous` so labels and
  // until-close point at the real close; a closed span emits an isClosed row
  // per covered date.
  const nextDateStr = (ds: string) => {
    const d = new Date(`${ds}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  const daysBetweenDates = (a: string, b: string) =>
    Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  const weekdayOfDate = (ds: string) =>
    new Date(`${ds}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'long', timeZone: 'UTC' });
  const expandSpecial = (sh: any): any[] => {
    const end = sh.endDate || sh.end_date;
    if (typeof end !== 'string' || !end || end <= sh.date) return [sh];
    if (sh.isClosed) {
      const rows: any[] = [];
      for (let d = sh.date; d <= end; d = nextDateStr(d)) rows.push({ ...sh, date: d });
      return rows;
    }
    const parsed = parseRange(sh);
    if (!parsed) return [sh];
    const continuous = { endDate: end, closeM: parsed.closeM };
    const rows: any[] = [{ ...sh, close: '24:00', continuous }];
    for (let d = nextDateStr(sh.date); d < end; d = nextDateStr(d)) {
      rows.push({ ...sh, date: d, open: '00:00', close: '24:00', continuous });
    }
    rows.push({ ...sh, date: end, open: '00:00', continuous });
    return rows;
  };

  const specialsByDate = new Map<string, any[]>();
  for (const sh of specialHours || []) {
    if (!sh?.date) continue;
    for (const row of expandSpecial(sh)) {
      const list = specialsByDate.get(row.date) || [];
      list.push(row);
      specialsByDate.set(row.date, list);
    }
  }
  const todaySpecials = specialsByDate.get(todayDate) || [];

  // An effective range for a service date — specials carry note/occasion.
  interface DayEntry {
    range: { openM: number; closeM: number };
    note?: string;
    occasion?: StoreStatusOccasion;
    isSpecial?: boolean;
    /** Multi-day continuous span — the real close lives on endDate. */
    continuous?: { endDate: string; closeM: number };
  }

  // Support both old format (hours.Monday = {open, close}) and new format
  // (hours.periods array). Declared before effectiveDayRanges, which calls it.
  const rangesForDay = (name: string): { openM: number; closeM: number }[] => {
    if (hours.periods && Array.isArray(hours.periods)) {
      // New format: periods array
      return hours.periods
        .filter((p: any) => String(p.day).toUpperCase() === name.toUpperCase())
        .map((p: any) => parseRange(p))
        .filter((r: any) => r !== null) as { openM: number; closeM: number }[];
    }
    // Old format: day-based objects (stored keys appear capitalized,
    // uppercase, and lowercase across the different listing shapes)
    const entry = (hours as any)[name] ?? (hours as any)[name.toUpperCase()] ?? (hours as any)[name.toLowerCase()];
    const range = parseRange(entry);
    return range ? [range] : [];
  };

  // Precedence: a non-empty special set for a service date replaces that
  // date's regular schedule entirely (all-closed dates resolve to []); when
  // no specials exist for the date the regular schedule applies.
  const effectiveDayRanges = (dateStr: string, name: string): DayEntry[] => {
    const specials = specialsByDate.get(dateStr) || [];
    if (specials.length > 0) {
      return specials
        .filter(sp => !sp.isClosed)
        .map(sp => ({ range: parseRange(sp)!, note: sp.note, occasion: occasionOf(sp), isSpecial: true, continuous: sp.continuous }))
        .filter(e => e.range !== null);
    }
    return rangesForDay(name).map(range => ({ range }));
  };

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayDate = yesterday.toLocaleDateString('en-CA', { timeZone });

  const todayRanges = effectiveDayRanges(todayDate, todayName);
  const yesterdayRanges = effectiveDayRanges(yesterdayDate, weekday(yesterday));

  // Next opening from `startI` days ahead — special precedence applies to
  // each candidate date, so holiday-closed days are skipped correctly.
  const findNextOpen = (startI = 1): { dayLabel: string; openM: number } | null => {
    for (let i = startI; i <= 7; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      const dateStr = d.toLocaleDateString('en-CA', { timeZone });
      const dayRanges = effectiveDayRanges(dateStr, weekday(d));
      if (dayRanges.length > 0) {
        const dayLabel = i === 1 ? 'tomorrow' : i <= 3 ? `in ${i} days` : weekday(d);
        return { dayLabel, openM: Math.min(...dayRanges.map(r => r.range.openM)) };
      }
    }
    return null;
  };

  const openStatus = (entry: DayEntry, carried: boolean) => {
    const noteText = entry.note ? ` (${entry.note})` : '';
    const suffix = entry.isSpecial ? ' (special hours)' : '';
    const occasion = entry.occasion ? { occasion: entry.occasion } : {};
    // Continuous (multi-day) entries close on the span's end date — the
    // synthetic per-day close (24:00) isn't the real close.
    const cont = entry.continuous;
    const closeM = cont ? cont.closeM : entry.range.closeM;
    const endDays = cont ? daysBetweenDates(todayDate, cont.endDate) : 0;
    const untilClose = cont
      ? endDays * 1440 + closeM - currentMins
      : minutesUntilClose(entry.range, carried);
    const closeDayLabel = !cont
      ? (!carried && isOvernight(entry.range) ? 'tomorrow' : null)
      : endDays === 0
        ? null
        : endDays === 1
          ? 'tomorrow'
          : endDays <= 3
            ? `in ${endDays} days`
            : weekdayOfDate(cont.endDate);
    const closeText = closeDayLabel
      ? `Closes ${closeDayLabel} at ${minutesToLabel(closeM, timeZone)}`
      : `Closes at ${minutesToLabel(closeM, timeZone)}`;
    if (untilClose <= 30) {
      return { isOpen: true, status: 'closing-soon' as const, label: `Closing soon${noteText} • ${closeText}${suffix}`, ...occasion };
    }
    return { isOpen: true, status: 'open' as const, label: `Open now${noteText} • ${closeText}${suffix}`, ...occasion };
  };

  // If any special hour is marked as closed, the store is closed all day.
  // Occasion-keyed closures (holiday_key / occasion_label) name the holiday;
  // every closed-special day also reports the next real opening.
  const closedSpecial = todaySpecials.find((sh: any) => sh.isClosed);
  if (closedSpecial) {
    const note = closedSpecial.note ? ` (${closedSpecial.note})` : '';
    const occasion = occasionOf(closedSpecial);
    const next = findNextOpen(1);
    const reopens = next ? ` • Reopens ${next.dayLabel} at ${minutesToLabel(next.openM, timeZone)}` : '';
    const spanEnd = (closedSpecial.endDate || closedSpecial.end_date) as string | undefined;
    const spanEndLabel = spanEnd && spanEnd > todayDate
      ? (daysBetweenDates(todayDate, spanEnd) === 1 ? 'tomorrow' : weekdayOfDate(spanEnd))
      : null;
    const label = occasion?.label
      ? `Closed for ${occasion.label}${note}${reopens}`
      : spanEndLabel
        ? `Closed through ${spanEndLabel} (special hours)${note}${reopens}`
        : `Closed today (special hours)${note}${reopens}`;
    return { isOpen: false, status: 'closed', label, ...(occasion ? { occasion } : {}) };
  }

  // Check if currently open (today's effective window, then the
  // post-midnight tail of yesterday's effective overnight window)
  for (const entry of todayRanges) {
    if (coversNow(entry.range)) return openStatus(entry, false);
  }
  for (const entry of yesterdayRanges) {
    if (carriesIntoNow(entry.range)) return openStatus(entry, true);
  }

  // Not currently open — check the next opening later today (earliest first)
  for (const entry of [...todayRanges].sort((a, b) => a.range.openM - b.range.openM)) {
    if (currentMins < entry.range.openM) {
      const noteText = entry.note ? ` (${entry.note})` : '';
      const suffix = entry.isSpecial ? ' (special hours)' : '';
      const occasion = entry.occasion ? { occasion: entry.occasion } : {};
      const minutesUntilOpen = entry.range.openM - currentMins;
      if (minutesUntilOpen <= 30) {
        return { isOpen: false, status: 'opening-soon', label: `Opening soon${noteText} • Opens at ${minutesToLabel(entry.range.openM, timeZone)}${suffix}`, ...occasion };
      }
      return { isOpen: false, status: 'closed', label: `Closed now • Opens today at ${minutesToLabel(entry.range.openM, timeZone)}${noteText}${suffix}`, ...occasion };
    }
  }

  // After today's effective ranges, find the next open day within 7 days
  const next = findNextOpen(1);
  if (next) {
    return { isOpen: false, status: 'closed', label: `Closed now • Opens ${next.dayLabel} at ${minutesToLabel(next.openM, timeZone)}` };
  }

  // If no hours found in next 7 days, check if any hours are set at all
  const hasAnyHours = hours.periods ? hours.periods.length > 0 : Object.keys(hours).some(k => k !== 'timezone' && k !== 'special' && hours[k]);
  if (hasAnyHours) {
    return { isOpen: false, status: 'closed', label: 'Closed now • Check hours for details' };
  }

  return { isOpen: false, status: 'unlisted', label: 'Hours not listed yet' };
}

/**
 * Get today's and upcoming special hours for display
 * Returns array of special hours entries for today + next 7 days with labels
 */
export function getTodaySpecialHours(hours: any): Array<{
  date: string;
  end_date?: string | null;
  open?: string;
  close?: string;
  isClosed: boolean;
  note?: string;
  label: 'today' | 'upcoming';
  daysAway?: number;
}> {
  if (!hours || typeof hours !== 'object') return [];

  const now = new Date();
  const timeZone: string | undefined = typeof hours.timezone === 'string' ? hours.timezone : undefined;
  const todayDate = now.toLocaleDateString('en-CA', { timeZone }); // YYYY-MM-DD format

  // Calculate date 7 days from now
  const nextWeek = new Date(now);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const nextWeekDate = nextWeek.toLocaleDateString('en-CA', { timeZone });

  const specialHours = hours.special as any[] | undefined;
  if (!specialHours || !Array.isArray(specialHours)) return [];

  return specialHours
    .filter((sh: any) => {
      // Include today and next 7 days — a multi-day span counts for every
      // date it covers, so an in-progress span (date < today ≤ end) is in.
      const end = sh.end_date || sh.endDate || sh.date;
      return end >= todayDate && sh.date <= nextWeekDate;
    })
    .map((sh: any) => {
      const end = sh.end_date || sh.endDate || sh.date;
      const coversToday = sh.date <= todayDate && end >= todayDate;

      // Calculate days away for upcoming dates
      let daysAway: number | undefined;
      if (!coversToday) {
        const specialDate = new Date(sh.date + 'T00:00:00');
        const todayStart = new Date(todayDate + 'T00:00:00');
        daysAway = Math.ceil((specialDate.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));
      }

      return {
        date: sh.date,
        end_date: sh.end_date ?? sh.endDate ?? null,
        open: sh.open,
        close: sh.close,
        isClosed: sh.isClosed || false,
        note: sh.note,
        label: coversToday ? 'today' as const : 'upcoming' as const,
        daysAway,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date)); // Sort chronologically
}

/**
 * Special-hours entry as carried through profile.hours.special (new fields
 * flow from migration 443 via the GET routes + profile merge).
 */
export interface SpecialHoursEntry {
  date: string; // YYYY-MM-DD
  end_date?: string | null; // YYYY-MM-DD — set when the row spans multiple days
  open?: string | null;
  close?: string | null;
  isClosed: boolean;
  note?: string | null;
  period_index?: number;
  holiday_key?: string | null;
  occasion_label?: string | null;
  recurs_annually?: boolean;
}

export interface OccasionDateGroup {
  date: string;
  entries: SpecialHoursEntry[]; // one per period, ordered by period_index
}

export interface UpcomingOccasion {
  /** Merchant-facing group header — null for ungrouped (one-off) rows. */
  label: string | null;
  dates: OccasionDateGroup[];
  firstDate: string;
}

/**
 * Upcoming special hours grouped for storefront display.
 * - `today`: every period for today (multi-period safe).
 * - `groups`: future dates only. Occasion-labelled rows are always included
 *   (holidays shouldn't expire out of view); ungrouped rows fall out after
 *   `windowDays` (default 45 — widened from the old 7-day window).
 */
export function getUpcomingOccasions(
  hours: any,
  opts: { windowDays?: number } = {},
): { today: SpecialHoursEntry[]; groups: UpcomingOccasion[] } {
  const empty = { today: [] as SpecialHoursEntry[], groups: [] as UpcomingOccasion[] };
  if (!hours || typeof hours !== 'object') return empty;

  const now = new Date();
  const timeZone: string | undefined = typeof hours.timezone === 'string' ? hours.timezone : undefined;
  const todayDate = now.toLocaleDateString('en-CA', { timeZone });

  const windowEnd = new Date(now);
  windowEnd.setDate(windowEnd.getDate() + (opts.windowDays ?? 45));
  const windowEndDate = windowEnd.toLocaleDateString('en-CA', { timeZone });

  const special = hours.special as SpecialHoursEntry[] | undefined;
  if (!Array.isArray(special)) return empty;

  // A multi-day span covering today counts as a today entry.
  const today = special
    .filter(sh => sh.date <= todayDate && (sh.end_date ?? sh.date) >= todayDate)
    .sort((a, b) => (a.period_index ?? 0) - (b.period_index ?? 0));

  // label → Map<date, entries>; ungrouped rows keyed per-date so each stays
  // an independent card like today.
  const byLabel = new Map<string | null, Map<string, SpecialHoursEntry[]>>();
  for (const sh of special) {
    if (sh.date <= todayDate) continue;
    const label = sh.occasion_label || null;
    if (!label && sh.date > windowEndDate) continue;
    const dateMap = byLabel.get(label) ?? new Map<string, SpecialHoursEntry[]>();
    const list = dateMap.get(sh.date) ?? [];
    list.push(sh);
    dateMap.set(sh.date, list);
    byLabel.set(label, dateMap);
  }

  const groups: UpcomingOccasion[] = [];
  for (const [label, dateMap] of byLabel) {
    const dates = [...dateMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, entries]) => ({
        date,
        entries: entries.sort((a, b) => (a.period_index ?? 0) - (b.period_index ?? 0)),
      }));
    // Ungrouped rows render per-date (preserves the old flat look); labelled
    // rows collapse into one occasion block.
    if (label === null) {
      for (const d of dates) groups.push({ label: null, dates: [d], firstDate: d.date });
    } else {
      groups.push({ label, dates, firstDate: dates[0]?.date ?? '' });
    }
  }
  groups.sort((a, b) => a.firstDate.localeCompare(b.firstDate));
  return { today, groups };
}
