/**
 * Display label for curated review dates.
 *
 * `review_date` is month-precision (YYYY-MM-DD, day always 01 for relative
 * source labels like "a year ago"), so the public surface renders a computed
 * relative label — "a month ago", "5 months ago", "a year ago" — that stays
 * truthful as time passes. When only a verbatim source label exists
 * (unparseable date text), it is shown as-is.
 */

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export function reviewDateLabel(
  reviewDate: string | null | undefined,
  fallbackLabel?: string | null,
): string | null {
  if (!reviewDate) return fallbackLabel ?? null;
  const m = /^(\d{4})-(\d{2})/.exec(reviewDate);
  if (!m) return fallbackLabel ?? reviewDate;
  const year = Number(m[1]);
  const month = Number(m[2]); // 1-12
  if (month < 1 || month > 12) return fallbackLabel ?? reviewDate;

  const now = new Date();
  const monthsAgo = (now.getFullYear() * 12 + now.getMonth() + 1) - (year * 12 + month);

  if (monthsAgo <= 0) return `${MONTH_NAMES[month - 1]} ${year}`;
  if (monthsAgo === 1) return 'a month ago';
  if (monthsAgo < 12) return `${monthsAgo} months ago`;
  const years = Math.floor(monthsAgo / 12);
  return years === 1 ? 'a year ago' : `${years} years ago`;
}
