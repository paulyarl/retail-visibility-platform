import type { DirectoryListingAttribute } from '@/services/DirectoryPresenceAdminService';

/**
 * Sourced attribute chips for public listing surfaces (migration 267).
 *
 * Each chip carries its own evidence — source platform + URL + as_of date as
 * recorded by the analyst — surfaced as the chip's tooltip. Never inferred
 * from category labels. SNAP/EBT keeps its dedicated badge and is not
 * duplicated here.
 *
 * Shared by the directory entry layouts; reusable on queue cards, campaign
 * cards, and claim summaries as those surfaces adopt attributes.
 */
export default function AttributeChips({
  attributes,
  size = 'sm',
  className = '',
  collapsedAfter,
}: {
  attributes: Array<DirectoryListingAttribute | Record<string, any>> | null | undefined;
  size?: 'xs' | 'sm';
  className?: string;
  /** When set, long chip sets lead with the first N chips and put the rest
   *  behind a native disclosure. The full set stays in the DOM for crawlers. */
  collapsedAfter?: number;
}) {
  const attrs = Array.isArray(attributes) ? attributes : [];
  if (attrs.length === 0) return null;

  const chipClass = `inline-flex items-center gap-1 rounded-full font-medium bg-blue-50 text-blue-700 border border-blue-200 ${
    size === 'xs' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'
  }`;
  const renderChip = (attr: any, idx: number) => {
    const sourceLabel = attr.sourcePlatform
      && ['owner_confirmed', 'owner_intake', 'owner_claim'].includes(String(attr.sourcePlatform))
      ? 'the owner'
      : attr.sourcePlatform
        ? String(attr.sourcePlatform).replace(/_/g, ' ')
        : null;
    const evidence = [
      sourceLabel ? `Reported by ${sourceLabel}` : null,
      attr.asOf ? `as of ${attr.asOf}` : null,
    ].filter(Boolean).join(' · ');
    return (
      <span
        key={attr.key || idx}
        className={chipClass}
        title={evidence ? `${attr.label} — ${evidence}` : attr.label}
      >
        {attr.label}
      </span>
    );
  };

  const collapsible = !!collapsedAfter && attrs.length > collapsedAfter;
  const visible = collapsible ? attrs.slice(0, collapsedAfter) : attrs;
  const remainder = collapsible ? attrs.slice(collapsedAfter) : [];

  return (
    <div className={`flex flex-wrap items-center gap-2 mt-2 ${className}`.trim()}>
      {visible.map(renderChip)}
      {collapsible && (
        <details className="w-full mt-1">
          <summary className="inline-flex min-h-11 cursor-pointer list-none select-none items-center text-xs font-medium text-blue-700 hover:text-blue-800">
            Show all {attrs.length} attributes
          </summary>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {remainder.map((attr, idx) => renderChip(attr, idx + (collapsedAfter ?? 0)))}
          </div>
        </details>
      )}
    </div>
  );
}
