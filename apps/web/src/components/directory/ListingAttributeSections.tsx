import AttributeChips from '@/components/directory/AttributeChips';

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

export function partitionListingAttributes(attributes: unknown): {
  carried: ListingAttributeLike[];
  features: ListingAttributeLike[];
  reported: ListingAttributeLike[];
} {
  const attrs = (Array.isArray(attributes) ? attributes : []).filter(
    (attr: any) => typeof attr?.key === 'string',
  );
  const ownerConfirmed = attrs.filter(
    (attr: any) =>
      attr.ownerConfirmed === true
      || OWNER_PROVENANCE.includes(String(attr.sourcePlatform || '')),
  );
  const reported = attrs.filter(
    (attr: any) =>
      !(attr.ownerConfirmed === true || OWNER_PROVENANCE.includes(String(attr.sourcePlatform || ''))),
  );
  return {
    carried: ownerConfirmed.filter((attr: any) => attr.key.startsWith('carries_')),
    features: ownerConfirmed.filter((attr: any) => !attr.key.startsWith('carries_')),
    reported,
  };
}

type Tone = 'classic' | 'editorial' | 'immersive' | 'premium';

const TONE_STYLES: Record<Tone, { card: string; heading: string; copy: string }> = {
  classic: {
    card: 'bg-white rounded-lg shadow-sm p-6',
    heading: 'text-lg font-semibold text-gray-900',
    copy: 'text-xs text-neutral-500',
  },
  editorial: {
    card: 'bg-neutral-50 rounded-xl p-6',
    heading: 'text-lg font-semibold text-neutral-900',
    copy: 'text-xs text-neutral-500',
  },
  immersive: {
    card: 'bg-gray-900/50 rounded-2xl p-6 border border-gray-800',
    heading: 'text-lg font-semibold',
    copy: 'text-xs text-neutral-400',
  },
  premium: {
    card: 'bg-white rounded-xl p-6 border border-stone-200',
    heading: 'text-lg font-semibold text-stone-900',
    copy: 'text-xs text-stone-500',
  },
};

export default function ListingAttributeSections({
  attributes,
  tone = 'classic',
}: {
  attributes: unknown;
  tone?: Tone;
}) {
  const { carried, features, reported } = partitionListingAttributes(attributes);
  if (carried.length === 0 && features.length === 0 && reported.length === 0) return null;

  const styles = TONE_STYLES[tone];

  return (
    <>
      {carried.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Known to carry</h3>
          <p className={styles.copy}>
            Product lines confirmed by the owner — not live inventory or stock status.
          </p>
          <AttributeChips attributes={carried} />
        </div>
      )}

      {features.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Store features</h3>
          <p className={styles.copy}>Confirmed by the business owner.</p>
          <AttributeChips attributes={features} />
        </div>
      )}

      {reported.length > 0 && (
        <div className={styles.card}>
          <h3 className={`${styles.heading} mb-1`}>Also reported</h3>
          <p className={styles.copy}>
            From public sources — not yet confirmed by the owner.
          </p>
          <AttributeChips attributes={reported} size="xs" />
        </div>
      )}
    </>
  );
}
