/**
 * ImmersiveShell — immersive-variant page chrome for storefront sub-pages.
 * Dark, cinematic canvas. The `dark` class wrapper forces the dark: theme on
 * classic-rendered sections that fall back under this layout.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import type { ReactNode } from 'react';

interface ImmersiveShellProps {
  children: ReactNode;
  businessName: string;
  homeHref: string;
}

export function ImmersiveShell({ children, businessName, homeHref }: ImmersiveShellProps) {
  return (
    <div className="dark">
      <main className="bg-neutral-950 min-h-screen">
        {children}
      </main>
      <footer className="bg-neutral-950 border-t border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 text-center">
          <a
            href={homeHref}
            className="text-sm text-neutral-400 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950 rounded active:text-white"
          >
            Back to {businessName}
          </a>
        </div>
      </footer>
    </div>
  );
}
