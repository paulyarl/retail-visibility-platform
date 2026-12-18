/**
 * attribute-column-facts — display synthesis for the first-class listing
 * columns (migrations 337/207): delivery_offered, pickup_offered,
 * snap_ebt_reported.
 *
 * The store cards badge these columns directly; page surfaces render
 * `attributes[]` and never saw them. This module synthesizes attribute-like
 * entries from the columns so the same facts render inside the attribute
 * display — one visual representation of a fact regardless of which lane
 * (column vs chip) recorded it.
 *
 * Only positives render: `false` is an explicit negative (kept for triage),
 * NULL is unobserved — matching the card-badge contract that only `= true`
 * is public.
 *
 * COLUMN_FACT_FAMILIES mirrors COLUMN_COVERED_ATTRIBUTE_KEYS in
 * apps/api/src/services/directory/listingAttributes.ts — keep in sync.
 */

export interface ListingColumnFacts {
  deliveryOffered?: boolean | null;
  pickupOffered?: boolean | null;
  fulfillmentAsOf?: string | null;
  /** 'audit_channel_scan' | 'owner_confirmed' | 'ops_review' */
  fulfillmentSource?: string | null;
  /** Surfaces the determination came from (owned_site, instagram, …). */
  fulfillmentSourceName?: string | null;
  snapEbtReported?: boolean | null;
  snapEbtAsOf?: string | null;
  /** 'snap_retailer_list' | 'owner_confirmed' | 'ops_photo' */
  snapEbtSource?: string | null;
  snapEbtSourceName?: string | null;
}

const COLUMN_FACT_FAMILIES = {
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

function slugifyKey(label: string): string {
  return label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

/** Date-only for tooltip display — audit timestamps are full ISO. */
function asOfDate(v: string | null | undefined): string | undefined {
  if (!v) return undefined;
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
}

/** Normalize a listing payload (consolidated or tenant-info) into facts. */
export function fulfillmentFromListing(listing: any): ListingColumnFacts {
  if (!listing || typeof listing !== 'object') return {};
  return {
    deliveryOffered: listing.deliveryOffered === true,
    pickupOffered: listing.pickupOffered === true,
    fulfillmentAsOf: listing.fulfillmentAsOf ?? null,
    fulfillmentSource: listing.fulfillmentSource ?? null,
    fulfillmentSourceName: listing.fulfillmentSourceName ?? null,
    snapEbtReported: listing.snapEbtReported === true,
    snapEbtAsOf: listing.snapEbtAsOf ?? null,
    snapEbtSource: listing.snapEbtSource ?? null,
    snapEbtSourceName: listing.snapEbtSourceName ?? null,
  };
}

/** Any positive column fact — gating predicate for render sites that would
 *  otherwise suppress the section on an empty attributes[] array. */
export function hasColumnFacts(facts: ListingColumnFacts | null | undefined): boolean {
  return facts?.deliveryOffered === true || facts?.pickupOffered === true || facts?.snapEbtReported === true;
}

function familyCovered(existingKeys: Set<string>, family: Set<string>): boolean {
  for (const k of existingKeys) if (family.has(k)) return true;
  return false;
}

function fulfillmentEntry(key: string, label: string, facts: ListingColumnFacts) {
  const ownerConfirmed = facts.fulfillmentSource === 'owner_confirmed';
  return {
    key,
    label,
    ...(ownerConfirmed
      ? { ownerConfirmed: true }
      : { sourcePlatform: facts.fulfillmentSourceName || facts.fulfillmentSource || 'directory listing' }),
    asOf: asOfDate(facts.fulfillmentAsOf),
  };
}

/**
 * Merge synthesized column facts into an attributes array for display.
 * Stored chips win: when attributes[] already covers the fact family the
 * column adds nothing visually (the chip carries the richer evidence), so
 * the synthesized entry is skipped. Returns a new array; input untouched.
 */
export function mergeColumnFacts(attributes: unknown, facts?: ListingColumnFacts | null): any[] {
  const attrs = (Array.isArray(attributes) ? attributes : []).filter(
    (a: any) => a && typeof a === 'object' && typeof a.key === 'string',
  );
  if (!facts || !hasColumnFacts(facts)) return attrs;

  const existing = new Set<string>();
  for (const a of attrs) {
    existing.add(String(a.key).trim().toLowerCase());
    if (a.label) existing.add(slugifyKey(String(a.label)));
  }

  const out: any[] = [...attrs];
  if (facts.deliveryOffered === true && !familyCovered(existing, COLUMN_FACT_FAMILIES.delivery)) {
    out.push(fulfillmentEntry('offers_delivery', 'Delivery', facts));
  }
  if (facts.pickupOffered === true && !familyCovered(existing, COLUMN_FACT_FAMILIES.pickup)) {
    out.push(fulfillmentEntry('offers_pickup', 'Pickup', facts));
  }
  if (facts.snapEbtReported === true && !familyCovered(existing, COLUMN_FACT_FAMILIES.snapEbt)) {
    const ownerConfirmed = facts.snapEbtSource === 'owner_confirmed';
    out.push({
      key: 'accepts_ebt',
      label: 'SNAP/EBT accepted',
      ...(ownerConfirmed
        ? { ownerConfirmed: true }
        : { sourcePlatform: facts.snapEbtSourceName || facts.snapEbtSource || 'snap retailer list' }),
      asOf: asOfDate(facts.snapEbtAsOf),
    });
  }
  return out;
}
