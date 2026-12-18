/**
 * Shared sourced-attribute extraction for directory listing surfaces.
 *
 * One normalize/extract/dedupe pipeline used by every surface that handles
 * listing attributes:
 *   - seed detail suggestions panel (DirectoryPresenceSeedService.listAttributeSuggestions)
 *   - campaign → seed creation (DirectoryPresenceSeedService.createFromCampaign)
 *   - prospect queue → campaign promotion (attributes ride business_snapshot)
 *   - public chip rendering consumes the stored result
 *
 * Evidence contract: every attribute carries its own source platform + URL +
 * as_of date as recorded by the analyst. Nothing is inferred from category
 * labels. SNAP/EBT stays in its dedicated snap_ebt_* columns (migration 207).
 */
/** A single sourced attribute chip stored on a directory listing (migration 267). */
export interface DirectoryListingAttribute {
  key: string;
  label: string;
  sourcePlatform?: string;
  sourceUrl?: string;
  asOf?: string;
  /** Set when the owner confirmed (or added) the chip at claim time
   *  (migration 274) — distinguishes owner-minted truth from sourced hints. */
  ownerConfirmed?: boolean;
}

/** Audit platforms whose audit_data carries extractable attributes. */export const ATTRIBUTE_AUDIT_PLATFORMS = [
  'gold_standard_scan',
  'business_analysis',
  'intelligence_discovery',
  'city_analysis',
  'category_identification',
] as const;

export function slugifyAttributeKey(label: string): string {
  return label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/**
 * Attribute keys that duplicate a first-class listing column. When the
 * column already carries a determination, minting the chip is redundant —
 * the card badge reads the column, so the attribute becomes a second,
 * weaker-stamped representation of the same fact. Key sets cover the
 * key spellings audits actually emit (slugified labels + platform-style
 * keys); checked against the raw key, the slugified label, and any
 * matched definition key.
 */
export const COLUMN_COVERED_ATTRIBUTE_KEYS = {
  delivery: new Set([
    'delivery', 'offers_delivery', 'delivery_available', 'local_delivery',
    'has_delivery', 'has_delivery_option', 'delivery_service', 'delivery_offered',
  ]),
  pickup: new Set([
    'pickup', 'curbside_pickup', 'in_store_pickup', 'offers_pickup',
    'pickup_available', 'has_pickup_ordering', 'pickup_offered',
    'buy_online_pickup_in_store', 'bopis', 'curbside',
  ]),
  snapEbt: new Set([
    'snap_ebt', 'accepts_snap_ebt', 'accepts_ebt', 'ebt', 'snap',
    'ebt_accepted', 'snap_accepted', 'snap_ebt_accepted', 'accepts_snap',
    'takes_ebt',
  ]),
} as const;

/** Keys covered by a determined column — delivery/pickup suppress when the
 *  tri-state is non-NULL (a `false` explicit negative makes the rec wrong,
 *  not just redundant); SNAP suppresses only when reported (no negative
 *  state — an unreported flag keeps "verify with owner" useful). */
export function columnCoveredAttributeKeys(listing: {
  delivery_offered?: boolean | null;
  pickup_offered?: boolean | null;
  snap_ebt_reported?: boolean | null;
}): Set<string> {
  const covered = new Set<string>();
  if (listing.delivery_offered !== null && listing.delivery_offered !== undefined) {
    for (const k of COLUMN_COVERED_ATTRIBUTE_KEYS.delivery) covered.add(k);
  }
  if (listing.pickup_offered !== null && listing.pickup_offered !== undefined) {
    for (const k of COLUMN_COVERED_ATTRIBUTE_KEYS.pickup) covered.add(k);
  }
  if (listing.snap_ebt_reported === true) {
    for (const k of COLUMN_COVERED_ATTRIBUTE_KEYS.snapEbt) covered.add(k);
  }
  return covered;
}

/** True when an attribute (key, label, or matched definition key) collides
 *  with a fact a determined first-class column already carries. */
export function isColumnCoveredAttribute(
  covered: Set<string>,
  attr: { key?: string | null; label?: string | null; matchedDefinitionKey?: string | null },
): boolean {
  if (covered.size === 0) return false;
  const candidates = [
    attr.key,
    attr.label ? slugifyAttributeKey(attr.label) : null,
    attr.matchedDefinitionKey,
  ];
  return candidates.some((c) => !!c && covered.has(String(c).trim().toLowerCase()));
}

/**
 * Normalize one attribute entry — analysts may emit a bare string (label
 * only) or a structured object ({ key, label, source_url, as_of }).
 */
/**
 * Pipeline lanes, not observable sources. When one of these is the stamped
 * platform but the evidence carries a checkable URL, the honest public source
 * is the URL's domain — the lane only *recorded* the evidence, it didn't
 * publish it. Entries with no URL keep the lane stamp (operators still see
 * the audit trail; public display drops them as unverifiable).
 */
const INTERNAL_PROVENANCE_LANES = new Set(['prospect_queue', 'queue_snapshot']);

/** Registrable-domain core of a URL — maps.google.com → google,
 *  kb-international-inc.wheree.com → wheree. Mirrors the display-side
 *  derivation in the web ListingAttributeSections component. */
export function platformFromEvidenceUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.').filter(Boolean);
    if (parts.length < 2) return null;
    return parts[parts.length - 2] || null;
  } catch {
    return null;
  }
}

