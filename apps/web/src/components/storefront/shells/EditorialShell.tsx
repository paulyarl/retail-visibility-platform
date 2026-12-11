/**
 * EditorialShell — editorial-variant page chrome for storefront sub-pages.
 * Magazine feel: white canvas, generous rhythm, quiet footer.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import type { ReactNode } from 'react';

interface EditorialShellProps {
  children: ReactNode;
  businessName: string;
  homeHref: string;
}

export function EditorialShell({ children, businessName, homeHref }: EditorialShellProps) {
  return (
    <>
      <main className="bg-white dark:bg-neutral-950 min-h-screen">
        {children}
      </main>
      <footer className="bg-white dark:bg-neutral-950 border-t border-neutral-200 dark:border-neutral-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex items-center justify-between">
          <span className="text-xs text-neutral-400">{businessName}</span>
          <a
            href={homeHref}
            className="text-sm font-medium text-neutral-900 dark:text-white hover:text-primary-600 dark:hover:text-primary-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 rounded active:text-primary-700 dark:active:text-primary-300"
          >
            Back to store
          </a>
        </div>
      </footer>
    </>
  );
}
