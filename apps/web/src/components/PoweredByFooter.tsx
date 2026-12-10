'use client';

import { usePlatformSettings } from '@/contexts/PlatformSettingsContext';
import Link from 'next/link';

export function PoweredByFooter({ note, showBusinessOwnersLink = true }: { note?: string; showBusinessOwnersLink?: boolean }) {
  const { settings: platformSettings } = usePlatformSettings();
  const platformName = platformSettings?.platformName || 'VisibleShelf';

  return (
    <div className="vs-powered-footer">
      <div className="vs-powered-footer-inner">
        {note ? <p className="vs-powered-footer-note">{note}</p> : null}

        <div className="vs-powered-footer-brand">
          <span>Powered by</span>
          {platformSettings?.logoUrl ? (
            <Link href="/" title={platformName} className="vs-powered-footer-logo">
              <img
                src={platformSettings.logoUrl}
                alt={platformName}
                className="h-6 w-auto object-contain"
                loading="lazy"
                decoding="async"
                width="24"
                height="24"
                style={{ aspectRatio: 'auto' }}
              />
            </Link>
          ) : null}
          <Link href="/">{platformName}</Link>
        </div>

        <div className="vs-powered-footer-links" aria-label="Platform links">
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/legal">Legal</Link>
          <Link href="/support">Support</Link>
          {showBusinessOwnersLink ? (
            <Link href="/place/about" title="For owners of businesses listed in the directory — claim and verify your free listing">
              Claim Your Listing
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
