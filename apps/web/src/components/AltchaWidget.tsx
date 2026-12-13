'use client';

/**
 * AltchaWidget — React wrapper for the ALTCHA proof-of-work custom element.
 *
 * Renders the widget manually (document.createElement) rather than via JSX so
 * no intrinsic-element type augmentation is needed and SSR/hydration never
 * sees the custom tag. Loads the widget JS lazily — it only ships to pages
 * with public intake forms.
 *
 * The widget fetches its challenge from the same-origin proxy
 * (/api/public/altcha/challenge → API), solves it in a web worker, and
 * reports via the 'statechange' event: detail.state === 'verified' carries
 * the base64 payload the form must submit as `altcha`.
 */
import { useEffect, useRef } from 'react';

interface AltchaWidgetProps {
  /** Called with the base64 solution payload when verified, null when the
   *  widget resets/expires/errors — forms should clear their state then. */
  onVerify: (payload: string | null) => void;
  challengeUrl?: string;
}

export default function AltchaWidget({ onVerify, challengeUrl = '/api/public/altcha/challenge' }: AltchaWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onVerifyRef = useRef(onVerify);
  onVerifyRef.current = onVerify;

  useEffect(() => {
    let el: HTMLElement | null = null;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    // The stock widget emits 'error' once on a failed challenge fetch and
    // never retries — a transient blip (deploy window, upstream 5xx/HTML
    // error page) would dead-end the form until reload. Remounting the
    // element re-runs connectedCallback → refetch, so recover with backoff.
    const RETRY_DELAYS = [3000, 8000, 15000, 30000];

    const destroy = () => {
      if (el) {
        el.removeEventListener('statechange', handler);
        el.remove();
        el = null;
      }
    };

    const mount = () => {
      if (cancelled || !containerRef.current) return;
      destroy();
      el = document.createElement('altcha-widget');
      el.setAttribute('challengeurl', challengeUrl);
      el.setAttribute('refetchonexpire', '');
      el.addEventListener('statechange', handler);
      containerRef.current.appendChild(el);
    };

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      if (detail.state === 'verified' && detail.payload) {
        attempts = 0;
        onVerifyRef.current(detail.payload);
      } else if (detail.state === 'error') {
        onVerifyRef.current(null);
        if (attempts < RETRY_DELAYS.length) {
          retryTimer = setTimeout(mount, RETRY_DELAYS[attempts]);
          attempts += 1;
        }
      } else if (detail.state === 'unverified' || detail.state === 'expired') {
        onVerifyRef.current(null);
      }
    };

    import('altcha').then(mount).catch(() => {
      // Widget JS failed to load — leave the container empty; the form's
      // submit gate (payload required) prevents unprotected submission.
    });

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      destroy();
    };
  }, [challengeUrl]);

  return <div ref={containerRef} className="altcha-container" />;
}
