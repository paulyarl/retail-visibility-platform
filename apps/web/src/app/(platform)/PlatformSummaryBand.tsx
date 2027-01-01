'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { TIER_PRICING } from '@/lib/tiers/tier-features';

/**
 * The executive summary band — "Stocked shelves shouldn't be a secret" plus
 * the Mission / Vision / Promise pillars.
 *
 * Rendered by `(platform)/page.tsx`, which is a server component: this is a
 * client component only because the reveal animation needs framer-motion, but
 * client components are still server-rendered, so the whole band is in the
 * initial HTML. That is the point — this is the only prose on `/` that
 * explains the product, and crawlers (and unfurlers) never execute the
 * dashboard bundle below it.
 */
export default function PlatformSummaryBand() {
  return (
    <section
      aria-labelledby="platform-summary-title"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 mb-8 sm:mb-12 md:mb-16"
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
      >
        <h2 id="platform-summary-title" className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-3 sm:mb-4">
          Stocked shelves shouldn't be a secret
        </h2>
        <p className="text-base sm:text-lg text-neutral-600 mb-4 sm:mb-5 leading-relaxed max-w-2xl">
          Most nearby shoppers cannot see what is inside your store. VisibleShelf starts
          with a free listing built from public business information, so your business may
          already be in the directory.
        </p>
        <p className="text-base sm:text-lg text-neutral-600 mb-4 sm:mb-5 leading-relaxed max-w-2xl">
          Claim it free on Get Found — no card. Then Get Nearby (${TIER_PRICING.discovery}/mo)
          connects your inventory, from your register or spreadsheet to Google Search, Shopping,
          and Maps, to put your whole catalog on the map: on Google Maps, in the directory, and at
          your own web address, all pointing back to pickup or purchase at your counter. No
          developer, no enterprise budget, no months of setup.
        </p>
        <p className="text-base sm:text-lg text-neutral-900 font-medium mb-6 sm:mb-8 leading-relaxed max-w-2xl">
          One place to run it all: your listing, your products, your hours, your storefront, and
          your checkout.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 mt-6 sm:mt-8">
          <motion.div
            className="relative p-4 sm:p-6 bg-primary-50 rounded-none border-2 border-neutral-900 shadow-[4px_4px_0_0_#1a73e8]"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            <div className="mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-none bg-blue-600 text-white shadow-lg shadow-indigo-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3.2c-2.9 0-5.2 2.3-5.2 5.2 0 3.7 5.2 8.9 5.2 8.9s5.2-5.2 5.2-8.9c0-2.9-2.3-5.2-5.2-5.2Z" />
                <circle cx="12" cy="8.4" r="1.9" />
                <path d="M3.5 19.6h17" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">The problem we solve</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Your products on Google Maps. Your storefront on your domain. Pickup at your counter.
            </p>
            <span className="col-start-2 mt-2 inline-block text-xs font-semibold text-blue-700">Why we built it →</span>
            <Link href="/why-visibleshelf" aria-label="Why we built it" className="absolute inset-0" />
          </motion.div>
          <motion.div
            className="relative p-4 sm:p-6 bg-green-50 rounded-none border-2 border-neutral-900 shadow-[4px_4px_0_0_#16a34a]"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
          >
            <div className="mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-none bg-emerald-600 text-white shadow-lg shadow-emerald-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4.2 9.4 5.6 5h12.8l1.4 4.4" />
                <path d="M4.2 9.4v10.8h16V9.4" />
                <path d="M9.8 20.2v-5.6h4.4v5.6" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">How it should work</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Local shopping as easy as Amazon. No delivery fleet. No 30% commission.
            </p>
            <span className="col-start-2 mt-2 inline-block text-xs font-semibold text-emerald-700">See the three steps →</span>
            <Link href="/getting-started" aria-label="See the three steps" className="absolute inset-0" />
          </motion.div>
          <motion.div
            className="relative p-4 sm:p-6 bg-amber-50 rounded-none border-2 border-neutral-900 shadow-[4px_4px_0_0_#f59e0b]"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.5 }}
          >
            <div className="mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-none bg-amber-500 text-white shadow-lg shadow-amber-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3 5 5.8v5.4c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V5.8L12 3Z" />
                <path d="m9.2 11.4 2 2 3.6-3.9" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">What you get</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Start free. Upgrade when it pays. Cancel anytime.
            </p>
            <span className="col-start-2 mt-2 inline-block text-xs font-semibold text-amber-700">See packages &amp; pricing →</span>
            <Link href="/features#pricing" aria-label="See packages and pricing" className="absolute inset-0" />
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}
