/**
 * GA4 surface-scope enforcement.
 *
 * GtagScript's pathname gate decides whether the *initial* page_view fires
 * (it has to — config runs before any API call). This module is the runtime
 * backstop wired into the API singleton bases: the moment a page exercises a
 * tenant/admin/system-scoped service, GA is hard-disabled for the rest of
 * that page load via the official `ga-disable-<MEASUREMENT_ID>` opt-out flag.
 * That catches private surfaces the pathname blocklist misses (unlisted
 * routes, tenant subdomain/custom-domain hosts, future admin areas).
 *
 * One-directional by design: a PUBLIC request never re-enables tracking —
 * tenant pages legitimately call public APIs (e.g. tenant resolve), so scope
 * can only narrow, never widen.
 */

/**
 * Persistent operator marker — `vs_ga_internal` in localStorage. Stamped
 * every time a scoped request disables GA; GtagScript's init reads it so an
 * operator's *subsequent* loads on public surfaces get `send_page_view:false`
 * (no page_view, but queued conversions still flush). Covers the
 * owner-checks-their-own-storefront case after logout or on a later visit.
 * TTL means the browser rejoins the funnel 90 days after the last scoped
 * call — it is refreshed on every operator request.
 */
export const GA_INTERNAL_FLAG = 'vs_ga_internal';
export const GA_INTERNAL_TTL_MS = 90 * 24 * 60 * 60 * 1000;

// Allowlist: request types compatible with GA. public + customer cover the
// acquisition funnel and shopper activity; external (third-party lookups)
// and system (background plumbing like cache refresh) can fire on any
// surface and don't imply private scope. The remaining types — tenant,
// admin, authenticated — only exist for signed-in operator work, so any
// one of them disables GA for the page. That means a logged-in merchant's
// session drops out of tracking even on public pages — intentional: GA here
// measures anonymous acquisition plus shoppers, not operator behavior.
const GA_ALLOWED_REQUEST_TYPES = new Set(['public', 'customer', 'external', 'system']);

export function markSurfaceScope(requestType: string): void {
  if (typeof window === 'undefined') return;
  if (GA_ALLOWED_REQUEST_TYPES.has(requestType)) return;
  const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (!id) return;
  (window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = true;
  try {
    window.localStorage?.setItem(GA_INTERNAL_FLAG, String(Date.now()));
  } catch {
    // Private mode / storage-disabled browsers — the per-load flag above
    // still applies for this page load.
  }
}
