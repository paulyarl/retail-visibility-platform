/**
 * Public funnel analytics — thin safe wrapper over gtag.
 *
 * GA4 (GtagScript) only loads when NEXT_PUBLIC_GA_MEASUREMENT_ID is set and
 * the path isn't skipped, so every call must no-op silently elsewhere
 * (dev, preview, authenticated surfaces).
 *
 * Event taxonomy for the restructure measurement pass (Slice 4 follow-up):
 *   cta_click             { page, label, destination }  — primary/secondary CTAs
 *   feature_detail_click  { from, to }                  — /features → /features/*
 *   pricing_anchor_click  { page }                      — #pricing anchor visits
 *
 * Conversion (GA4 key-event candidates): sign_up, claim_completed,
 *   claim_request_submitted, lead_form_submitted. These go through
 *   emitConversionEvent, NOT trackPublicEvent: conversions complete on
 *   surfaces where gtag may be unconfigured (skipped path like /onboarding)
 *   or disabled (ga-scope's ga-disable flag after an authenticated request,
 *   e.g. a signed-in owner claiming their listing). When the tag is not live
 *   the event is queued in localStorage and drained by GtagScript's init on
 *   the next tracked page load — same browser, so the _ga client matches.
 */

export function trackPublicEvent(
  event: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (typeof window === 'undefined') return;
  const gtag = (window as any).gtag;
  if (typeof gtag !== 'function') return;
  try {
    gtag('event', event, params ?? {});
  } catch {
    // Analytics must never break UX.
  }
}

/** localStorage key GtagScript's init drains into gtag events. */
export const GA_PENDING_EVENTS_KEY = 'vs_pending_ga_events';

interface PendingGaEvent {
  event: string;
  params: Record<string, string | number | boolean | undefined>;
  ts: number;
}

/** Append a conversion event for GtagScript's init to flush on a tracked load. */
export function queueGaEvent(
  event: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage?.getItem(GA_PENDING_EVENTS_KEY);
    const queue: PendingGaEvent[] = raw ? JSON.parse(raw) : [];
    queue.push({ event, params: params ?? {}, ts: Date.now() });
    window.localStorage?.setItem(GA_PENDING_EVENTS_KEY, JSON.stringify(queue));
  } catch {
    // Analytics must never break UX (private mode can throw on access).
  }
}

/**
 * Fire a conversion event now if the tag is live on this page, else queue it.
 * `window.__vs_ga_live` is set by GtagScript's init after gtag('config') runs
 * — on skipped paths gtag exists but has no configured target, so the flag,
 * not the function, decides. The ga-disable flag covers the per-load case
 * (authenticated request already ran on a tracked page).
 */
export function emitConversionEvent(
  event: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (typeof window === 'undefined') return;
  const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const live =
    (window as any).__vs_ga_live === true &&
    !(id && (window as any)[`ga-disable-${id}`]);
  if (live) {
    trackPublicEvent(event, params);
  } else {
    queueGaEvent(event, params);
  }
}
