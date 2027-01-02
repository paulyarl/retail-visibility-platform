import AttributeChips from '@/components/directory/AttributeChips';
import { mergeColumnFacts, type ListingColumnFacts } from '@/lib/attribute-column-facts';

/**
 * Owner-confirmed attribute sections for public listing surfaces — the
 * carries/features split shared by every directory entry layout.
 *
 * Three partitions:
 *  - carried:  owner-confirmed `carries_*` product lines → "Known to carry"
 *  - features: owner-confirmed non-product keys (payments, accessibility, …)
 *              → "Store features"
 *  - reported: everything else — analyst-sourced evidence the owner has not
 *              confirmed (seed-era mining, platform evidence). Rendered as a
 *              distinct, weaker row; each chip's tooltip carries its
 *              provenance ("Reported by google · as of …").
 *
 * The filter/split logic lives here exactly once — the four directory entry
 * layouts are near-clones of each other, and copy-pasting the partition
 * logic is how drift bugs (missing keys, inverted filters) happen.
 *
 * `tone` keys the container styling to the consuming layout family:
 *   classic   — white/shadow card, gray text
 *   editorial — neutral-50 card, neutral text
 *   immersive — dark glass card, light text
 *   premium   — white/stone-bordered card, stone text
 */

const OWNER_PROVENANCE = ['owner_confirmed', 'owner_intake', 'owner_claim'];

export interface ListingAttributeLike {
  key?: string;
  label?: string;
  ownerConfirmed?: boolean;
  sourcePlatform?: string;
  [k: string]: any;
}

/**
 * Mined keys that are synonymous with a controlled-vocabulary key. Used for
 * dedupe identity only — a chip keeps the label its evidence carried. Only
 * unambiguous synonyms belong here; near-misses (halal_meat, same_day_delivery)
 * stay distinct because the controlled key asserts something narrower.
 */
const ATTRIBUTE_KEY_ALIASES: Record<string, string> = {
  snap_ebt: 'accepts_ebt',
  accepts_snap_ebt: 'accepts_ebt',
  snap_ebt_authorized: 'accepts_ebt',
  credit_cards: 'accepts_credit_cards',
  credit_cards_accepted: 'accepts_credit_cards',
  debit_cards: 'accepts_debit_cards',
  wheelchair_accessible_entrance: 'accessible_entrance',
  wheelchair_accessible_parking_lot: 'accessible_parking',
  wheelchair_accessible_parking: 'accessible_parking',
  wheelchair_accessible_car_park: 'accessible_parking',
  wheelchair_accessible_restroom: 'accessible_restroom',
  nfc_mobile_payments: 'accepts_contactless',
  accepts_nfc_payments: 'accepts_contactless',
  nfc_payments: 'accepts_contactless',
  // Halal meat cluster — zabiha is the slaughter method, the rest are the
  // same shopper fact phrased by different sources. Dedupe identity only.
  zabiha_halal: 'halal_meat',
  halal_kosher_meat: 'halal_meat',
  daily_fresh_halal_meat: 'halal_meat',
  halal_meat_arrivals: 'halal_meat',
  // Google attribute phrasing variants of each other (no controlled key yet)
  on_site_services: 'onsite_services',
};

/**
 * Provenance that must never render as public fact: audit_recommendation is
 * the platform's own suggestion (not evidence), unknown/empty has nothing to
 * say for itself.
 */
const NON_EVIDENCE_PROVENANCE = new Set(['audit_recommendation', 'unknown', '']);

/**
 * Internal pipeline artifacts that recorded evidence during intake. The
 * evidence itself is real — but "prospect queue" means nothing to a shopper.
 * When the entry carries a checkable sourceUrl, the display platform is
 * derived from that URL (the observable source); without one, the entry is
 * an unverifiable internal note and never renders publicly.
 */
const INTERNAL_PROVENANCE = new Set(['prospect_queue', 'queue_snapshot']);

/** Registrable-domain core of a URL — the humanizable source name.
 *  maps.google.com → google, kb-international-inc.wheree.com → wheree. */
export function platformFromUrl(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const parts = host.split('.').filter(Boolean);
    if (parts.length < 2) return null;
    return parts[parts.length - 2] || null;
  } catch {
    return null;
  }
}

