'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Store } from 'lucide-react';
import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';

/**
 * Canonical public platform chrome: logo tile (white plate, ink edge, hard
 * offset) + ink wordmark + boxy action. One header for the static public
 * surfaces (terms/privacy/legal/faq/...) so branding stops drifting.
 */
export const chromeActionGhost =
  'px-4 py-2 text-sm font-semibold text-neutral-900 bg-white border-2 border-neutral-900 hover:bg-neutral-100 transition-colors inline-block';
export const chromeActionPrimary =
  'px-4 py-2 text-sm font-semibold text-white bg-blue-700 border-2 border-neutral-900 hover:bg-blue-800 transition-colors inline-block';
export const chromeActionShadow = { boxShadow: '3px 3px 0 #171717' } as const;

export default function PublicChromeHeader({ actions }: { actions?: ReactNode }) {
  const { settings } = usePlatformSettings();
  const platformName = settings?.platformName || 'VisibleShelf';

  return (
    <header className="bg-white border-b-2 border-neutral-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-3 group">
          <span
            className="w-10 h-10 bg-white border-2 border-neutral-900 flex items-center justify-center overflow-hidden"
            style={{ boxShadow: '3px 3px 0 #d4d4d4' }}
          >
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
              <Store className="w-5 h-5 text-neutral-900" />
            )}
          </span>
          <span className="text-xl font-bold text-neutral-900 tracking-tight group-hover:text-blue-700 transition-colors">
            {platformName}
          </span>
        </Link>
        {actions ?? (
          <a href="/auth/login" className={chromeActionGhost} style={chromeActionShadow}>
            Sign In
          </a>
        )}
      </div>
    </header>
  );
}
