/**
 * canonical-nap — the single answer to "what is this campaign's NAP".
 *
 * NAP is the load-bearing identity record: it feeds the seed gate, the
 * Identity Packet, call/manual scripts, prompt merge fields, postal mailers,
 * and the verify-record write path. Before this module existed, every
 * consumer re-implemented its own partial fallback chain, which is how the
 * Verify Record modal could show empty City/State while Overview composed
 * the same values into its address string — the packet never implemented
 * the resolution at all.
 *
 * Two consumption modes:
 *
 *   resolveCampaignNap(campaign, auditData?, opts?) → ResolvedNap
 *     Per-field precedence — the campaign's structured columns win (operator
 *     truth), then the audit's canonical NAP (nap_consistency for
 *     business_analysis, the structured `nap` block for
 *     category_identification), then audit_metadata
 *     matched/requested business, then components parsed out of a combined
 *     canonical_address string via addressParser. The campaign's market
 *     scope (city/state) is a LAST resort and gated behind
 *     `marketScopeFallback` — display/prefill callers want the hint, the
 *     seed gate's incomplete_nap check does not (a guessed city must not
 *     silently seed).
 *
 *   formatNapAddress(resolved | parts, opts?) → "street, city, state, zip"
 *     Single-line composition for call scripts, merge fields, and payloads.
 *     Replaces the three identical formatAddress copies in
 *     OutreachIntelligenceService / CallScriptService /
 *     ManualOutreachScriptService.
 *
 * Matching surfaces that deliberately do NOT use this: NAP-match confidence
 * (DirectorySeedCampaignLinkService) compares stored identity fields — a
 * guessed city would inflate the match — and seed→campaign spawn paths read
 * from the listing, not the campaign.
 */

import { addressParser } from './address-parser';

/** The mkt_campaigns_list subset the resolver reads. */
export interface CampaignNapSource {
  business_name?: string | null;
  phone?: string | null;
  website_url?: string | null;
  /** The campaign's business contact email (mkt_campaigns_list.email). */
  email?: string | null;
  address_line1?: string | null;
  address_line2?: string | null;
  address_city?: string | null;
  address_state?: string | null;
  address_zip?: string | null;
  /** Market scope — consulted only when `marketScopeFallback` is on. */
  city?: string | null;
  state?: string | null;
}

/** The audit_data subset the resolver reads (loose — audits are JSONB). */
export interface NapAuditData {
  audit_metadata?: {
    matched_business?: {
      business_name?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      phone?: string | null;
      website?: string | null;
      email?: string | null;
    } | null;
    requested_business?: {
      business_name?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      phone?: string | null;
    } | null;
  } | null;
  nap_consistency?: {
    canonical_name?: string | null;
    canonical_address?: string | null;
    canonical_phone?: string | null;
    canonical_city?: string | null;
    canonical_state?: string | null;
    canonical_zip?: string | null;
    canonical_email?: string | null;
  } | null;
  /**
   * category_identification audits emit a structured `nap` block (see
   * validators/category-identification.schema.ts). Read as a fallback tier
   * after nap_consistency — only one audit shape is present per audit row.
   */
  nap?: {
    canonical_name?: string | null;
    address_line1?: string | null;
    address_line2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    phone?: string | null;
    website?: string | null;
    email?: string | null;
  } | null;
  website?: { url?: string | null } | null;
}

export interface ResolvedNap {
  name: string | null;
  /**
   * Street line only. When the only address source is a combined string
   * (canonical_address / matched.address / requested.address), the street
   * component is extracted via addressParser — falling back to the first
   * comma segment when the string isn't parseable.
   */
  address: string | null;
  address2: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  phone: string | null;
  website: string | null;
  /**
   * The business's published contact email — campaign record first, then
   * the audit's observed email (nap_consistency.canonical_email /
   * nap.email / matched_business.email). Feeds the seed's bound owner
   * contact and the listing's public email — same rail as phone.
   */
  email: string | null;
  /** The combined source the street was extracted from; null when a structured column supplied it. */
  combinedAddress: string | null;
}

export interface ResolveNapOptions {
  /**
   * Allow the campaign's market scope (city/state) to fill business city/state
   * when nothing else knows them. Default false — the market is a hint, not a
   * fact about the business (the business may sit in a neighboring town).
   */
  marketScopeFallback?: boolean;
}

const clean = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
};

/**
 * Scan/queue intake writes sentinel streets ("Address not available") when
 * no street was found. They are placeholders, not addresses — treat them
 * as absent so they never render as a street or satisfy a fill-null gate.
 */
const PLACEHOLDER_STREET =
  /^(address\s+not\s+available|address\s+unavailable|unknown\s+address|no\s+address\s+on\s+file|n\/?a)$/i;
const cleanStreet = (v: unknown): string | null => {
  const s = clean(v);
  return s && PLACEHOLDER_STREET.test(s) ? null : s;
};

