'use client';

import { motion } from 'framer-motion';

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
      className="max-w-4xl mx-auto px-3 sm:px-4 pt-6 sm:pt-8 mb-8 sm:mb-12 md:mb-16 text-center"
    >
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, delay: 0.2 }}
      >
        <h2 id="platform-summary-title" className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-3 sm:mb-4">
          Stocked shelves shouldn't be a secret
        </h2>
        <p className="text-base sm:text-lg text-neutral-600 mb-4 sm:mb-5 leading-relaxed max-w-2xl mx-auto">
          Most nearby shoppers cannot see what is inside your store. VisibleShelf starts
          with a free listing built from public business information, so your business may
          already be in the directory.
        </p>
        <p className="text-base sm:text-lg text-neutral-600 mb-6 sm:mb-8 leading-relaxed max-w-2xl mx-auto">
          Claim it, connect your inventory, from Clover POS to Google Search, Shopping, and
          Maps, and put your products
          on the map: on Google Maps, in the directory, and on your storefront, all pointing back
          to pickup or purchase at your counter. No developer, no enterprise budget, no months of
          setup.
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 mt-6 sm:mt-8">
          <motion.div
            className="p-4 sm:p-6 bg-primary-50 rounded-xl border-2 border-primary-100"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-indigo-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3.2c-2.9 0-5.2 2.3-5.2 5.2 0 3.7 5.2 8.9 5.2 8.9s5.2-5.2 5.2-8.9c0-2.9-2.3-5.2-5.2-5.2Z" />
                <circle cx="12" cy="8.4" r="1.9" />
                <path d="M3.5 19.6h17" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">Why we exist</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Put your products, not just your business, on the map with discovery and selling tools that used to be reserved for big chains.
            </p>
          </motion.div>
          <motion.div
            className="p-4 sm:p-6 bg-green-50 rounded-xl border-2 border-green-100"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.4 }}
          >
            <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4.2 9.4 5.6 5h12.8l1.4 4.4" />
                <path d="M4.2 9.4v10.8h16V9.4" />
                <path d="M9.8 20.2v-5.6h4.4v5.6" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">What we believe</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Buying from the shop down the street should be as easy as buying from a national chain.
            </p>
          </motion.div>
          <motion.div
            className="p-4 sm:p-6 bg-amber-50 rounded-xl border-2 border-amber-100"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.5 }}
          >
            <div className="mx-auto mb-3 sm:mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-lg shadow-amber-500/25">
              <svg className="h-7 w-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3 5 5.8v5.4c0 4.2 2.9 7.4 7 9 4.1-1.6 7-4.8 7-9V5.8L12 3Z" />
                <path d="m9.2 11.4 2 2 3.6-3.9" />
              </svg>
            </div>
            <h3 className="font-bold text-neutral-900 mb-1 sm:mb-2 text-base sm:text-lg">What you can expect</h3>
            <p className="text-xs sm:text-sm text-neutral-600 leading-relaxed">
              Start free, stay in control: claim your listing at no cost, turn on only what you need, and pay when you're ready to grow.
            </p>
          </motion.div>
        </div>
      </motion.div>
    </section>
  );
}