function resolveEvidencePlatform(stamped: string, url: string | undefined): string {
  if (!INTERNAL_PROVENANCE_LANES.has(stamped)) return stamped;
  if (!url) return stamped;
  return platformFromEvidenceUrl(url) ?? stamped;
}

export function normalizeAttributeEntry(
  raw: any,
  platform: string,
  fallbackUrl?: string | null,
  fallbackAsOf?: string | null,
): DirectoryListingAttribute | null {
  if (typeof raw === 'string') {
    const label = raw.trim();
    return label
      ? {
          key: slugifyAttributeKey(label),
          label,
          sourcePlatform: resolveEvidencePlatform(platform, fallbackUrl ?? undefined),
          sourceUrl: fallbackUrl ?? undefined,
          asOf: fallbackAsOf ?? undefined,
        }
      : null;
  }
  if (raw && typeof raw === 'object') {
    const label = String(raw.label ?? raw.value ?? '').trim();
    if (!label) return null;
    const key = String(raw.key ?? '').trim() || slugifyAttributeKey(label);
    const url = String(raw.source_url ?? fallbackUrl ?? '') || undefined;
    return {
      key: key.toLowerCase(),
      label,
      sourcePlatform: resolveEvidencePlatform(platform, url),
      sourceUrl: url,
      asOf: String(raw.as_of ?? fallbackAsOf ?? '') || undefined,
    };
  }
  return null;
}

/**
 * Extract sourced attributes from one audit row, dispatching on the audit
 * platform. Handles the four audit shapes that carry attributes:
 *   - gold_standard_scan: candidates[].platform_evaluations[].platform_config.attributes
 *   - business_analysis:  platforms.<platform>.attributes (+ top-level snapshot
 *     attributes stamped by the manual-queue path)
 *   - intelligence_discovery: discovered/qualifying businesses' observed_attributes
 *   - city_analysis:      full city-scan business JSON (attributes / observed_attributes)
 */
