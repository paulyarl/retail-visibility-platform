'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { SurfacePolicyFootnote } from '@/components/policy/SurfacePolicyFootnote';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { TIER_PRICING } from '@/lib/tiers/tier-features';
import { trackPublicEvent } from '@/lib/analytics';

/**
 * Narrative spine band — the six-stage visibility model as an interactive
 * specification rail (parent spec §7.1 slot 2, matrix §2).
 *
 * Client component: stages auto-advance, hover previews a stage, and click
 * pins it until the reader plays the sequence again. The first stage renders
 * server-side, so signed-out visitors and crawlers still get the full band
 * in the initial HTML (including inside the stale-cookie fallback in
 * PlatformHomeClient).
 *
 * Copy follows MERCHANT_VOICE_GUIDE.md: merchant words ("register", "your
 * inventory", "your counter"), outcome first, no internal terms.
 */

/** Milliseconds per stage while auto-advancing. Long enough to read the
 *  sentence copy (~20 words) before the next stage replaces it. */
const CYCLE_MS = 8000;

interface StageTime {
  note: string;
  status?: { status: 'open' | 'closed' | 'opening-soon' | 'closing-soon'; label: string };
}

interface Stage {
  label: string;
  headline: string;
  copy: string;
  /** Time dimension thread — the shelf state at the stages it touches. */
  time?: StageTime;
}

export const STAGES: readonly Stage[] = [
  {
    label: 'Found',
    headline: 'Found from public evidence.',
    copy: 'Your shop is already in public listings. VisibleShelf turns that information into a listing you can claim free — no card required.',
  },
  {
    label: 'Claimed',
    headline: 'Claimed by you.',
    copy: 'You verify your hours, address, and phone — then you control what shoppers see. Claiming stays free on Get Found.',
    time: {
      note: 'You verify the schedule once — it feeds the state on supported surfaces.',
    },
  },
  {
    label: 'Connected',
    headline: 'Connected to your real inventory.',
    copy: `Get Nearby ($${TIER_PRICING.discovery}/mo) connects your register (Clover, Square, NRS) or a spreadsheet once — your inventory stays in sync automatically.`,
  },
  {
    label: 'Visible',
    headline: 'Visible where nearby shoppers search.',
    copy: 'Nearby shoppers find your products in the directory and at your own web address, plus Google Search, Shopping, and Maps.*',
    time: {
      status: { status: 'open', label: 'Open now • Closes at 9:00 PM EST' },
      note: 'The same open or closed state projects onto supported cards and storefronts.',
    },
  },
  {
    label: 'Chosen',
    headline: 'Chosen at your counter.',
    copy: 'Shoppers find what they need online, then walk in and pick it up at your counter.',
    time: {
      note: 'Shoppers see the state before they drive over.',
    },
  },
  {
    label: 'Measured',
    headline: 'Measured as demand.',
    copy: 'You can see what nearby shoppers searched for and did next — and spot what is in demand on your shelves.',
  },
];

