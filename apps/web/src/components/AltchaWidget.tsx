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

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      if (detail.state === 'verified' && detail.payload) {
        onVerifyRef.current(detail.payload);
      } else if (detail.state === 'unverified' || detail.state === 'error' || detail.state === 'expired') {
        onVerifyRef.current(null);
      }
    };

    import('altcha').then(() => {
      if (cancelled || !containerRef.current) return;
      el = document.createElement('altcha-widget');
      el.setAttribute('challengeurl', challengeUrl);
      el.addEventListener('statechange', handler);
      containerRef.current.appendChild(el);
    }).catch(() => {
      // Widget JS failed to load — leave the container empty; the form's
      // submit gate (payload required) prevents unprotected submission.
    });

    return () => {
      cancelled = true;
      if (el) {
        el.removeEventListener('statechange', handler);
        el.remove();
      }
    };
  }, [challengeUrl]);

  return <div ref={containerRef} className="altcha-container" />;
}