export function resolveCampaignNap(
  campaign: CampaignNapSource | null | undefined,
  auditData?: NapAuditData | null,
  opts?: ResolveNapOptions,
): ResolvedNap {
  const c = campaign ?? {};
  const meta = auditData?.audit_metadata ?? {};
  const nap = auditData?.nap_consistency ?? {};
  const catNap = auditData?.nap ?? {};
  const matched = meta.matched_business ?? {};
  const requested = meta.requested_business ?? {};

  // The audit's combined address strings, in authority order. Parsed once;
  // its components are a fallback tier for street/city/state/zip.
  const combinedAddress =
    clean(nap.canonical_address) ?? clean(matched.address) ?? clean(requested.address);
  const parsed =
    combinedAddress ? addressParser.parseComponents(combinedAddress) : null;
  // Unparseable combined strings still carry the street before the first
  // comma (same heuristic the seed path used before this module existed).
  const streetFromCombined = combinedAddress
    ? cleanStreet(parsed?.address_line1) ?? cleanStreet(combinedAddress.split(',')[0])
    : null;

  const scopeCity = opts?.marketScopeFallback ? clean(c.city) : null;
  const scopeState = opts?.marketScopeFallback ? clean(c.state) : null;

  return {
    name:
      clean(c.business_name) ??
      clean(nap.canonical_name) ??
      clean(catNap.canonical_name) ??
      clean(matched.business_name) ??
      clean(requested.business_name),
    address:
      cleanStreet(c.address_line1) ??
      cleanStreet(catNap.address_line1) ??
      streetFromCombined,
    address2:
      clean(c.address_line2) ??
      cleanStreet(catNap.address_line2) ??
      clean(parsed?.address_line2),
    city:
      clean(c.address_city) ??
      clean(nap.canonical_city) ??
      clean(catNap.city) ??
      clean(matched.city) ??
      clean(parsed?.city) ??
      clean(requested.city) ??
      scopeCity,
    state:
      clean(c.address_state) ??
      clean(nap.canonical_state) ??
      clean(catNap.state) ??
      clean(matched.state) ??
      clean(parsed?.state) ??
      clean(requested.state) ??
      scopeState,
    zip:
      clean(c.address_zip) ??
      clean(nap.canonical_zip) ??
      clean(catNap.postal_code) ??
      clean(parsed?.postal_code),
    phone:
      clean(c.phone) ??
      clean(nap.canonical_phone) ??
      clean(catNap.phone) ??
      clean(matched.phone) ??
      clean(requested.phone),
    website:
      clean(c.website_url) ??
      clean(auditData?.website?.url) ??
      clean(catNap.website) ??
      clean(matched.website),
    email:
      clean(c.email) ??
      clean(nap.canonical_email) ??
      clean(catNap.email) ??
      clean(matched.email),
    combinedAddress:
      cleanStreet(c.address_line1) ?? cleanStreet(catNap.address_line1)
        ? null
        : combinedAddress,
  };
}

/**
 * extractAuditSocialProfiles — pull every social-profile {platform,url} an
 * audit payload carries, regardless of which schema slot the analyst used.
 *
 * Audits surface social links in many places: cat-id emits
 * digital_footprint.social_profiles / platforms_found; business_analysis
 * emits platforms.facebook.profile_url, channels_scanned, sources,
 * render_controls.business_profile_url, and observed_assets.source_url.
 * Reading only one slot silently drops the rest — this walks the known
 * containers and keeps entries whose URL host (or explicit platform label)
 * is a recognized social network.
 *
 * render_controls.control_url is deliberately excluded — it points at a
 * DIFFERENT (control) business's profile.
 */
const SOCIAL_HOST_PLATFORM: Record<string, string> = {
  'facebook.com': 'facebook',
  'fb.com': 'facebook',
  'fb.me': 'facebook',
  'instagram.com': 'instagram',
  'tiktok.com': 'tiktok',
  'twitter.com': 'twitter',
  'x.com': 'x',
  'linkedin.com': 'linkedin',
  'youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'threads.net': 'threads',
  'threads.com': 'threads',
  'snapchat.com': 'snapchat',
  'pinterest.com': 'pinterest',
  'nextdoor.com': 'nextdoor',
};

const SOCIAL_PLATFORM_LABELS = new Set(Object.values(SOCIAL_HOST_PLATFORM));

const normSocialUrl = (url: string): string =>
  url.trim().toLowerCase().replace(/\/+$/, '');

const hostOf = (url: string): string | null => {
  try {
    return new URL(url.trim()).hostname.toLowerCase().replace(/^www\.|^m\.|^business\./, '');
  } catch {
    return null;
  }
};

const platformFromHost = (host: string | null): string | null => {
  if (!host) return null;
  if (SOCIAL_HOST_PLATFORM[host]) return SOCIAL_HOST_PLATFORM[host];
  // Subdomain match (e.g. fr-fr.facebook.com, instagram.com stays exact)
  for (const domain of Object.keys(SOCIAL_HOST_PLATFORM)) {
    if (host.endsWith(`.${domain}`)) return SOCIAL_HOST_PLATFORM[domain];
  }
  return null;
};