/**
 * Keys that are not shopper facts at all — internal listing status, platform
 * artifacts, and contact/hours details that other surfaces own. They never
 * render regardless of provenance.
 */
const NON_ATTRIBUTE_KEYS = new Set([
  'unclaimed_listing',
  'hosted_storefront',
  'daily_hours',
  'owner_response',
  'whatsapp_contact',
]);

/**
 * Category echoes — Google business categories that mining swept into the
 * attributes array. They duplicate the listing's category chips and are not
 * features. Suffix-matched, with explicit exemptions for genuine attributes
 * that happen to end in a category-ish suffix (an in-house restaurant is a
 * service fact, not a category).
 */
const CATEGORY_ECHO_SUFFIX = /(^|_)(store|restaurant|supermarket|market|shop|supplier|wholesaler|takeaway)$/;
const CATEGORY_ECHO_EXACT = new Set(['food_court', 'bakery', 'dairy']);
const CATEGORY_ECHO_EXEMPTIONS = new Set(['in_house_restaurant']);

function isCategoryEcho(key: string): boolean {
  if (CATEGORY_ECHO_EXEMPTIONS.has(key)) return false;
  return CATEGORY_ECHO_SUFFIX.test(key) || CATEGORY_ECHO_EXACT.has(key);
}

const canonicalKey = (key: string): string => ATTRIBUTE_KEY_ALIASES[key] || key;

/** Distinct provenance sources for a chip set, humanized, in order of first
 * appearance. Mobile has no hover — the tooltip narrative needs a visible
 * counterpart or the evidence is unattributed for most shoppers. */
export function attributeSources(attrs: ListingAttributeLike[], max = 4): string {
  const seen: string[] = [];
  for (const attr of attrs) {
    const raw = String(attr.sourcePlatform || '');
    if (!raw || NON_EVIDENCE_PROVENANCE.has(raw)) continue;
    const human = raw.replace(/_/g, ' ');
    if (!seen.includes(human)) seen.push(human);
  }
  if (seen.length === 0) return '';
  const shown = seen.slice(0, max).join(', ');
  return seen.length > max ? `${shown} +${seen.length - max} more` : shown;
}

export function partitionListingAttributes(attributes: unknown): {
  carried: ListingAttributeLike[];
  features: ListingAttributeLike[];
  reportedCarried: ListingAttributeLike[];
  reportedFeatures: ListingAttributeLike[];
} {
  const attrs = (Array.isArray(attributes) ? attributes : []).filter(
    (attr: any) => typeof attr?.key === 'string',
  );
  const isOwnerConfirmed = (attr: any) =>
    attr.ownerConfirmed === true
    || OWNER_PROVENANCE.includes(String(attr.sourcePlatform || ''));

  const ownerConfirmed = attrs.filter(isOwnerConfirmed);
  const confirmedCanonical = new Set(ownerConfirmed.map((attr: any) => canonicalKey(attr.key)));

  // Reported candidates: externally-sourced evidence only. Category echoes are
  // noise; non-evidence provenance never renders; anything the owner already
  // confirmed (directly or via an alias) is suppressed so a fact never appears
  // in both voices at once. Aliases collapsing to the same canonical key dedupe
  // to their first occurrence.
  const seenReported = new Set<string>();
  const reported: ListingAttributeLike[] = [];
  for (const attr of attrs) {
    if (isOwnerConfirmed(attr)) continue;
    if (NON_EVIDENCE_PROVENANCE.has(String(attr.sourcePlatform || ''))) continue;
    if (NON_ATTRIBUTE_KEYS.has(attr.key)) continue;
    if (isCategoryEcho(attr.key)) continue;
    const canonical = canonicalKey(attr.key);
    if (confirmedCanonical.has(canonical)) continue;
    if (seenReported.has(canonical)) continue;
    // Internal pipeline labels never render as-is: relabel from the evidence
    // URL when one exists, hide the entry when nothing checkable stands behind it.
    let display = attr;
    if (INTERNAL_PROVENANCE.has(String(attr.sourcePlatform || ''))) {
      const derived = typeof attr.sourceUrl === 'string' ? platformFromUrl(attr.sourceUrl) : null;
      if (!derived) continue;
      display = { ...attr, sourcePlatform: derived };
    }
    seenReported.add(canonical);
    reported.push(display);
  }

  return {
    carried: ownerConfirmed.filter((attr: any) => attr.key.startsWith('carries_')),
    features: ownerConfirmed.filter((attr: any) => !attr.key.startsWith('carries_')),
    reportedCarried: reported.filter((attr: any) => attr.key.startsWith('carries_')),
    reportedFeatures: reported.filter((attr: any) => !attr.key.startsWith('carries_')),
  };
}

