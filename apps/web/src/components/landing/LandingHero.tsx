"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { ShelfShader } from "./ShelfShader";
import { trackPublicEvent } from "@/lib/analytics";
import { trackBehaviorClient } from "@/utils/behaviorTracking";
import { SurfacePolicyFootnote } from "@/components/policy/SurfacePolicyFootnote";
import { TIER_PRICING } from "@/lib/tiers/tier-features";

// The H1 sets the subject — products. The rotation is the three-step motion
// of the pivot narrative (merchant-comm spec §11.1): claim → connect → map,
// closing on the time dimension from docs/HOURS_DISPLAY_MANAGEMENT_PAINPOINT_SPEC.md
// — business status becomes shelf status on supported cards before a click.
// Step 2 names the package that pays for it (Get Nearby) — connecting
// inventory is not part of the free listing. Price reads from TIER_PRICING.
export const CAPABILITIES = [
  "Claim your free listing.",
  `Connect your inventory — Get Nearby, $${TIER_PRICING.discovery}/mo.`,
  "Put your products on the map.",
  "Show shoppers you're open — before they click.",
];

const BASE_TEXT = "Your shelves, visible where neighbors search";

export function LandingHero({ businessCount }: { businessCount?: number }) {
  const [animatedSuffix, setAnimatedSuffix] = useState<string>(CAPABILITIES[0]);
  const typingStateRef = useRef({
    suggestionIndex: 0,
    charIndex: CAPABILITIES[0].length,
    deleting: true,
    running: true,
  });
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAnimatedSuffix(CAPABILITIES[0]);
      return;
    }

    typingStateRef.current.running = true;
    const typeSpeed = 70;
    const deleteSpeed = 40;
    const pauseAtEnd = 1400;
    const pauseBetween = 500;

    function schedule(fn: () => void, delay: number) {
      const id = window.setTimeout(fn, delay);
      timersRef.current.push(id);
    }

    function clearTimers() {
      for (const id of timersRef.current) window.clearTimeout(id);
      timersRef.current = [];
    }

    function step() {
      if (!typingStateRef.current.running) return;

      const state = typingStateRef.current;
      const current = CAPABILITIES[state.suggestionIndex % CAPABILITIES.length] || "";

      if (!state.deleting) {
        const nextIndex = state.charIndex + 1;
        const next = current.slice(0, nextIndex);
        setAnimatedSuffix(next);
        state.charIndex = nextIndex;
        if (nextIndex >= current.length) {
          schedule(() => {
            state.deleting = true;
            step();
          }, pauseAtEnd);
        } else {
          schedule(step, typeSpeed);
        }
      } else {
        const nextIndex = Math.max(0, state.charIndex - 1);
        const next = current.slice(0, nextIndex);
        setAnimatedSuffix(next);
        state.charIndex = nextIndex;
        if (nextIndex <= 0) {
          state.deleting = false;
          state.suggestionIndex = (state.suggestionIndex + 1) % CAPABILITIES.length;
          schedule(step, pauseBetween);
        } else {
          schedule(step, deleteSpeed);
        }
      }
    }

    clearTimers();
    schedule(step, pauseAtEnd);
    return () => {
      typingStateRef.current.running = false;
      clearTimers();
    };
  }, []);

  const scrollToContent = () => {
    const el = document.getElementById("landing-content");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section
      className="relative w-full"
      style={{ height: "100vh", minHeight: "600px", background: "var(--vs-paper)" }}
      aria-label="VisibleShelf landing hero"
    >
      {/* Shader background */}
      <ShelfShader
        className="absolute inset-0"
        style={{ zIndex: 1 }}
      />

      {/* Dark overlay gradient for text readability */}
      <div
        className="absolute inset-0"
        style={{
          zIndex: 2,
          background:
            "radial-gradient(ellipse at center, rgba(10,10,15,0.2) 0%, rgba(10,10,15,0.55) 100%)",
          pointerEvents: "none",
        }}
      />

      {/* Content overlay */}
      <div
        className="vs-hero-content relative z-10 flex justify-center"
        style={{ pointerEvents: "none", padding: "24px" }}
      >
        <div className="max-w-3xl w-full text-center" style={{ pointerEvents: "auto" }}>
          <p className="text-white/70 text-xs sm:text-sm font-medium mb-3 sm:mb-4">
            Your shelf, made visible.
          </p>
          <h1 className="text-white text-3xl sm:text-5xl md:text-6xl font-semibold tracking-tight">
            {BASE_TEXT}
          </h1>
          <div className="mt-2 sm:mt-3 text-lg sm:text-2xl md:text-3xl font-medium text-white/80 min-h-[1.5em]">
            {animatedSuffix}
            <span className="inline-block w-[3px] h-[0.9em] ml-1 align-middle bg-current opacity-70 motion-safe:animate-pulse" />
          </div>
          <p className="text-gray-300/90 mt-4 sm:mt-6 text-sm sm:text-base md:text-lg max-w-xl mx-auto">
            Claim the listing we already built. Get Found is free, no card. Then connect your register
            or spreadsheet and put your products on Google Maps,* in the directory, and at your own
            web address, all pointing to pickup at your counter.
          </p>
          {/* §3.3 — the Google Maps promise carries the shared footnote for
              every visitor (headline "on the map" stands — not a Google claim). */}
          <SurfacePolicyFootnote className="mt-3 max-w-xl mx-auto text-white/40" />

          {/* CTA buttons — the seeded claim path is the primary action; direct
              signup sits beside it as the one secondary plate. */}
          <div className="mt-6 sm:mt-8 flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4">
            <Link
              href="/directory?claim=unclaimed"
              data-vs-cta="primary"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPublicEvent('cta_click', { page: '/', label: 'claim_free_listing', destination: '/directory?claim=unclaimed' });
                trackBehaviorClient({
                  entityType: 'platform',
                  entityId: 'home_hero_claim',
                  entityName: 'Claim your free listing (hero)',
                  pageType: 'platform_home',
                });
              }}
              className="w-full sm:w-auto px-6 py-3 rounded-none text-white font-semibold border border-white/20 hover:border-white/40 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: "rgba(15,15,20,0.5)", backdropFilter: "blur(8px)" }}
            >
              Claim your free listing
            </Link>
            <Link
              href="/auth/signup?utm_content=hero"
              data-vs-cta="secondary"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPublicEvent('cta_click', { page: '/', label: 'create_free_account', destination: '/auth/signup' });
                trackBehaviorClient({
                  entityType: 'platform',
                  entityId: 'home_hero_signup',
                  entityName: 'Start free (hero)',
                  pageType: 'platform_home',
                });
              }}
              className="w-full sm:w-auto px-6 py-3 rounded-none text-black font-semibold hover:bg-gray-100 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: "rgba(255,255,255,0.95)" }}
            >
              Start free — no card
            </Link>
          </div>

          {/* Escape line — proof and shopper paths stay above the fold without
              competing with the two merchant actions as plates. */}
          <div className="mt-4 sm:mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs sm:text-sm text-white/70">
            <span>Just looking?</span>
            <a
              href="https://visibleshelf.com/tenant/tid-25we5qgj"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPublicEvent('cta_click', { page: '/', label: 'see_live_storefront', destination: 'tenant_demo' });
                trackBehaviorClient({
                  entityType: 'platform',
                  entityId: 'home_hero_demo',
                  entityName: 'See a live storefront (hero)',
                  pageType: 'platform_home',
                });
              }}
              className="hover:text-white transition-colors underline underline-offset-4"
            >
              See a live storefront
            </a>
            <Link
              href="/directory"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                trackPublicEvent('cta_click', { page: '/', label: 'browse_directory', destination: '/directory' });
                trackBehaviorClient({
                  entityType: 'platform',
                  entityId: 'home_hero_browse',
                  entityName: 'Browse the directory (hero)',
                  pageType: 'platform_home',
                });
              }}
              className="hover:text-white transition-colors underline underline-offset-4"
            >
              Browse the directory
            </Link>
          </div>

          {/* Trust strip */}
          <div className="mt-6 sm:mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs sm:text-sm text-white/70">
            {typeof businessCount === "number" && businessCount > 0 && (
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" />{businessCount.toLocaleString()} shops on VisibleShelf</span>
            )}
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5" aria-hidden="true" />Built for shops like yours</span>
          </div>

          {/* Discoverability */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm text-white/60">
            <Link href="/place/about" className="hover:text-white transition-colors">How it works</Link>
            <a href="/features" className="hover:text-white transition-colors">Features</a>
            <Link href="/features/hours" onClick={() => trackPublicEvent('cta_click', { page: '/', label: 'hours_feature_link', destination: '/features/hours' })} className="hover:text-white transition-colors">Hours &amp; live status</Link>
            <Link href="/features#pricing" onClick={() => trackPublicEvent('pricing_anchor_click', { page: '/' })} className="hover:text-white transition-colors">Pricing</Link>
            <a href="/partner" className="hover:text-white transition-colors">Partner program</a>
          </div>

          {/* Three-doors awareness — same store on every surface. */}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-white/50">
            <span>Same products, three places:</span>
            <Link href="/tenant/tid-25we5qgj" className="hover:text-white transition-colors">in the directory</Link>
            <a href="https://place-shelf.visibleshelf.com" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">at your Visible Shelf address</a>
            <a href="https://placeshelf.store" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">your own address</a>
          </div>
        </div>
      </div>

      {/* Scroll indicator */}
      <button
        onClick={scrollToContent}
        className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 text-white/50 hover:text-white/80 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        style={{ pointerEvents: "auto" }}
        aria-label="Scroll to content"
      >
        <svg
          className="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3" />
        </svg>
      </button>
    </section>
  );
}
