/**
 * Shared display constants and helpers for the prospect queue list
 * (ProspectQueueClient) and its row detail drawer
 * (ProspectQueueDetailDrawer). Lives here so both renderers read the same
 * labels, chip colors, and time formatting without a circular import.
 */

import type { ProspectQueueEntry, ProspectDismissReason } from '@/services/MarketingOpsService';

export const CRISIS_SIGNALS = ['RA_BBB_GRADE_SUPPRESSION', 'RA_UNANSWERED_COMPLAINTS'];

export const SIGNAL_FAMILY_COLORS: Record<string, string> = {
  RA: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  DS: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  WC: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  CP: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  VP: 'bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300',
  INT: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
};

export const SOURCE_KIND_LABELS: Record<string, string> = {
  category_analysis: 'Category Analysis',
  city_category_audit: 'City Category Audit',
  scan_unmatched: 'Scan Unmatched',
  manual: 'Manual',
  intelligence_seek: 'Intelligence Seek',
  category_identification: 'Category Identification',
  directory_lead_gen: 'Get Listed (Lead Gen)',
  public_suggestion: 'Public Suggestion',
  owner_submission: 'Owner Submission',
  gold_standard_candidate: 'Gold Standard Discovery',
  search_batch: 'Search Demand',
  partner_referral: 'Partner Referral',
  intel_report_request: 'Intel Report Request',
};

export const DISMISS_REASONS: ProspectDismissReason[] = ['already_customer', 'bad_fit', 'duplicate', 'unverified_closed', 'other'];

export const SCOPE_LABELS: Record<string, string> = {
  business: 'Business',
  category: 'Category',
  city: 'City',
  intelligence: 'Intelligence',
};

export const SCOPE_BADGE_COLORS: Record<string, string> = {
  business: 'bg-gray-100 text-gray-600 dark:bg-neutral-700 dark:text-gray-300',
  category: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300',
  city: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',
  intelligence: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-900/40 dark:text-fuchsia-300',
};

// Status chip colors — used on 'all'-tab rows and the drawer header (the tab
// no longer labels the row, so the status needs its own marker). Mirrors the
// board lane colors.
export const STATUS_CHIP: Record<string, string> = {
  intake: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  queued: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  verify_then_outreach: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  in_thread: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  hold: 'bg-slate-100 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300',
  campaign_created: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  dismissed: 'bg-gray-100 text-gray-500 dark:bg-neutral-700 dark:text-gray-500',
};

export const STATUS_CHIP_LABEL: Record<string, string> = {
  intake: 'Intake',
  queued: 'Queued',
  verify_then_outreach: 'Verify',
  in_thread: 'In Thread',
  hold: 'Hold',
  campaign_created: 'Created',
  dismissed: 'Dismissed',
};

export const CHANNEL_CHIP: Record<string, string> = {
  call: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  email: 'bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300',
  sms: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300',
  mail: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  form: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-300',
  referral: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  other: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',
};

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay === 1) return 'yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function hasCrisis(signals: string[] | undefined): boolean {
  return !!signals?.some((s) => CRISIS_SIGNALS.includes(s));
}

/** next_touch_at → "due now" / "in Nd" label (proving-ground worklist). */
export function dueLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'due now';
  const d = Math.floor(diffMs / 86400000);
  if (d === 0) return 'today';
  return `in ${d}d`;
}

export function rowBorderClass(entry: ProspectQueueEntry): string {
  if (entry.status !== 'queued') return 'border-gray-200 dark:border-neutral-700';
  const signals = entry.detected_signals ?? [];
  if (hasCrisis(signals)) return 'border-red-300 dark:border-red-800';
  if (signals.length > 0) return 'border-amber-200 dark:border-amber-800';
  return 'border-gray-200 dark:border-neutral-700';
}
