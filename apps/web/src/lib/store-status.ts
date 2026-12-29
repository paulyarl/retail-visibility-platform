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
 * Tailwind tints for status-aware row chrome (e.g. the "Today" row in
 * BusinessHoursCollapsible), keyed by the Mantine color names in
 * STATUS_CONFIG and OCCASION_CONFIG — same palette HoursStatusMessage maps
 * to message boxes. `blue` doubles as the neutral default.
 */
export interface StatusRowTone {
  /** Container background + border. */
  box: string;
  /** Day-name / primary text. */
  day: string;
  /** The "Today" chip. */
  chip: string;
  /** Time / secondary text. */
  time: string;
}

export const STATUS_ROW_TONES: Record<string, StatusRowTone> = {
  green: {
    box: 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800',
    day: 'text-green-900 dark:text-green-100',
    chip: 'bg-green-100 dark:bg-green-800 text-green-800 dark:text-green-200',
    time: 'text-green-700 dark:text-green-300',
  },
  red: {
    box: 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800',
    day: 'text-red-900 dark:text-red-100',
    chip: 'bg-red-100 dark:bg-red-800 text-red-800 dark:text-red-200',
    time: 'text-red-700 dark:text-red-300',
  },
  orange: {
    box: 'bg-orange-50 dark:bg-orange-900/20 border-orange-200 dark:border-orange-800',
    day: 'text-orange-900 dark:text-orange-100',
    chip: 'bg-orange-100 dark:bg-orange-800 text-orange-800 dark:text-orange-200',
    time: 'text-orange-700 dark:text-orange-300',
  },
  blue: {
    box: 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800',
    day: 'text-blue-900 dark:text-blue-100',
    chip: 'bg-blue-100 dark:bg-blue-800 text-blue-800 dark:text-blue-200',
    time: 'text-blue-700 dark:text-blue-300',
  },
  grape: {
    box: 'bg-violet-50 dark:bg-violet-900/20 border-violet-200 dark:border-violet-800',
    day: 'text-violet-900 dark:text-violet-100',
    chip: 'bg-violet-100 dark:bg-violet-800 text-violet-800 dark:text-violet-200',
    time: 'text-violet-700 dark:text-violet-300',
  },
  teal: {
    box: 'bg-teal-50 dark:bg-teal-900/20 border-teal-200 dark:border-teal-800',
    day: 'text-teal-900 dark:text-teal-100',
    chip: 'bg-teal-100 dark:bg-teal-800 text-teal-800 dark:text-teal-200',
    time: 'text-teal-700 dark:text-teal-300',
  },
  indigo: {
    box: 'bg-indigo-50 dark:bg-indigo-900/20 border-indigo-200 dark:border-indigo-800',
    day: 'text-indigo-900 dark:text-indigo-100',
    chip: 'bg-indigo-100 dark:bg-indigo-800 text-indigo-800 dark:text-indigo-200',
    time: 'text-indigo-700 dark:text-indigo-300',
  },
  pink: {
    box: 'bg-pink-50 dark:bg-pink-900/20 border-pink-200 dark:border-pink-800',
    day: 'text-pink-900 dark:text-pink-100',
    chip: 'bg-pink-100 dark:bg-pink-800 text-pink-800 dark:text-pink-200',
    time: 'text-pink-700 dark:text-pink-300',
  },
  dark: {
    box: 'bg-neutral-100 dark:bg-neutral-800 border-neutral-300 dark:border-neutral-600',
    day: 'text-neutral-800 dark:text-neutral-100',
    chip: 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200',
    time: 'text-neutral-600 dark:text-neutral-300',
  },
  gray: {
    box: 'bg-neutral-50 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700',
    day: 'text-neutral-700 dark:text-neutral-100',
    chip: 'bg-neutral-100 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300',
    time: 'text-neutral-500 dark:text-neutral-400',
  },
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
