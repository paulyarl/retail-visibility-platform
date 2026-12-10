/**
 * Website Host Classification — shared social/builder host sets
 *
 * Classifies a website URL's host as a social/messaging/profile platform
 * (`WC_THIRD_PARTY_DOMAIN`) or a free builder subdomain (`WC_BUILDER_SUBDOMAIN`).
 *
 * The SAME classification must be reached by three consumers, or the signals
 * disagree with each other:
 *   - `triage/signal-extractor.ts` (§5 derived detection)
 *   - `outreach-openers/archetype-selection.ts` (A7 branch)
 *   - `outreach-openers/field-extractors.ts` (A7Fields)
 * So the host sets live here, not inline in any one of them.
 *
 * Matching is SUFFIX-based (host === entry OR host endsWith '.' + entry) so
 * `m.facebook.com`, `api.whatsapp.com`, and `wa.me` all catch.
 *
 * Spec: docs/LocalBiz/WEBSITE_GAP_AUDIT_PLAYBOOK_SPEC.md §3, §5, §7
 * (OQ-4 — host list governance: registry-izing these is deferred until a
 * second non-code consumer exists; for v1 they are code constants.)
 */

// ─── Host sets ───────────────────────────────────────────────────────────

/**
 * Social / messaging / profile platforms. A `website.url` on one of these
 * means "the website field is a social page" — absence-class gap.
 */
export const SOCIAL_PLATFORM_HOSTS: readonly string[] = [
  'facebook.com',
  'instagram.com',
  'wa.me',
  'api.whatsapp.com',
  'whatsapp.com',
  'x.com',
  'twitter.com',
  'tiktok.com',
  'linktr.ee',
  'yelp.com',
  'nextdoor.com',
  't.me',
  'm.me',
  'threads.net',
  'snapchat.com',
];

/**
 * Free builder subdomains. A live page, but no owned domain — absence-class.
 * Note these are SUFFIX entries: `*.wixsite.com` catches `myshop.wixsite.com`.
 */
export const BUILDER_SUBDOMAIN_HOSTS: readonly string[] = [
  'wixsite.com',
  'wordpress.com',
  'godaddysites.com',
  'weebly.com',
  'square.site',
  'business.site',
  'blogspot.com',
  'tripod.com',
  'angelfire.com',
  'homestead.com',
  'webs.com',
  'jimdo.com',
  'site123.me',
  'strikingly.com',
  'webnode.com',
  'myshopify.com',
  'bigcartel.com',
  // UENI free hosted-storefront subdomains (*.ueniweb.com) — confirmed in the
  // wild 2026-12-10 (his-grace-african-grocery-store.ueniweb.com). Absence
  // meant WC_BUILDER_SUBDOMAIN was only ever model-emitted, never derived.
  'ueniweb.com',
];

// ─── Helpers ─────────────────────────────────────────────────────────────

/**
 * Extract a normalized lowercase hostname from a URL. Tolerant of bare hosts
 * without a scheme (audit fields sometimes carry `facebook.com/page`).
 * Returns null when no host can be parsed.
 */
export function hostnameOf(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    // Prepend a scheme when absent so `new URL` accepts a bare host.
    const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const host = new URL(candidate).hostname.toLowerCase();
    // Strip a leading www. so www.facebook.com matches facebook.com.
    return host.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

function hostMatches(host: string, entries: readonly string[]): boolean {
  return entries.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

// ─── Registry cache (migration 385) ──────────────────────────────────────
//
// The code constant sets above are the always-available fallback. Operators
// register newly discovered hosts in `mkt_host_class_registry` (builder or
// social hosts found in the wild — ueniweb.com was the motivating case:
// WC_BUILDER_SUBDOMAIN was model-emitted but never derivable until the host
// was registered). Active rows are merged into these module-level sets by
// HostClassRegistryService.warmHostCache() — async callers warm before
// extraction; the sync classifiers below never do IO.
//
// A DB-registered host can EXTEND the sets but never remove a code constant —
// the fallback sets are the floor.

const extraSocialHosts = new Set<string>();
const extraBuilderHosts = new Set<string>();

/** Merge active registry rows into the classification cache. Called by
 *  HostClassRegistryService.warmHostCache / write paths. Replaces (not
 *  appends to) the extras — deactivations take effect on next warm. */
export function mergeHostRegistryCache(rows: Array<{ host: string; host_class: string }>): void {
  extraSocialHosts.clear();
  extraBuilderHosts.clear();
  for (const row of rows) {
    const host = (row.host ?? '').toLowerCase().trim();
    if (!host) continue;
    if (row.host_class === 'builder_subdomain') extraBuilderHosts.add(host);
    else if (row.host_class === 'social_platform') extraSocialHosts.add(host);
  }
}

/** Current effective host sets (constants ∪ registry cache) — exposed for tests. */
export function effectiveSocialHosts(): string[] {
  return [...SOCIAL_PLATFORM_HOSTS, ...extraSocialHosts];
}
export function effectiveBuilderHosts(): string[] {
  return [...BUILDER_SUBDOMAIN_HOSTS, ...extraBuilderHosts];
}

/** True when the host is a social/messaging/profile platform. */
export function isSocialPlatformHost(url: string | null | undefined): boolean {
  const host = hostnameOf(url);
  return host !== null && hostMatches(host, effectiveSocialHosts());
}

/** True when the host is a free builder subdomain. */
export function isBuilderSubdomainHost(url: string | null | undefined): boolean {
  const host = hostnameOf(url);
  return host !== null && hostMatches(host, effectiveBuilderHosts());
}

/** Human-readable platform name for a third-party host (e.g. "Facebook"). */
export function thirdPartyPlatformLabel(url: string | null | undefined): string | null {
  const host = hostnameOf(url);
  if (!host) return null;
  const LABELS: Record<string, string> = {
    'facebook.com': 'Facebook',
    'instagram.com': 'Instagram',
    'wa.me': 'WhatsApp',
    'api.whatsapp.com': 'WhatsApp',
    'whatsapp.com': 'WhatsApp',
    'x.com': 'X',
    'twitter.com': 'Twitter',
    'tiktok.com': 'TikTok',
    'linktr.ee': 'Linktree',
    'yelp.com': 'Yelp',
    'nextdoor.com': 'Nextdoor',
    't.me': 'Telegram',
    'm.me': 'Messenger',
    'threads.net': 'Threads',
    'snapchat.com': 'Snapchat',
  };
  for (const entry of SOCIAL_PLATFORM_HOSTS) {
    if (host === entry || host.endsWith(`.${entry}`)) return LABELS[entry] ?? entry;
  }
  return null;
}
