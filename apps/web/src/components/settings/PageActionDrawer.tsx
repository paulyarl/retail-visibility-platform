'use client';

/**
 * PageActionDrawer — right-side drawer that loads another app page inline,
 * same pattern as the prospect Composer drawer on Communications. Action
 * chips open their destination here instead of navigating away or spawning
 * a browser tab; the target renders with ?embed=1 so the tenant shell hides
 * its sidebar chrome inside the frame.
 */

import { useEffect, useState } from 'react';
import { ExternalLink, Loader2, X } from 'lucide-react';

interface PageActionDrawerProps {
  title: string;
  subtitle?: string;
  /** App-relative href, e.g. /t/abc123/settings/products */
  href: string;
  onClose: () => void;
}

export default function PageActionDrawer({ title, subtitle, href, onClose }: PageActionDrawerProps) {
  const [loaded, setLoaded] = useState(false);
  const src = `${href}${href.includes('?') ? '&' : '?'}embed=1`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-xl dark:bg-neutral-900">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3 dark:border-neutral-700">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold text-neutral-900 dark:text-white">{title}</h2>
            {subtitle && <p className="truncate text-xs text-neutral-500">{subtitle}</p>}
          </div>
          <div className="flex flex-shrink-0 items-center gap-1">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title="Open full page"
              className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="relative flex-1">
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center text-neutral-400">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          )}
          <iframe
            key={src}
            src={src}
            title={title}
            onLoad={() => setLoaded(true)}
            className="h-full w-full border-0 bg-neutral-50 dark:bg-neutral-950"
          />
        </div>
      </div>
    </div>
  );
}