const labelToPlatform = (label: unknown): string | null => {
  const s = clean(label)?.toLowerCase().replace(/[\s-]+/g, '_');
  if (!s) return null;
  if (SOCIAL_PLATFORM_LABELS.has(s)) return s;
  if (s === 'x_twitter' || s === 'twitter_x') return 'twitter';
  return null;
};

export function extractAuditSocialProfiles(auditData: any): { platform: string; url: string }[] {
  if (!auditData || typeof auditData !== 'object') return [];
  const out: { platform: string; url: string }[] = [];
  const seen = new Set<string>();

  const push = (label: unknown, urlValue: unknown) => {
    const url = clean(urlValue);
    if (!url || !/^https?:\/\//i.test(url)) return;
    const hostPlatform = platformFromHost(hostOf(url));
    const labelPlatform = labelToPlatform(label);
    const platform = hostPlatform ?? labelPlatform;
    // Require positive social evidence — a generic label ('other',
    // 'directory') on a non-social URL must not be captured.
    if (!platform) return;
    const key = `${platform}|${normSocialUrl(url)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ platform, url });
  };

  const pushEntries = (arr: unknown, labelKey = 'platform') => {
    if (!Array.isArray(arr)) return;
    for (const e of arr) {
      // String entries (e.g. evidence_sources: ["https://…"]) carry a bare URL.
      if (typeof e === 'string') {
        push(null, e);
        continue;
      }
      if (!e || typeof e !== 'object') continue;
      push((e as any)[labelKey] ?? (e as any).platform ?? (e as any).channel ?? (e as any).source, (e as any).url);
    }
  };

  // cat-id: dedicated social inventory + per-platform presence snapshot
  pushEntries(auditData.digital_footprint?.social_profiles);
  pushEntries(auditData.digital_footprint?.platforms_found);

  // business_analysis: platforms.{google,yelp,facebook,bbb}.profile_url —
  // the platform key itself is the label.
  const platforms = auditData.platforms;
  if (platforms && typeof platforms === 'object') {
    for (const [key, val] of Object.entries(platforms)) {
      if (val && typeof val === 'object') {
        push(key, (val as any).profile_url ?? (val as any).url);
      }
    }
  }

  // Shared containers across both schemas
  pushEntries(auditData.sources, 'platform');
  pushEntries(auditData.channels_scanned, 'channel');
  pushEntries(auditData.evidence_sources, 'source');
  pushEntries(auditData.specialized_sources_audited, 'source');
  pushEntries(auditData.nap?.directory_profile_urls, 'platform');

  // observed_assets carries source_url, not url
  if (Array.isArray(auditData.observed_assets)) {
    for (const e of auditData.observed_assets) {
      if (e && typeof e === 'object') push((e as any).observed_on, (e as any).source_url);
    }
  }

  // render_controls: only the BUSINESS profile URL — control_url points at
  // a different business and must never be captured.
  if (Array.isArray(auditData.render_controls)) {
    for (const e of auditData.render_controls) {
      if (e && typeof e === 'object') push((e as any).platform, (e as any).business_profile_url);
    }
  }

  // A social page listed as the website (WC_THIRD_PARTY_DOMAIN case) still
  // counts as a social profile for outreach purposes.
  push('website', auditData.website?.url);

  return out;
}

/**
 * Merge audit-extracted socials onto a campaign's existing social_profiles.
 * Existing entries win — audit entries only fill platform|url pairs the
 * campaign lacks (same union policy as the cat-id contact sync).
 */
export function mergeAuditSocialProfiles(
  existing: unknown,
  additions: { platform: string; url: string }[],
): { platform: string; url: string }[] | null {
  const list = Array.isArray(existing) ? existing : [];
  const seen = new Set(
    list.map((s: any) => `${String(s?.platform ?? '').toLowerCase()}|${normSocialUrl(String(s?.url ?? ''))}`),
  );
  const fresh = additions.filter(
    (s) => !seen.has(`${s.platform.toLowerCase()}|${normSocialUrl(s.url)}`),
  );
  if (fresh.length === 0) return null;
  return [...list, ...fresh] as { platform: string; url: string }[];
}

/** Single-line NAP composition — "street, city, state" (+ ", zip" when asked). */
export function formatNapAddress(
  nap: {
    address?: string | null;
    address2?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
  },
  opts?: { includeZip?: boolean },
): string | null {
  const line1 = clean(nap.address);
  const line2 = clean(nap.address2);
  const street = line1 && line2 ? `${line1}, ${line2}` : line1;
  const parts = [
    street,
    clean(nap.city),
    clean(nap.state),
    ...(opts?.includeZip ? [clean(nap.zip)] : []),
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : null;
}

/**
 * Display address for a campaign row — resolves through the campaign columns
 * with market-scope fallback (a rendered script is better with a hint city
 * than with none). Pass auditData when the caller has it loaded.
 */
export function formatCampaignAddress(
  campaign: CampaignNapSource | null | undefined,
  auditData?: NapAuditData | null,
  opts?: { includeZip?: boolean },
): string | null {
  return formatNapAddress(
    resolveCampaignNap(campaign, auditData, { marketScopeFallback: true }),
    opts,
  );
}
