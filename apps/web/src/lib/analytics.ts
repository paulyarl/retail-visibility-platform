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
