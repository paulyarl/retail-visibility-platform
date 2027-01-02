'use client';

/**
 * CategoryEnrichmentSections — shared render path for a category market
 * enrichment packet (national '__all__' or city-scoped).
 *
 * Consumed by the canonical category shelves
 * (app/place/category/[categorySlug], app/directory/categories/[categorySlug])
 * and by the /directory home when the view is filtered to one category —
 * same packet, same copy, one render path (spec: CATEGORY_PAGE_LAYOUT_
 * RESTRUCTURE_SPEC.md R2/R7).
 *
 *   <EnrichmentLede />          — the packet body copy (or the effective
 *                                 description) as a clamped 2-line lede
 *   <CategoryEnrichmentIntro /> — lede wrapper bound to the category packet
 *   <CategoryEnrichmentBand />  — About + Shopper Guide + FAQ accordion +
 *                                 "Explore shelves" chip rail
 */

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import {
  resolveDirectoryShelfForLabel,
  directoryShelfHrefFor,
  type DirectoryShelfIndexEntry,
} from '@/lib/directory-shelves';
import { resolveShelfForLabel, shelfHrefFor } from '@/lib/place-shelves';
import type {
  CategoryEnrichmentResponse,
  PlaceCategory,
} from '@/services/PlacesBrowsePublicService';

type ShelfMode = 'directory' | 'place';

// ====================
// EnrichmentLede — the only top-of-page prose: a plain paragraph clamped to
// two lines, expandable in place. No card, no eyebrow (spec R2).
// ====================

export function EnrichmentLede({
  copy,
  footnote,
  className = '',
}: {
  copy?: string | null;
  footnote?: React.ReactNode;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!copy) return null;

  const collapsible = copy.length > 200;

  return (
    <div className={className}>
      <p
        className={`max-w-3xl text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed whitespace-pre-line ${
          collapsible && !expanded ? 'line-clamp-2' : ''
        }`}
      >
        {copy}
      </p>
      {footnote}
      {collapsible && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 inline-flex min-h-11 items-center text-sm text-blue-600 dark:text-blue-400 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:text-blue-800 dark:active:text-blue-300"
        >
          {expanded ? 'Less' : 'More'}
        </button>
      )}
    </div>
  );
}

// ====================
// Intro — the category packet's lede (body copy / effective description),
// with the synonyms line as the footnote when the packet carries one.
// ====================

export function CategoryEnrichmentIntro({
  enrichment,
  className = '',
}: {
  enrichment: CategoryEnrichmentResponse | null;
  className?: string;
}) {
  const copy = enrichment?.bodyCopy ?? enrichment?.effective?.description;
  const synonyms = enrichment?.effective?.synonyms;

  return (
    <EnrichmentLede
      copy={copy}
      className={className}
      footnote={
        synonyms && synonyms.length > 0 ? (
          <p className="mt-2 max-w-3xl text-sm text-neutral-500 dark:text-neutral-400">
            Related: {synonyms.join(', ')}
          </p>
        ) : null
      }
    />
  );
}

// ====================
// Band — About + Shopper Guide + FAQ + "Explore shelves" chip rail.
// DOM order is [prose], [rail], [FAQ] so the mobile stack reads
// About → What to Look For → Explore shelves → FAQ (spec R7).
// ====================

/** Whether the packet carries any band content — lets callers skip the
 *  band's outer wrapper entirely (same gate the band applies internally).
 *  Covers every group the band renders, including the secondary/super
 *  shelves (a packet carrying only those still gets its band). */
export function hasCategoryEnrichmentBand(
  enrichment: CategoryEnrichmentResponse | null,
): boolean {
  return !!(
    enrichment?.shopperGuide ||
    enrichment?.context?.category_overview ||
    (enrichment?.context?.sub_categories && enrichment.context.sub_categories.length > 0) ||
    (enrichment?.context?.adjacent_categories && enrichment.context.adjacent_categories.length > 0) ||
    (enrichment?.effective?.secondaryCategories && enrichment.effective.secondaryCategories.length > 0) ||
    (enrichment?.context?.super_categories && enrichment.context.super_categories.length > 0) ||
    (enrichment?.faq && enrichment.faq.length > 0)
  );
}