export function extractAttributesFromAuditData(
  origin: string,
  data: any,
): DirectoryListingAttribute[] {
  if (!data || typeof data !== 'object') return [];
  const out: DirectoryListingAttribute[] = [];

  const push = (raw: any, platform: string, fallbackUrl?: string | null, fallbackAsOf?: string | null) => {
    const n = normalizeAttributeEntry(raw, platform, fallbackUrl, fallbackAsOf);
    if (n) out.push(n);
  };

  if (origin === 'gold_standard_scan') {
    const scanDate = data.scan_metadata?.scan_date ?? null;
    for (const cand of Array.isArray(data.candidates) ? data.candidates : []) {
      for (const pe of Array.isArray(cand?.platform_evaluations) ? cand.platform_evaluations : []) {
        const platform = String(pe?.platform ?? '').trim();
        for (const raw of Array.isArray(pe?.platform_config?.attributes) ? pe.platform_config.attributes : []) {
          push(raw, platform, pe?.profile_url ?? null, scanDate ?? null);
        }
      }
    }
  } else if (origin === 'business_analysis') {
    const auditDate = data.audit_metadata?.audit_date ?? null;
    const platforms = data.platforms && typeof data.platforms === 'object' ? data.platforms : {};
    for (const [platform, block] of Object.entries(platforms)) {
      if (!block || typeof block !== 'object') continue;
      for (const raw of Array.isArray((block as any).attributes) ? (block as any).attributes : []) {
        push(raw, platform, (block as any).profile_url ?? null, auditDate ?? null);
      }
    }
    // Manual-queue audits stamp snapshot attributes at the top level.
    for (const raw of Array.isArray(data.attributes) ? data.attributes : []) {
      push(raw, 'queue_snapshot', null, auditDate ?? null);
    }
  } else if (origin === 'category_identification') {
    // Category identification — observed_attributes captured during category
    // evidence collection; same entry shape as intelligence_discovery.
    const auditDate = data.audit_metadata?.audit_date ?? null;
    for (const raw of Array.isArray(data.observed_attributes) ? data.observed_attributes : []) {
      push(raw, String(raw?.platform ?? ''), raw?.source_url ?? null, raw?.as_of ?? auditDate);
    }
  } else if (origin === 'intelligence_discovery') {
    const businesses = [
      ...(Array.isArray(data.discovered_businesses) ? data.discovered_businesses : []),
      ...(Array.isArray(data.qualifying_businesses) ? data.qualifying_businesses : []),
    ];
    for (const biz of businesses) {
      for (const raw of Array.isArray(biz?.observed_attributes) ? biz.observed_attributes : []) {
        push(raw, String(raw?.platform ?? ''), raw?.source_url ?? null, raw?.as_of ?? null);
      }
    }
  } else if (origin === 'city_analysis') {
    // City pain scan business JSON — attributes may arrive as a structured
    // array or bare label strings, under either key.
    for (const raw of [
      ...(Array.isArray(data.attributes) ? data.attributes : []),
      ...(Array.isArray(data.observed_attributes) ? data.observed_attributes : []),
    ]) {
      push(raw, String(raw?.platform ?? 'city_scan'), raw?.source_url ?? null, raw?.as_of ?? null);
    }
  }

  return out;
}

/**
 * Extract + dedupe sourced attributes across audit rows. Callers pass audits
 * newest-first; first occurrence of a key wins. `excludeKeys` drops entries
 * already present on the target listing; `cap` bounds the result.
 */
export function extractAttributesFromAudits(
  audits: Array<{ platform: string; audit_data: any; created_at?: Date | string | null }>,
  opts: { excludeKeys?: Set<string>; cap?: number } = {},
): DirectoryListingAttribute[] {
  const seen = new Set<string>();
  const exclude = opts.excludeKeys ?? new Set<string>();
  const out: DirectoryListingAttribute[] = [];
  for (const audit of Array.isArray(audits) ? audits : []) {
    const data = audit.audit_data;
    if (!data || typeof data !== 'object') continue;
    for (const a of extractAttributesFromAuditData(String(audit.platform), data)) {
      const key = String(a?.key ?? '').trim().toLowerCase();
      if (!key || seen.has(key) || exclude.has(key)) continue;
      seen.add(key);
      out.push(a);
      if (out.length >= (opts.cap ?? 40)) break;
    }
    if (out.length >= (opts.cap ?? 40)) break;
  }
  return out;
}