type Tone = 'classic' | 'editorial' | 'immersive' | 'premium';

const TONE_STYLES: Record<Tone, { card: string; heading: string; copy: string }> = {
  // Section heading rides the shared Hallmark plaque (page-level label);
  // tone only changes the card surface + copy colour now.
  classic: {
    card: 'bg-white rounded-lg shadow-sm p-6',
    heading: 'vs-section-plaque text-sm',
    copy: 'text-xs text-neutral-500',
  },
  editorial: {
    card: 'bg-neutral-50 rounded-xl p-6',
    heading: 'vs-section-plaque text-sm',
    copy: 'text-xs text-neutral-500',
  },
  immersive: {
    card: 'bg-gray-900/50 rounded-2xl p-6 border border-gray-800',
    heading: 'vs-section-plaque text-sm',
    copy: 'text-xs text-neutral-400',
  },
  premium: {
    card: 'bg-white rounded-xl p-6 border border-stone-200',
    heading: 'vs-section-plaque text-sm',
    copy: 'text-xs text-stone-500',
  },
};

export default function ListingAttributeSections({
  attributes,
  tone = 'classic',
  claimUrl,
  fulfillment,
  collapsedAfter,
}: {
  attributes: unknown;
  tone?: Tone;
  /** When provided (unclaimed seed surfaces), reported sections close with a
   *  claim-and-correct call to action — the evidence display is the hook. */
  claimUrl?: string | null;
  /** First-class column facts (delivery_offered/pickup_offered/
   *  snap_ebt_reported) — the same facts the store cards badge. Positive
   *  determinations merge into the partitions as chips unless an existing
   *  attribute already covers the fact. */
  fulfillment?: ListingColumnFacts | null;
  /** Optional compacting for scan columns — long sets lead with the first N
   *  chips and keep the rest behind a native disclosure. */
  collapsedAfter?: number;
}) {
  const { carried, features, reportedCarried, reportedFeatures } =
    partitionListingAttributes(mergeColumnFacts(attributes, fulfillment));
  const hasReported = reportedCarried.length > 0 || reportedFeatures.length > 0;
  if (carried.length === 0 && features.length === 0 && !hasReported) return null;

  const styles = TONE_STYLES[tone];

  return (
    <>
      {carried.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Known to carry</h3>
          <p className={styles.copy}>
            Product lines confirmed by the owner — not live inventory or stock status.
          </p>
          <AttributeChips attributes={carried} collapsedAfter={collapsedAfter} />
        </div>
      )}

      {features.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Store features</h3>
          <p className={styles.copy}>Confirmed by the business owner.</p>
          <AttributeChips attributes={features} collapsedAfter={collapsedAfter} />
        </div>
      )}

      {reportedCarried.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Reported to carry</h3>
          <p className={styles.copy}>
            Product lines spotted in public sources — not yet confirmed by the owner.
          </p>
          <AttributeChips attributes={reportedCarried} size="xs" collapsedAfter={collapsedAfter} />
          {attributeSources(reportedCarried) && (
            <p className={`${styles.copy} mt-2 opacity-80`}>
              Sources: {attributeSources(reportedCarried)}
            </p>
          )}
        </div>
      )}

      {reportedFeatures.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Reported features</h3>
          <p className={styles.copy}>
            Spotted in public sources — not yet confirmed by the owner.
          </p>
          <AttributeChips attributes={reportedFeatures} size="xs" collapsedAfter={collapsedAfter} />
          {attributeSources(reportedFeatures) && (
            <p className={`${styles.copy} mt-2 opacity-80`}>
              Sources: {attributeSources(reportedFeatures)}
            </p>
          )}
        </div>
      )}

      {hasReported && claimUrl && (
        <p className={`${styles.copy} px-1`}>
          Own this business?{' '}
          <a href={claimUrl} className="text-blue-600 hover:text-blue-700 font-medium">
            Confirm or correct what&rsquo;s listed &rarr;
          </a>
        </p>
      )}
    </>
  );
}
