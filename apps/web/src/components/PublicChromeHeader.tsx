'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Store } from 'lucide-react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import { DEMO_STOREFRONT_PATH } from '@/lib/demo-tenant';

export interface PublicChromeNavItem {
  href: string;
  label: string;
  prefetch?: boolean;
}

const DEFAULT_NAV_ITEMS: PublicChromeNavItem[] = [
  { href: '/features', label: 'Features', prefetch: false },
  { href: '/directory', label: 'Directory' },
  { href: DEMO_STOREFRONT_PATH, label: 'Demo' },
  { href: '/support', label: 'Support' },
  { href: '/partner', label: 'Partners', prefetch: false },
];

/**
 * Canonical public platform chrome: one slab navigation system for marketing
 * pages, with place/directory adapters supplying their surface-specific links.
 * Caller-provided actions keep existing UTM-preserving signup wiring intact.
 */
export const chromeActionGhost = 'vs-public-chrome-action vs-public-chrome-action-secondary';
export const chromeActionPrimary = 'vs-public-chrome-action vs-public-chrome-action-primary';
export const chromeActionShadow = {} as const;

export default function PublicChromeHeader({
  actions,
  brandHref = '/',
  navItems = DEFAULT_NAV_ITEMS,
  showActions = true,
  showNav = true,
  surface = 'platform',
  surfaceLabel,
}: {
  actions?: ReactNode;
  brandHref?: string;
  navItems?: PublicChromeNavItem[];
  showActions?: boolean;
  showNav?: boolean;
  surface?: 'platform' | 'place' | 'directory';
  surfaceLabel?: string;
}) {
  const { settings } = usePlatformSettings();
  const platformName = settings?.platformName || 'VisibleShelf';
  const renderedActions = actions ?? (
    <Link href="/auth/login" className="vs-public-chrome-action vs-public-chrome-action-secondary">
      Sign In
    </Link>
  );

  return (
    <header className="vs-public-chrome" data-surface={surface}>
      <div className="vs-public-chrome-inner">
        <Link href={brandHref} className="vs-public-brand">
          <span className="vs-public-brand-mark">
            {settings?.logoUrl ? (
              <Image
                src={settings.logoUrl}
                alt={platformName}
                width={28}
                height={28}
                className="h-7 w-auto object-contain"
                priority
              />
            ) : (
              <Store className="w-5 h-5" aria-hidden="true" />
            )}
          </span>
          <span className="vs-public-brand-copy">
            <span className="vs-public-brand-name">{platformName}</span>
            {surfaceLabel ? <span className="vs-public-surface-label">{surfaceLabel}</span> : null}
          </span>
        </Link>

        {showNav && navItems.length > 0 ? (
          <nav className="vs-public-nav" aria-label="Public navigation">
            {navItems.map((item) =>
              // prefetch === false means "MPA only": the segment-cache router
              // under next@16.5.0 wedges on this target (navigateToUnknownRoute
              // catches and returns state — silent NoOp), so the link must
              // bypass the router entirely with a plain anchor.
              item.prefetch === false ? (
                <a key={`${item.href}:${item.label}`} href={item.href}>
                  {item.label}
                </a>
              ) : (
                <Link key={`${item.href}:${item.label}`} href={item.href}>
                  {item.label}
                </Link>
              )
            )}
          </nav>
        ) : null}

        {showActions ? <div className="vs-public-actions">{renderedActions}</div> : null}
      </div>
    </header>
  );
}