export function NarrativeSpineBand() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  // Only auto-advance while the band is actually on screen. Otherwise the
  // steps keep cycling in the periphery while a merchant reads the section
  // below, which is exactly the "two animations stacked" busyness to avoid.
  const [isInView, setIsInView] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry.isIntersecting),
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const startTimer = useCallback(() => {
    if (isPinned) return;

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % STAGES.length);
    }, CYCLE_MS);
  }, [isPinned]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  // Auto-advance only when the merchant can actually see the band, is not
  // hovering/focused on it, has not pinned a step, and has not asked the
  // OS for reduced motion.
  const shouldCycle = isInView && !isPaused && !isPinned && !prefersReducedMotion;

  useEffect(() => {
    if (shouldCycle) {
      startTimer();
    } else {
      stopTimer();
    }
    return () => stopTimer();
  }, [shouldCycle, startTimer, stopTimer]);

  const handleMouseEnter = (index: number) => {
    if (isPinned) return;
    setActiveIndex(index);
    setIsPaused(true);
  };

  const handleMouseLeave = () => {
    if (isPinned) return;
    setIsPaused(false);
  };

  const handleClick = (index: number) => {
    setActiveIndex(index);
    setIsPinned(true);
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="visibility-steps-title"
      className="border-y-2 border-neutral-900 bg-white"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Visible heading + context: merchants landing mid-scroll need to
            know what this is and how it works before the steps start moving.
            (Guide §6: outcome first, say what happens next.) */}
        <h2
          id="visibility-steps-title"
          className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 leading-tight mb-3"
        >
          How shoppers find you, in six steps
        </h2>
        <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-2xl mb-4">
          From a listing built from public information to a sale at your
          counter.
        </p>
        {/* Engagement prompt, styled as a cue — not body copy. Bold,
            accent-colored, with a pointer affordance so the tabs read as
            tappable at a glance. */}
        <p className="flex items-center gap-2 text-sm sm:text-base font-bold text-primary-700 mb-8">
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 24 24"
            fill="currentColor"
            stroke="none"
            aria-hidden="true"
          >
            <path d="M9 11.24V5.5a2.5 2.5 0 0 1 5 0v5.74c1.21-.81 2-2.18 2-3.74a4 4 0 1 0-8 0c0 1.56.79 2.93 2 3.74Z" opacity=".35" />
            <path d="M13.5 9V5.5a1.5 1.5 0 0 0-3 0v5.94l-1.1-1.65A1.5 1.5 0 0 0 6.9 11.1l3.5 6.1c1.02 1.78 2.86 2.8 4.92 2.8 3.07 0 5.18-2.22 5.18-5.2 0-2.06-.85-3.9-2.28-5.23A4.5 4.5 0 0 0 13.5 9Z" />
          </svg>
          <span className="underline decoration-primary-300 decoration-2 underline-offset-4">
            Hover or tap any step to stop on it and read it in full
          </span>
        </p>

        {/* Headline with dynamic emphasis */}
        <p className="text-lg sm:text-xl md:text-2xl font-bold text-neutral-400 leading-snug mb-8 transition-colors duration-500">
          {STAGES.map((stage, i) => (
            <span
              key={stage.label}
              className={`transition-all duration-500 ${
                activeIndex === i ? 'text-neutral-900' : 'opacity-40'
              }`}
            >
              {stage.headline}{' '}
            </span>
          ))}
        </p>

        {/* Interactive Tabs */}
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-neutral-900 border-2 border-neutral-900 mb-8 overflow-hidden rounded-none">
          {STAGES.map((stage, i) => (
            <li
              key={stage.label}
              onMouseEnter={() => handleMouseEnter(i)}
              onMouseLeave={handleMouseLeave}
              onClick={() => handleClick(i)}
              className={`relative flex items-baseline gap-2 px-3 py-3 sm:py-4 cursor-pointer transition-all duration-300 group ${
                activeIndex === i ? 'bg-white' : 'bg-neutral-50 hover:bg-white'
              }`}
            >
              {/* Active Indicator (Progress Bar or Highlight). Shown only
                  while auto-cycling, so it never animates off-screen. */}
              {activeIndex === i && shouldCycle && (
                <motion.div
                  className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 origin-left"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: CYCLE_MS / 1000, ease: 'linear' }}
                />
              )}
              {activeIndex === i && !shouldCycle && (
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-neutral-900" />
              )}

              <span className={`font-mono text-xs transition-colors duration-300 ${
                activeIndex === i ? 'text-blue-600' : 'text-neutral-500 group-hover:text-neutral-900'
              }`}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className={`text-sm font-bold transition-colors duration-300 ${
                activeIndex === i ? 'text-neutral-900' : 'text-neutral-400 group-hover:text-neutral-900'
              }`}>
                {stage.label}
              </span>
            </li>
          ))}
        </ol>

        {/* Stage Copy with Animation */}
        <div className="min-h-[6rem] sm:min-h-[4rem]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeIndex}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.3 }}
            >
              <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-2xl">
                {STAGES[activeIndex].copy}
              </p>
              {STAGES[activeIndex].time && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {STAGES[activeIndex].time?.status && (
                    <HoursStatusBadge status={STAGES[activeIndex].time.status} size="sm" />
                  )}
                  <span className="text-xs sm:text-sm text-neutral-500">
                    {STAGES[activeIndex].time?.note}
                  </span>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
          {/* §3.3 — the Google-surface claim in step 04 carries the shared
              footnote for every visitor, not just regulated tenants. */}
          <SurfacePolicyFootnote className="mt-4 max-w-2xl text-neutral-400" />
        </div>

        {/* The story's one next step — the claim, free and no card. */}
        <p className="mt-6 text-sm sm:text-base text-neutral-700">
          <Link
            href="/directory?claim=unclaimed"
            onClick={() =>
              trackPublicEvent('cta_click', {
                page: '/',
                label: 'claim_free_listing',
                destination: '/directory?claim=unclaimed',
              })
            }
            className="font-semibold text-blue-700 underline underline-offset-4 hover:text-blue-800"
          >
            Claim your free listing
          </Link>{' '}
          (free, no card).
        </p>

        {/* Pin state reset button (visible only when pinned) */}
        {isPinned && (
          <button
            onClick={() => setIsPinned(false)}
            className="mt-6 text-xs font-semibold text-neutral-400 hover:text-blue-600 flex items-center gap-1.5 transition-colors"
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" stroke="none" aria-hidden="true">
              <path d="M8 5.14v13.72c0 .8.87 1.3 1.56.89l10.5-6.86a1.04 1.04 0 0 0 0-1.78L9.56 4.25A1.04 1.04 0 0 0 8 5.14Z" />
            </svg>
            Play the steps again
          </button>
        )}
      </div>
    </section>
  );
}

export default NarrativeSpineBand;