export function CategoryEnrichmentBand({
  enrichment,
  categoryName,
  shelfIndex,
  shelfMode = 'directory',
  city,
  state,
}: {
  enrichment: CategoryEnrichmentResponse | null;
  categoryName?: string;
  shelfIndex: DirectoryShelfIndexEntry[] | PlaceCategory[];
  /** Which shelf vocabulary the rail chips resolve against + link to. */
  shelfMode?: ShelfMode;
  city?: string;
  state?: string;
}) {
  const show = hasCategoryEnrichmentBand(enrichment);

  if (!show || !enrichment) return null;

  const label = categoryName || 'this category';
  const railGroups: { heading: string; labels: string[] }[] = [];
  if (enrichment.context?.sub_categories?.length) {
    railGroups.push({ heading: `Browse ${label} by Type`, labels: enrichment.context.sub_categories });
  }
  if (enrichment.context?.adjacent_categories?.length) {
    railGroups.push({ heading: 'Related Categories', labels: enrichment.context.adjacent_categories });
  }
  if (enrichment.effective?.secondaryCategories?.length) {
    railGroups.push({ heading: 'Also Filed Under', labels: enrichment.effective.secondaryCategories });
  }
  if (enrichment.context?.super_categories?.length) {
    railGroups.push({ heading: 'Broader Categories', labels: enrichment.context.super_categories });
  }

  const prose = (
    <>
      {enrichment.context?.category_overview && (
        <section>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
            About {label}
          </h2>
          <p className="max-w-prose text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
            {enrichment.context.category_overview}
          </p>
        </section>
      )}
      {enrichment.shopperGuide && (
        <section className={enrichment.context?.category_overview ? 'border-t border-neutral-200 dark:border-neutral-700 pt-6 mt-6' : ''}>
          <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
            What to Look For
          </h2>
          <p className="max-w-prose text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
            {enrichment.shopperGuide}
          </p>
        </section>
      )}
    </>
  );
  const hasProse = !!(enrichment.context?.category_overview || enrichment.shopperGuide);
  const hasFaq = !!(enrichment.faq && enrichment.faq.length > 0);

  const rail = railGroups.length > 0 && (
    <aside>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-3">
        Explore shelves
      </h2>
      <div className="space-y-5">
        {railGroups.map((group) => (
          <section key={group.heading}>
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-white mb-2">
              {group.heading}
            </h3>
            <div className="flex flex-wrap gap-2">
              {group.labels.map((chipLabel) => (
                <ShelfChip
                  key={chipLabel}
                  label={chipLabel}
                  shelves={shelfIndex}
                  mode={shelfMode}
                  city={city}
                  state={state}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </aside>
  );

  const faq = hasFaq && (
    <section>
      <h2 className="text-lg font-semibold text-neutral-900 dark:text-white mb-1">
        Frequently Asked Questions
      </h2>
      <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
        {enrichment.faq!.map((item, idx) => (
          <details key={idx} className="group" open={idx === 0}>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 font-semibold text-neutral-900 dark:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
              {item.question}
              <ChevronDown className="h-4 w-4 flex-shrink-0 text-neutral-400 motion-safe:transition-transform group-open:rotate-180" />
            </summary>
            <p className="pb-4 text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed max-w-prose">
              {item.answer}
            </p>
          </details>
        ))}
      </div>
      {/* FAQ Schema */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: enrichment.faq!.map((item) => ({
              '@type': 'Question',
              name: item.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: item.answer,
              },
            })),
          }),
        }}
      />
    </section>
  );

  if (!hasProse && !hasFaq) return <>{rail}</>;

  return (
    <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10 lg:space-y-0">
      {hasProse && <div>{prose}</div>}
      {rail}
      {faq}
    </div>
  );
}

// ====================
// ShelfChip — enrichment taxonomy label that links to its live shelf when
// one exists. `directory` resolves against the MV shelf index; `place`
// resolves against the place shelf index with market scoping (city/state).
// ====================

function ShelfChip({
  label,
  shelves,
  mode,
  city,
  state,
}: {
  label: string;
  shelves: DirectoryShelfIndexEntry[] | PlaceCategory[];
  mode: ShelfMode;
  city?: string;
  state?: string;
}) {
  const base =
    'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-medium border';

  if (mode === 'place') {
    const shelf = resolveShelfForLabel(label, city, state, shelves as PlaceCategory[]);
    if (!shelf) {
      return (
        <span className={`${base} border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40 text-neutral-500 dark:text-neutral-400`}>
          {label}
        </span>
      );
    }
    // Hot chip — links to a live shelf in this market.
    return (
      <Link
        href={shelfHrefFor(shelf.slug, city, state)}
        className={`${base} border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 hover:border-blue-300 dark:hover:bg-blue-900/50 dark:hover:border-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:bg-blue-100 dark:active:bg-blue-900/50 motion-safe:transition-colors`}
      >
        {label}
        <span className="text-xs font-semibold text-blue-500 dark:text-blue-400">{shelf.count}</span>
      </Link>
    );
  }

  const shelf = resolveDirectoryShelfForLabel(label, shelves as DirectoryShelfIndexEntry[]);
  const directoryBase = `${base} border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900/40 text-neutral-700 dark:text-neutral-300`;

  if (!shelf) {
    return <span className={directoryBase}>{label}</span>;
  }

  return (
    <Link
      href={directoryShelfHrefFor(shelf.slug)}
      className={`${directoryBase} hover:border-blue-300 hover:text-blue-700 dark:hover:border-blue-700 dark:hover:text-blue-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 active:border-blue-400 dark:active:border-blue-600 motion-safe:transition-colors`}
    >
      {label}
      <span className="text-xs text-neutral-400 dark:text-neutral-500">{shelf.count}</span>
    </Link>
  );
}
