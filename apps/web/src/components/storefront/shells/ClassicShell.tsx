/**
 * ClassicShell — classic-variant page chrome for storefront sub-pages.
 * Owns the page container, section rhythm, and footer. Nav/header is
 * rendered by the route (StorefrontHeader) until P3 unifies it.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import type { ReactNode } from 'react';

interface ClassicShellProps {
  children: ReactNode;
  businessName: string;
  homeHref: string;
}

export function ClassicShell({ children, businessName, homeHref }: ClassicShellProps) {
  return (
    <>
      <main className="bg-neutral-50 dark:bg-neutral-900 min-h-screen">
        {children}
      </main>
      <footer className="bg-white dark:bg-neutral-800 border-t border-neutral-200 dark:border-neutral-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-center">
          <a
            href={homeHref}
            className="text-sm text-primary-600 dark:text-primary-400 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 rounded active:text-primary-800 dark:active:text-primary-300"
          >
            Back to {businessName}
          </a>
        </div>
      </footer>
    </>
  );
}
