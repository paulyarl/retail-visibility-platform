/**
 * Store status vocabulary — the single source for the four-state machine's
 * types and visual config. `HoursStatusBadge` renders this config; services
 * and hooks share the StoreStatus contract. Keys in OCCASION_CONFIG come
 * from shared/holiday-presets.json (holiday_key) — a closed dictionary.
 */

export type HoursStatus = 'open' | 'closed' | 'opening-soon' | 'closing-soon' | 'unlisted' | null;

export interface StatusOccasion {
  key?: string;
  label?: string;
}

export interface StoreStatus {
  isOpen: boolean;
  status: 'open' | 'closed' | 'opening-soon' | 'closing-soon' | 'unlisted';
  label: string;
  occasion?: StatusOccasion;
}

export interface HoursStatusData {
  status: HoursStatus;
  label?: string;
  occasion?: StatusOccasion;
}

export interface StatusVisualConfig {
  color: string;
  variant: 'light' | 'filled' | 'outline' | 'dot';
  emoji: string;
  defaultLabel: string;
  animation: string;
}

export const STATUS_CONFIG: Record<string, StatusVisualConfig> = {
  open: {
    color: 'green',
    variant: 'light',
    emoji: '🟢',
    defaultLabel: 'Open',
    animation: 'animate-pulse',
  },
  closed: {
    color: 'red',
    variant: 'light',
    emoji: '🔴',
    defaultLabel: 'Closed',
    animation: 'animate-bounce',
  },
  'opening-soon': {
    color: 'blue',
    variant: 'filled',
    emoji: '🟡',
    defaultLabel: 'Opening',
    animation: 'vs-soon-ping',
  },
  'closing-soon': {
    color: 'orange',
    variant: 'filled',
    emoji: '🟡',
    defaultLabel: 'Closing',
    animation: 'vs-soon-ping-urgent',
  },
  unlisted: {
    color: 'gray',
    variant: 'light',
    emoji: '⚪',
    defaultLabel: 'No hours',
    animation: '',
  },
};

/** Fallback visual for occasion rows without a keyed holiday (custom occasions). */
export const OCCASION_DEFAULT: StatusVisualConfig = {
  color: 'grape',
  variant: 'filled',
  emoji: '✨',
  defaultLabel: '',
  animation: 'vs-twinkle',
};

/**
 * Holiday visuals keyed by holiday_presets holiday_key (us_federal,
 * retail_season, winter_holidays packs). Occasions reuse the twinkle
 * animation — a state of their own, not a recolor of closed.
 */
export const OCCASION_CONFIG: Record<string, Partial<StatusVisualConfig> & { emoji: string; defaultLabel: string }> = {
  new_years_day:    { emoji: '🎉', defaultLabel: "New Year's Day",      color: 'grape'  },
  new_years_eve:    { emoji: '🎉', defaultLabel: "New Year's Eve",      color: 'grape'  },
  christmas_day:    { emoji: '🎄', defaultLabel: 'Christmas Day',       color: 'teal'   },
  christmas_eve:    { emoji: '🎄', defaultLabel: 'Christmas Eve',       color: 'teal'   },
  thanksgiving:     { emoji: '🦃', defaultLabel: 'Thanksgiving',        color: 'orange' },
  black_friday:     { emoji: '🛍️', defaultLabel: 'Black Friday',        color: 'dark'   },
  cyber_monday:     { emoji: '💻', defaultLabel: 'Cyber Monday',        color: 'indigo' },
  independence_day: { emoji: '🎆', defaultLabel: 'Independence Day',    color: 'red'    },
  halloween:        { emoji: '🎃', defaultLabel: 'Halloween',           color: 'orange' },
  valentines_day:   { emoji: '❤️', defaultLabel: "Valentine's Day",     color: 'pink'   },
  mothers_day:      { emoji: '💐', defaultLabel: "Mother's Day",        color: 'pink'   },
  fathers_day:      { emoji: '👔', defaultLabel: "Father's Day",        color: 'blue'   },
  memorial_day:     { emoji: '🇺🇸', defaultLabel: 'Memorial Day',        color: 'blue'   },
  mlk_day:          { emoji: '🇺🇸', defaultLabel: 'MLK Jr. Day',         color: 'blue'   },
  presidents_day:   { emoji: '🇺🇸', defaultLabel: 'Presidents Day',      color: 'blue'   },
  juneteenth:       { emoji: '🇺🇸', defaultLabel: 'Juneteenth',          color: 'blue'   },
  labor_day:        { emoji: '🇺🇸', defaultLabel: 'Labor Day',           color: 'blue'   },
  columbus_day:     { emoji: '🇺🇸', defaultLabel: "Indigenous Peoples' Day", color: 'blue' },
  veterans_day:     { emoji: '🇺🇸', defaultLabel: 'Veterans Day',        color: 'blue'   },
};

/**
 * Resolve the visual for a status. Occasion-bearing statuses (holiday or
 * custom-occasion special hours) render the occasion theme; everything
 * else renders the four-state config.
 */
export function resolveStatusVisual(status: { status?: HoursStatus; occasion?: StatusOccasion } | null | undefined): {
  config: StatusVisualConfig;
  label: string;
} | null {
  if (!status?.status) return null;
  const base = STATUS_CONFIG[status.status];
  if (!base) return null;

  if (status.occasion) {
    const keyed = OCCASION_CONFIG[status.occasion.key || ''];
    const config: StatusVisualConfig = { ...OCCASION_DEFAULT, ...(keyed || {}) };
    return { config, label: status.occasion.label || config.defaultLabel || base.defaultLabel };
  }

  return { config: base, label: base.defaultLabel };
}
