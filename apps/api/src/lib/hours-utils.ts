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
  
  // Add timezone abbreviation if timezone is provided
  if (timeZone) {
    try {
      const tzAbbrev = new Intl.DateTimeFormat('en-US', { 
        timeZone, 
        timeZoneName: 'short' 
      }).formatToParts(new Date()).find(part => part.type === 'timeZoneName')?.value;
      return `${hour12}:${mmStr} ${period} ${tzAbbrev || timeZone}`;
    } catch (e) {
      // Fallback to timezone string if abbreviation fails
      return `${hour12}:${mmStr} ${period} ${timeZone}`;
    }
  }
  
  return `${hour12}:${mmStr} ${period}`;
}

export function computeStoreStatus(hours: any): { isOpen: boolean; status: 'open' | 'closed' | 'opening-soon' | 'closing-soon'; label: string } | null {
  if (!hours || typeof hours !== 'object') return null;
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

  const openStatus = (range: { openM: number; closeM: number }, carried: boolean, noteText = '', suffix = '') => {
    const untilClose = minutesUntilClose(range, carried);
    if (untilClose <= 30) {
      return { isOpen: true, status: 'closing-soon' as const, label: `Closing soon${noteText} • Closes at ${minutesToLabel(range.closeM, timeZone)}${suffix}` };
    }
    return { isOpen: true, status: 'open' as const, label: `Open now${noteText} • Closes at ${minutesToLabel(range.closeM, timeZone)}${suffix}` };
  };

  // Check both regular and special hours for today
  // Support both old format (hours.Monday = {open, close}) and new format (hours.periods array)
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

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayDate = yesterday.toLocaleDateString('en-CA', { timeZone });

  const regularRanges = rangesForDay(todayName);
  const yesterdayRegularRanges = rangesForDay(weekday(yesterday));

  const specialRanges = todaySpecials.map(sp => ({ range: parseRange(sp), note: sp.note })).filter(sr => sr.range !== null);
  const yesterdaySpecialRanges = (specialHours?.filter((sh: any) => sh.date === yesterdayDate && !sh.isClosed) || [])
    .map(sp => ({ range: parseRange(sp), note: sp.note }))
    .filter(sr => sr.range !== null);

  // Check if currently open in regular hours (today's window, then the
  // post-midnight tail of yesterday's overnight window)
  for (const range of regularRanges) {
    if (coversNow(range)) return openStatus(range, false);
  }
  for (const range of yesterdayRegularRanges) {
    if (carriesIntoNow(range)) return openStatus(range, true);
  }

  // Check if currently open in any special hours (same overnight split)
  for (const { range, note } of specialRanges) {
    if (range && coversNow(range)) {
      return openStatus(range, false, note ? ` (${note})` : '', ' (special hours)');
    }
  }
  for (const { range, note } of yesterdaySpecialRanges) {
    if (range && carriesIntoNow(range)) {
      return openStatus(range, true, note ? ` (${note})` : '', ' (special hours)');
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

    const dayRanges = rangesForDay(name);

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
