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

export function computeStoreStatus(hours: any): { isOpen: boolean; status: 'open' | 'closed' | 'opening-soon' | 'closing-soon'; label: string } | null {
  if (!hours || typeof hours !== 'object') return null;
  //console.log('[StoreStatus] hours', JSON.stringify(hours, null, 2));
  const now = new Date();
  const locale = 'en-US';
  const timeZone: string | undefined = typeof hours.timezone === 'string' ? hours.timezone : undefined;
  const weekday = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', timeZone });
  const todayName = weekday(now);
  
  // Check for special hours (they can override or extend regular hours)
  const todayDate = now.toLocaleDateString('en-CA', { timeZone }); // YYYY-MM-DD format
  const specialHours = hours.special as any[] | undefined;
  const todaySpecials = specialHours?.filter((sh: any) => sh.date === todayDate) || [];
  
  // console.log('[StoreStatus] Checking hours for tenant:', {
  //   todayDate,
  //   todayName,
  //   specialHoursCount: specialHours?.length || 0,
  //   todaySpecialsCount: todaySpecials.length,
  //   todaySpecials: todaySpecials.map(sh => ({ date: sh.date, isClosed: sh.isClosed, note: sh.note }))
  // });
  
  // If any special hour is marked as closed, the store is closed all day
  const closedSpecial = todaySpecials.find((sh: any) => sh.isClosed);
  //console.log(`[StoreStatus] closedSpecial`, closedSpecial);
  if (closedSpecial) {
    const note = closedSpecial.note ? ` (${closedSpecial.note})` : '';
    // console.log('[StoreStatus] Store closed due to special hours:', closedSpecial);
    return { isOpen: false, status: 'closed', label: `Closed today (special hours)${note}` };
  }
  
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

  // Check both regular and special hours for today
  // Support both old format (hours.Monday = {open, close}) and new format (hours.periods array)
  let regularRanges: { openM: number; closeM: number }[] = [];
  
  if (hours.periods && Array.isArray(hours.periods)) {
    // New format: periods array
    const todayPeriods = hours.periods.filter((p: any) => p.day === todayName.toUpperCase());
    regularRanges = todayPeriods.map((p: any) => parseRange(p)).filter((r: any) => r !== null) as { openM: number; closeM: number }[];
  } else {
    // Old format: day-based objects
    const regularToday = (hours as any)[todayName];
    const range = parseRange(regularToday);
    if (range) regularRanges = [range];
  }
  
  const specialRanges = todaySpecials.map(sp => ({ range: parseRange(sp), note: sp.note })).filter(sr => sr.range !== null);
  //console.log('[StoreStatus] specialRanges', specialRanges);
  // Check if currently open in regular hours (any period)
  for (const range of regularRanges) {
    if (currentMins >= range.openM && currentMins < range.closeM) {
      // Check if closing soon (within 30 minutes)
      const minutesUntilClose = range.closeM - currentMins;
      if (minutesUntilClose <= 30) {
        return { isOpen: true, status: 'closing-soon', label: `Closing soon • Closes at ${minutesToLabel(range.closeM, timeZone)}` };
      }
      return { isOpen: true, status: 'open', label: `Open now • Closes at ${minutesToLabel(range.closeM, timeZone)}` };
    }
  }
  
  // Check if currently open in any special hours
  for (const { range, note } of specialRanges) {
    if (range && currentMins >= range.openM && currentMins < range.closeM) {
      const noteText = note ? ` (${note})` : '';
      // Check if closing soon (within 30 minutes)
      const minutesUntilClose = range.closeM - currentMins;
      if (minutesUntilClose <= 30) {
        return { isOpen: true, status: 'closing-soon', label: `Closing soon${noteText} • Closes at ${minutesToLabel(range.closeM, timeZone)} (special hours)` };
      }
      return { isOpen: true, status: 'open', label: `Open now${noteText} • Closes at ${minutesToLabel(range.closeM, timeZone)} (special hours)` };
    }
  }
  
  // Not currently open - check when we open next today
  // Priority: Special hours first, then regular hours
  for (const { range, note } of specialRanges) {
    if (range && currentMins < range.openM) {
      const noteText = note ? ` (${note})` : '';
      // Check if opening soon (within 30 minutes)
      const minutesUntilOpen = range.openM - currentMins;
      if (minutesUntilOpen <= 30) {
        return { isOpen: false, status: 'opening-soon', label: `Opening soon${noteText} • Opens at ${minutesToLabel(range.openM, timeZone)} (special hours)` };
      }
      return { isOpen: false, status: 'closed', label: `Closed • Opens today at ${minutesToLabel(range.openM, timeZone)}${noteText} (special hours)` };
    }
  }
  
  // Check regular hours if no special hours apply
  for (const range of regularRanges) {
    if (currentMins < range.openM) {
      // Check if opening soon (within 30 minutes)
      const minutesUntilOpen = range.openM - currentMins;
      if (minutesUntilOpen <= 30) {
        return { isOpen: false, status: 'opening-soon', label: `Opening soon • Opens at ${minutesToLabel(range.openM, timeZone)}` };
      }
      return { isOpen: false, status: 'closed', label: `Closed • Opens today at ${minutesToLabel(range.openM, timeZone)}` };
    }
  }
  
  // After both regular and special hours close, find next open day
  // Find next open day within next 7 days
  for (let i = 1; i <= 7; i++) {
    const d = new Date(now);
    d.setDate(now.getDate() + i);
    const name = weekday(d);
    
    let dayRanges: { openM: number; closeM: number }[] = [];
    
    if (hours.periods && Array.isArray(hours.periods)) {
      // New format: periods array
      const dayPeriods = hours.periods.filter((p: any) => p.day === name.toUpperCase());
      dayRanges = dayPeriods.map((p: any) => parseRange(p)).filter((r: any) => r !== null) as { openM: number; closeM: number }[];
    } else {
      // Old format: day-based objects
      const dayHours = (hours as any)[name];
      const range = parseRange(dayHours);
      if (range) dayRanges = [range];
    }
    
    if (dayRanges.length > 0) {
      const dayLabel = i === 1 ? 'tomorrow' : name;
      const earliestOpen = Math.min(...dayRanges.map(r => r.openM));
      return { isOpen: false, status: 'closed', label: `Closed • Opens ${dayLabel} at ${minutesToLabel(earliestOpen, timeZone)}` };
    }
  }
  
  // If no hours found in next 7 days, check if any hours are set at all
  const hasAnyHours = hours.periods ? hours.periods.length > 0 : Object.keys(hours).some(k => k !== 'timezone' && k !== 'special' && hours[k]);
  if (hasAnyHours) {
    return { isOpen: false, status: 'closed', label: 'Closed • Check hours for details' };
  }

  return { isOpen: false, status: 'closed', label: 'Closed' };
}

/**
 * Get today's and upcoming special hours for display
 * Returns array of special hours entries for today + next 7 days with labels
 */
export function getTodaySpecialHours(hours: any): Array<{
  date: string;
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
      // Include today and next 7 days
      return sh.date >= todayDate && sh.date <= nextWeekDate;
    })
    .map((sh: any) => {
      const isToday = sh.date === todayDate;
      
      // Calculate days away for upcoming dates
      let daysAway: number | undefined;
      if (!isToday) {
        const specialDate = new Date(sh.date + 'T00:00:00');
        const todayStart = new Date(todayDate + 'T00:00:00');
        daysAway = Math.ceil((specialDate.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));
      }
      
      return {
        date: sh.date,
        open: sh.open,
        close: sh.close,
        isClosed: sh.isClosed || false,
        note: sh.note,
        label: isToday ? 'today' as const : 'upcoming' as const,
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

  const today = special
    .filter(sh => sh.date === todayDate)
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
