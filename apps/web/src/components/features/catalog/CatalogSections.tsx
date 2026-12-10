'use client';

/**
 * CatalogSections — verbatim extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §10.1, Slice 1 batch D).
 *
 * Copy is verbatim-locked in this slice: Quick Start + scanning integration,
 * the inventory-input comparison, SKU product-intelligence comparison, and
 * the analytics highlight moved here unchanged. The customer-facing
 * storefront examples were split to /features/storefront. Narrative
 * rewriting happens only after copy approval in Slice 3.
 */
import { motion } from 'framer-motion';
import Image from 'next/image';
import { CheckMark, CrossMark, StarMark } from '@/components/features/shared';

export default function CatalogSections() {
  return (
    <>
      {/* Quick Start + Scanning Integration Callout */}
      <section className="py-16 bg-blue-700">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center mb-12"
          >
            <div className="inline-block bg-yellow-400 text-yellow-900 px-4 py-2 rounded-full font-bold text-sm mb-4">
                WORK TOGETHER
            </div>
            <h2 className="text-4xl md:text-5xl font-bold text-white mb-4">
              Quick Start Wizard + Product Scanning
            </h2>
            <p className="text-xl text-blue-100 max-w-3xl mx-auto">
              These features work best together as a <strong className="text-yellow-300">single workflow</strong>: generate a starter catalog, then scan to enrich it with real product data.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {/* Step 1: Quick Start */}
            <motion.div
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="bg-white rounded-xl p-6 shadow-2xl"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-blue-600">1</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Quick Start Wizard
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Generate in 5 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Generate <strong>a starter catalog quickly</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Basic info (name, category, price)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-yellow-600 mt-0.5"></span>
                  <span>Missing: Images, descriptions, specs</span>
                </li>
              </ul>
            </motion.div>

            {/* Step 2: Product Scanning */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="bg-white rounded-xl p-6 shadow-2xl border-4 border-yellow-400"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-purple-600">2</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Product Scanning
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Enrich in 50 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span><strong>Detects matching products</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Adds professional images (3+)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Adds descriptions & specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Enriches existing products (no duplicates!)</span>
                </li>
              </ul>
            </motion.div>

            {/* Step 3: Result */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.6, delay: 0.4 }}
              className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 shadow-2xl"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl"></span>
                </div>
                <h3 className="text-xl font-bold text-white mb-2">
                  Complete Products
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Ready in 55 minutes</p>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span><strong>100 fully enriched products</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Professional images & descriptions</span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Complete specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Ready for Google Shopping</span>
                </li>
              </ul>
            </motion.div>
          </div>

          {/* Time Savings Comparison */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.5 }}
            className="bg-white rounded-xl p-8 shadow-2xl"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Old Way */}
              <div>
                <h4 className="text-lg font-bold text-red-600 mb-4 flex items-center gap-2">
                  <span className="text-2xl"></span>
                  The Old Way (Manual Entry)
                </h4>
                <div className="space-y-3 text-neutral-700">
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Enter 100 products manually</span>
                    <span className="font-bold text-red-600">16.7 hours</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Labor cost (@$25/hour)</span>
                    <span className="font-bold text-red-600">$417.50</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-red-50 rounded-lg">
                    <span>Data quality</span>
                    <span className="font-bold text-red-600">Inconsistent</span>
                  </div>
                </div>
              </div>

              {/* New Way */}
              <div>
                <h4 className="text-lg font-bold text-green-600 mb-4 flex items-center gap-2">
                  <span className="text-2xl"></span>
                  The connected path (Quick Start + scan)
                </h4>
                <div className="space-y-3 text-neutral-700">
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Quick Start + Scan enrichment</span>
                    <span className="font-bold text-green-600">55 minutes</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Labor cost (@$25/hour)</span>
                    <span className="font-bold text-green-600">$22.92</span>
                  </div>
                  <div className="flex justify-between items-center p-3 bg-green-50 rounded-lg">
                    <span>Data quality</span>
                    <span className="font-bold text-green-600">Professional</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Savings Summary */}
            <div className="mt-8 pt-8 border-t-2 border-neutral-200">
              <div className="text-center">
                <p className="text-2xl font-bold text-neutral-900 mb-2">
                    Hours of data entry become a starter catalog in minutes
                </p>
                <p className="text-neutral-600">
                  Generate the products, then scan barcodes to enrich them with real data.
                </p>
              </div>
            </div>
          </motion.div>

          {/* Key Insight */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.6 }}
            className="mt-8 bg-yellow-400 rounded-xl p-6 text-center"
          >
            <p className="text-xl font-bold text-yellow-900 mb-2">
                The Key: They Work TOGETHER, Not Against Each Other
            </p>
            <p className="text-neutral-800 max-w-3xl mx-auto">
              Quick Start Wizard creates the foundation quickly. Product Scanning enriches it with professional product data.
              The result is a more complete catalog with far less manual work.
            </p>
          </motion.div>
        </div>
      </section>

      {/* Quick Start Comparison */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">Ways to get your inventory in — compared<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-16 bg-blue-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              A faster way to build your first catalog
            </h2>
            <p className="text-xl text-neutral-600">
              Choose the path that fits how your inventory already exists.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Barcode Scanning */}
            <div className="bg-white rounded-xl p-6 border-2 border-red-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Barcode Scanning</h3>
                <div className="text-red-600 font-semibold text-sm mt-1">Old Way </div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Scan each product manually</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Need expensive equipment</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>3+ hours for 50 products</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Tedious and error-prone</span>
                </li>
              </ul>
            </div>

            {/* CSV Import */}
            <div className="bg-white rounded-xl p-6 border-2 border-orange-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">CSV Import</h3>
                <div className="text-orange-600 font-semibold text-sm mt-1">Better, But... </div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Requires data cleanup</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Need spreadsheet skills</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Format must be perfect</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Still takes 1-2 hours</span>
                </li>
              </ul>
            </div>

            {/* Quick Start */}
            <div className="bg-blue-600 rounded-xl p-6 border-2 border-blue-400 shadow-xl scale-105">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-white">Quick Start Wizard</h3>
                <div className="text-amber-700 font-semibold text-sm mt-1">A quicker way to a full catalog</div>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">A 50-product starter catalog in minutes</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">No special equipment needed</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">No spreadsheets required</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Dramatically faster than manual entry</span>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="inline-block bg-white rounded-lg px-6 py-4 shadow-lg border-2 border-green-200">
              <p className="text-lg font-bold text-neutral-900 mb-1">
                  Getting to a first catalog
              </p>
              <div className="flex items-center justify-center gap-6 text-sm">
                <div>
                  <span className="text-red-600 font-semibold">Scanning or CSV:</span> hours of prep
                </div>
                <div>
                  <span className="text-green-600 font-bold">Quick Start:</span> a starter catalog in minutes
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
      </details>

      {/* SKU Scanning Comparison - Product Intelligence */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">How scanning compares — product intelligence in detail<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-16 bg-gradient-to-br from-green-50 via-emerald-50 to-teal-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <div className="inline-block bg-yellow-400 text-green-900 text-sm px-4 py-1 rounded-full font-bold mb-4">
                PRODUCT INTELLIGENCE
            </div>
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Rich product data, without a data team
            </h2>
            <p className="text-xl text-neutral-600">
              Give shoppers the nutrition facts, allergen warnings, and specs they expect from big-chain sites — automatically, from a barcode scan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Shopify/WooCommerce */}
            <div className="bg-white rounded-xl p-6 border-2 border-red-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Typical store builders</h3>
                <div className="text-red-600 font-semibold text-sm mt-1">Manual by default</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Product details entered by hand</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Nutrition & allergen data not built in</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Rich product data needs plugins or apps</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-500" />
                  <span>Basic product pages out of the box</span>
                </li>
              </ul>
            </div>

            {/* Major Retailers */}
            <div className="bg-white rounded-xl p-6 border-2 border-orange-200">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-neutral-900">Major chains</h3>
                <div className="text-orange-600 font-semibold text-sm mt-1">Rich data — for a price</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Complete nutrition facts</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Allergen warnings</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-500" />
                  <span>Environmental data</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Requires enterprise data teams</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-500" />
                  <span>Out of reach for independents</span>
                </li>
              </ul>
            </div>

            {/* Our Platform */}
            <div className="bg-gradient-to-br from-green-500 to-emerald-600 rounded-xl p-6 border-2 border-green-400 shadow-xl scale-105">
              <div className="text-center mb-4">
                <div className="text-4xl mb-2"></div>
                <h3 className="font-bold text-lg text-white">VisibleShelf</h3>
                <div className="text-amber-700 font-semibold text-sm mt-1">Big-chain data, small-retailer simple</div>
              </div>
              <ul className="space-y-2 text-sm text-white">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Complete nutrition facts</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Allergen warnings & dietary info</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Environmental impact data</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Product specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span className="font-medium">Built for local retailers</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Analytics Dashboard Highlight */}
          <div className="mt-8 bg-blue-600 rounded-xl p-6 text-white">
            <div className="text-center">
              <h3 className="text-2xl font-bold mb-3">PLUS: Real-Time Inventory Intelligence</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Analytics Dashboard</p>
                  <p className="text-xs mt-1 opacity-90">Track your scanning activity</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Data Quality</p>
                  <p className="text-xs mt-1 opacity-90">See completeness metrics</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Preview Tool</p>
                  <p className="text-xs mt-1 opacity-90">Check before you scan</p>
                </div>
                <div className="bg-white/10 rounded-lg p-4">
                  <div className="text-3xl mb-2"></div>
                  <p className="font-semibold">Cost Savings</p>
                  <p className="text-xs mt-1 opacity-90">See your ROI</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="inline-block bg-white rounded-lg px-6 py-4 shadow-lg border-2 border-green-400">
              <p className="text-lg font-bold text-neutral-900 mb-1">
                Why it matters
              </p>
              <p className="text-sm text-neutral-700">
                Small retailers can now match major chains on product information quality.
                <br />
                <span className="text-green-600 font-semibold">What used to take a data team now happens automatically.</span>
              </p>
            </div>
          </div>
        </div>
      </section>
      </details>
    </>
  );
}
