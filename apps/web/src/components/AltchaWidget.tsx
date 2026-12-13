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
import { altchaChallengeService } from '@/services/AltchaChallengeService';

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

    // Route the widget's challenge fetches through the platform service
    // layer (makeDefaultRequest — logging + error normalization) rather
    // than its built-in raw fetch. The widget only sees a Response.
    const serviceFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      try {
        const challenge = await altchaChallengeService.fetchChallenge(url);
        return new Response(JSON.stringify(challenge), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      } catch {
        return new Response(JSON.stringify({ error: 'challenge_unavailable' }), {
          status: 502,
          headers: { 'content-type': 'application/json' },
        });
      }
    };

    const destroy = () => {
      if (el) {
        el.removeEventListener('statechange', handler);
        el.remove();
        el = null;
      }
    };

    const mount = async (autoVerify = false) => {
      if (cancelled || !containerRef.current) return;
      destroy();
      const next = document.createElement('altcha-widget');
      next.addEventListener('statechange', handler);
      // altcha v3 config, two paths (v2's `challengeurl` attribute is ignored
      // — a missing challenge fetches the page URL as HTML):
      // 1. `challenge` is a declared String prop — setting it pre-connect
      //    lands in $$d → $$props.challenge → the mount-time user_effect
      //    configures it.
      // 2. `fetch` is NOT a prop — it only goes through configure(), which
      //    is exposed on the component instance and is null until
      //    connectedCallback mounts it (one microtask after append). So the
      //    element must be in the DOM before configure can be called.
      (next as unknown as { challenge: string }).challenge = challengeUrl;
      el = next;
      containerRef.current.appendChild(el);
      // Poll rather than a single microtask — $$c mounts inside an async
      // connectedCallback, so give it a few ticks. If configure never
      // appears the widget degrades to its built-in fetch on the challenge
      // URL, which still works (it just bypasses the service layer).
      for (let i = 0; i < 5 && !cancelled; i++) {
        const configure = (next as unknown as { configure?: (c: Record<string, unknown>) => void }).configure;
        if (typeof configure === 'function') {
          try { configure.call(next, { fetch: serviceFetch }); } catch { /* keep defaults */ }
          break;
        }
        await new Promise((r) => setTimeout(r, 25));
      }
      // Error-triggered remount: the user already consented by checking —
      // re-run verification on the fresh widget so a transient failure
      // self-heals instead of dead-ending on an unchecked box.
      if (autoVerify && !cancelled) {
        void (next as unknown as { verify?: () => Promise<unknown> }).verify?.();
      }
    };

    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent).detail || {};
      if (detail.state === 'verified' && detail.payload) {
        attempts = 0;
        onVerifyRef.current(detail.payload);
      } else if (detail.state === 'error') {
        onVerifyRef.current(null);
        if (attempts < RETRY_DELAYS.length) {
          retryTimer = setTimeout(() => mount(true), RETRY_DELAYS[attempts]);
          attempts += 1;
        }
      } else if (detail.state === 'expired') {
        onVerifyRef.current(null);
        // The challenge has a ~5-min server TTL and v3 has no
        // refetch-on-expire — the widget silently unchecks and leaves a
        // payload the API will reject at submit. Re-verify in place:
        // verify() re-fetches a fresh challenge through serviceFetch and
        // the VERIFIED state re-checks the box. The verified-state guard
        // skips redundant work when 'expired' was a transient mid-verify
        // transition; the attempts cap stops a verify→expired loop (e.g.
        // client clock skew making every challenge stale on arrival).
        if (attempts < RETRY_DELAYS.length) {
          const target = el as (HTMLElement & {
            getState?: () => string;
            verify?: () => Promise<unknown>;
          }) | null;
          retryTimer = setTimeout(() => {
            if (target && target.getState?.() !== 'verified') {
              void target.verify?.();
            }
          }, RETRY_DELAYS[attempts]);
          attempts += 1;
        }
      } else if (detail.state === 'unverified') {
        onVerifyRef.current(null);
      }
    };

    import('altcha').then(() => mount()).catch(() => {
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
