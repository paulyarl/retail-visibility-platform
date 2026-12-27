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
import { CheckMark, CrossMark, StarMark } from '@/components/features/shared';

export default function CatalogSections() {
  return (
    <>
      {/* Quick Start + Scanning Integration Callout */}
      <section className="py-24 bg-neutral-900">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div
            className="text-center mb-12"
          >
            <div className="inline-block bg-neutral-100 text-neutral-900 px-4 py-2 font-bold text-sm mb-4 px-3 py-1">
                Work together
            </div>
            <h2 className="text-5xl md:text-5xl font-bold text-white mb-4">
              Quick Start Wizard + Product Scanning
            </h2>
            <p className="text-xl text-neutral-300 max-w-3xl mx-auto">
              These features work best together as a <strong className="text-neutral-100">single workflow</strong>: generate a starter catalog, then scan to enrich it with real product data.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-12">
            {/* Step 1: Quick Start */}
            <div
              className="bg-white p-6 "
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-blue-700">1</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Quick Start Wizard
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Generate a starter catalog</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span>Generate <strong>a starter catalog quickly</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span>Basic info (name, category, price)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-yellow-600 mt-0.5"></span>
                  <span>Missing: Images, descriptions, specs</span>
                </li>
              </ul>
            </div>

            {/* Step 2: Product Scanning */}
            <div
              className="bg-white p-6  border-4 border-yellow-400"
            >
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-2xl font-bold text-purple-600">2</span>
                </div>
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                    Product Scanning
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Enrich as you scan</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span><strong>Finds the matching product</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span>Adds product images (3+)</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span>Adds descriptions & specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span>Enriches existing products — no duplicates</span>
                </li>
              </ul>
            </div>

            {/* Step 3: Result */}
            <div
              className="bg-white border-2 border-neutral-900 p-6 vs-feature-hard-shadow"
            >
              <div className="text-center mb-4">
                <h3 className="text-xl font-bold text-neutral-900 mb-2">
                  Complete Products
                </h3>
                <p className="text-sm text-neutral-600 font-semibold">Ready for your storefront</p>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span><strong>A complete starter catalog</strong></span>
                </li>
                <li className="flex items-start gap-2">
                  <StarMark className="text-amber-500" />
                  <span>Product images & descriptions</span>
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
            </div>
          </div>

          {/* How the pair fits — qualitative; peer paths are covered below */}
          <div
            className="bg-white p-8 border-2 border-neutral-900"
          >
            <h4 className="text-lg font-bold text-neutral-900 mb-3">
              Generate first, then enrich
            </h4>
            <p className="text-neutral-700 leading-relaxed mb-3">
              Quick Start gives you a starter catalog in minutes; scanning adds the product
              details (images, descriptions, specifications) as you go. The wizard creates the
              foundation, scanning completes it.
            </p>
            <p className="text-sm text-neutral-600">
              Already have your own product data? Register sync, NRS pricebook, the item wizard, and your
              own CSV are peer paths, covered below.
            </p>
          </div>

          {/* Key Insight */}
          <div
            className="mt-8 bg-neutral-100 p-6 text-center"
          >
            <p className="text-xl font-bold text-neutral-900 mb-2">
                Start with a starter catalog, then let scanning fill it in
            </p>
            <p className="text-neutral-800 max-w-3xl mx-auto">
              Quick Start gives you a catalog in minutes. Scanning adds images, descriptions, and
              specifications as you go — so the catalog gets more complete with every scan.
            </p>
          </div>
        </div>
      </section>

      {/* Intake paths — peer routes to the same catalog; no ranking (spec §10.1) */}
      <section className="py-24 bg-neutral-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl md:text-5xl font-bold text-neutral-900 mb-4">
              Connect your inventory your way
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Every path ends at the same catalog. Pick the one that matches how your inventory
              already exists; you only need the one you have.
            </p>
          </div>

          <div className="border-2 border-neutral-900 bg-white">
            <div className="hidden md:grid grid-cols-[13rem_1fr_9rem] gap-4 border-b-2 border-neutral-900 px-5 py-3 text-xs font-semibold text-neutral-500">
              <span>Path</span>
              <span>What you bring</span>
              <span>Freshness</span>
            </div>
            {[
              {
                path: 'Clover register',
                bring: 'A Clover register connection: items and stock sync straight from the register.',
                freshness: 'Automatic sync',
              },
              {
                path: 'Square register',
                bring: 'A Square register connection: items and stock sync straight from the register.',
                freshness: 'Automatic sync',
              },
              {
                path: 'NRS pricebook',
                bring: 'Your NRS pricebook export, uploaded in a click.',
                freshness: 'On upload',
              },
              {
                path: 'Item wizard / manual entry',
                bring: 'Walk items through name, price, variants, and photos, no register required.',
                freshness: 'As you enter',
              },
              {
                path: 'Your own CSV',
                bring: 'A spreadsheet export you build yourself, imported as your catalog.',
                freshness: 'On import',
              },
              {
                path: 'Quick Start + barcode scanning',
                bring: 'Generate a starter catalog, then scan barcodes to enrich it with real product data.',
                freshness: 'On scan',
              },
            ].map((row) => (
              <div
                key={row.path}
                className="grid grid-cols-1 md:grid-cols-[13rem_1fr_9rem] gap-1 md:gap-4 border-t border-neutral-300 px-5 py-4 first:border-t-0 md:first:border-t"
              >
                <span className="text-sm font-bold text-neutral-900">{row.path}</span>
                <span className="text-sm text-neutral-700 leading-relaxed">{row.bring}</span>
                <span className="text-xs font-semibold text-neutral-500 md:pt-0.5">{row.freshness}</span>
              </div>
            ))}
          </div>

          <p className="mt-6 text-center text-sm text-neutral-600">
            Whichever path you choose, your first 5 product slots are free — and they go on the map where shoppers browse.
          </p>

          <figure className="mt-10">
            <img
              src="/images/marketing/illustrations/ill-03-four-paths.svg"
              alt="Four equal input paths — register, pricebook, spreadsheet and scan — each converging into the same product database"
              className="mx-auto w-full max-w-2xl"
            />
            <figcaption className="mt-3 text-center text-xs text-neutral-500">
              Illustrative — every path ends up in the same product list.
            </figcaption>
          </figure>
        </div>
      </section>
      
      {/* SKU Scanning Comparison - Product Intelligence */}
            <section className="py-24 bg-neutral-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <div className="inline-block bg-neutral-100 text-green-900 text-sm px-4 py-1 font-bold mb-4">
                Product intelligence
            </div>
            <h2 className="text-5xl font-bold text-neutral-900 mb-4">
              Rich product data, without a data team
            </h2>
            <p className="text-xl text-neutral-600">
              Give shoppers the nutrition facts, allergen warnings, and specs they expect from big-chain sites, automatically, from a barcode scan.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Shopify/WooCommerce */}
            <div className="bg-white p-6 border-2 border-red-200">
              <div className="text-center mb-4">
                <h3 className="font-bold text-lg text-neutral-900">Typical store builders</h3>
                <div className="text-red-700 font-semibold text-sm mt-1">Manual by default</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-700" />
                  <span>Product details entered by hand</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-700" />
                  <span>Nutrition & allergen data not built in</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-700" />
                  <span>Rich product data needs plugins or apps</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-red-700" />
                  <span>Basic product pages out of the box</span>
                </li>
              </ul>
            </div>

            {/* Major Retailers */}
            <div className="bg-white p-6 border-2 border-orange-200">
              <div className="text-center mb-4">
                <h3 className="font-bold text-lg text-neutral-900">Major chains</h3>
                <div className="text-orange-800 font-semibold text-sm mt-1">Rich data for a price</div>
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
                  <CrossMark className="text-orange-800" />
                  <span>Requires enterprise data teams</span>
                </li>
                <li className="flex items-start gap-2">
                  <CrossMark className="text-orange-800" />
                  <span>Out of reach for independents</span>
                </li>
              </ul>
            </div>

            {/* Our Platform */}
            <div className="bg-white border-2 border-neutral-900 p-6 vs-feature-hard-shadow vs-feature-pop md:scale-105">
              <div className="text-center mb-4">
                <h3 className="font-bold text-lg text-neutral-900">VisibleShelf</h3>
                <div className="text-neutral-600 font-semibold text-sm mt-1">Big-chain data, small-retailer simple</div>
              </div>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span className="font-semibold">Complete nutrition facts</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span className="font-semibold">Allergen warnings & dietary info</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span className="font-semibold">Environmental impact data</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span className="font-semibold">Product specifications</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-700" />
                  <span className="font-semibold">Built for local retailers</span>
                </li>
              </ul>
            </div>
          </div>

          {/* Analytics Dashboard Highlight */}
          <div className="mt-8 bg-white border-2 border-neutral-900 p-6 vs-feature-hard-shadow">
            <div className="text-center">
              <h3 className="text-2xl font-bold mb-3">Plus: know what's in your catalog</h3>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-6">
                <div className="bg-neutral-50 border border-neutral-200 p-4">
                  <p className="font-semibold">Scanning activity</p>
                  <p className="text-xs mt-1 opacity-90">Track what you've scanned</p>
                </div>
                <div className="bg-neutral-50 border border-neutral-200 p-4">
                  <p className="font-semibold">Completeness</p>
                  <p className="text-xs mt-1 opacity-90">See what's still missing</p>
                </div>
                <div className="bg-neutral-50 border border-neutral-200 p-4">
                  <p className="font-semibold">Preview</p>
                  <p className="text-xs mt-1 opacity-90">Check a product before you scan</p>
                </div>
                <div className="bg-neutral-50 border border-neutral-200 p-4">
                  <p className="font-semibold">Savings</p>
                  <p className="text-xs mt-1 opacity-90">See what you've saved</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center">
            <div className="inline-block bg-white px-6 py-4 vs-feature-hard-shadow border-2 border-green-400">
              <p className="text-lg font-bold text-neutral-900 mb-1">
                Why it matters
              </p>
              <p className="text-sm text-neutral-700">
                Small retailers can now match major chains on product information quality.
                <br />
                <span className="text-green-700 font-semibold">What used to take a data team now happens automatically.</span>
              </p>
            </div>
          </div>
        </div>
      </section>
          </>
  );
}
