import Link from 'next/link';

/**
 * FeatureSubnav — shared detail-page subnav for the /features/* narrative
 * system (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §10 template slot 1:
 * slab breadcrumb/subnav). Renders the sibling detail routes so a visitor
 * can move laterally through the model without returning to the hub.
 */
const LINKS = [
  { href: '/features/catalog', label: 'Catalog' },
  { href: '/features/visibility', label: 'Visibility' },
  { href: '/features/hours', label: 'Hours' },
  { href: '/features/website', label: 'Website' },
  { href: '/features/storefront', label: 'Storefront' },
  { href: '/features/reputation', label: 'Reputation' },
  { href: '/features/deposits', label: 'Deposits' },
  { href: '/features/commerce', label: 'Commerce' },
  { href: '/features/multi-location', label: 'Multi-location' },
  { href: '/why-visibleshelf', label: 'Why VisibleShelf' },
  { href: '/getting-started', label: 'Getting started' },
] as const;

export default function FeatureSubnav({ current }: { current: string }) {
  return (
    <nav aria-label="Feature surfaces" className="border-b border-neutral-200 bg-neutral-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ul className="flex flex-wrap items-center gap-x-5 gap-y-1 py-2 text-sm">
          {LINKS.map((l) => (
            <li key={l.href}>
              {l.href === current ? (
                <span aria-current="page" className="font-semibold text-neutral-900 border-b-2 border-neutral-900 pb-0.5">
                  {l.label}
                </span>
              ) : (
                <Link href={l.href} className="text-neutral-800 hover:text-neutral-900 hover:underline">
                  {l.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
}
