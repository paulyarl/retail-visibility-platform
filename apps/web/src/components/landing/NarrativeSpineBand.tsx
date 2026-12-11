/**
 * Narrative spine band — the six-stage visibility model as one compact
 * specification rail (parent spec §7.1 slot 2, matrix §2).
 *
 * Static markup on purpose: this renders in the server HTML for signed-out
 * visitors and again inside the stale-cookie fallback in PlatformHomeClient,
 * so it must not depend on framer-motion or client providers.
 */

'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

/**
 * Narrative spine band — the six-stage visibility model as an interactive
 * specification rail (parent spec §7.1 slot 2, matrix §2).
 *
 * Updated to a client component with auto-cycle, hover reveal, and click pin.
 * Server-rendered initial state ensures SEO and fallback are preserved.
 */

const STAGES = [
  {
    label: 'Found',
    headline: 'Found from public evidence.',
    copy: 'Your shelf already has a public trail. VisibleShelf assembles public business information into a listing you can claim.',
  },
  {
    label: 'Claimed',
    headline: 'Claimed by you.',
    copy: 'Verify the details and take ownership. Claiming your listing secures your business and connects your real inventory.',
  },
  {
    label: 'Connected',
    headline: 'Connected to your real inventory.',
    copy: 'Sync your catalog once. Connect your register, spreadsheet, or e-commerce platform to keep your visible stock levels accurate.',
  },
  {
    label: 'Visible',
    headline: 'Visible where nearby shoppers search.',
    copy: 'Show up where it matters. Your products appear in the directory, on Google Search, Shopping, and Maps, and on your own storefront.',
  },
  {
    label: 'Chosen',
    headline: 'Chosen at your counter.',
    copy: 'Drive real-world traffic. Shoppers find exactly what they need and choose to visit your store for pickup or purchase.',
  },
  {
    label: 'Measured',
    headline: 'Measured as demand.',
    copy: 'Understand discovery. The visibility loop helps you see what shoppers are searching for and what your shelf is producing.',
  },
] as const;

export function NarrativeSpineBand() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startTimer = useCallback(() => {
    if (isPinned) return;

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % STAGES.length);
    }, 6000);
  }, [isPinned]);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isPaused && !isPinned) {
      startTimer();
    } else {
      stopTimer();
    }
    return () => stopTimer();
  }, [isPaused, isPinned, startTimer, stopTimer]);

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
      aria-label="The VisibleShelf visibility loop"
      className="border-y-2 border-neutral-900 bg-white"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <h2 className="sr-only">The Visibility Loop</h2>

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
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-neutral-900 border-2 border-neutral-900 mb-8 overflow-hidden rounded-sm">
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
              {/* Active Indicator (Progress Bar or Highlight) */}
              {activeIndex === i && !isPinned && (
                <motion.div
                  className="absolute bottom-0 left-0 right-0 h-1 bg-blue-600 origin-left"
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 6, ease: 'linear' }}
                />
              )}
              {activeIndex === i && isPinned && (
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
            <motion.p
              key={activeIndex}
              initial={{ opacity: 0, x: 10 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.3 }}
              className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-2xl"
            >
              {STAGES[activeIndex].copy}
            </motion.p>
          </AnimatePresence>
        </div>

        {/* Pin state reset button (visible only when pinned) */}
        {isPinned && (
          <button
            onClick={() => setIsPinned(false)}
            className="mt-6 text-xs font-semibold text-neutral-400 hover:text-blue-600 flex items-center gap-1.5 transition-colors"
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
            </svg>
            Resume auto-cycle
          </button>
        )}
      </div>
    </section>
  );
}

export default NarrativeSpineBand;
