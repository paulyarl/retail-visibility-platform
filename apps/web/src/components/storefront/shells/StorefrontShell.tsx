/**
 * StorefrontShell — layout dispatch for storefront sub-pages.
 * Picks the variant shell matching the tenant's effective storefront layout.
 * Spec: docs/SURFACE_PAGE_SECTION_REGISTRY_SPEC.md §2.1a
 */

import type { ReactNode } from 'react';
import { ClassicShell } from './ClassicShell';
import { EditorialShell } from './EditorialShell';
import { ImmersiveShell } from './ImmersiveShell';

interface StorefrontShellProps {
  layout: string;
  children: ReactNode;
  businessName: string;
  homeHref: string;
}

export function StorefrontShell({ layout, children, businessName, homeHref }: StorefrontShellProps) {
  const Shell = layout === 'editorial' ? EditorialShell : layout === 'immersive' ? ImmersiveShell : ClassicShell;
  return <Shell businessName={businessName} homeHref={homeHref}>{children}</Shell>;
}
