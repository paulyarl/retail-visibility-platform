'use client';

/**
 * StorefrontSections — verbatim extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §10.3, Slice 1 batch D).
 *
 * Copy is verbatim-locked in this slice: the Complete Storefront overview
 * card and the "What Your Customers See on Your Storefront" before/after
 * proof moved here unchanged. Narrative rewriting happens only after copy
 * approval in Slice 3.
 */
import { CheckMark } from '@/components/features/shared';

export default function StorefrontSections() {
  return (
    <>
      <section className="py-24 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Storefront */}
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Complete Storefront</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Product catalog with search</li>
                <li>• Works on phones and tablets</li>
                <li>• Map and directions on every page</li>
                <li>• Found by Google</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">No website developer needed</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-24 bg-neutral-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Rich Storefront Examples */}
          <div className="mt-12 bg-white p-8 border-2 border-green-200 vs-feature-hard-shadow">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              What Your Customers See on Your Storefront
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* A typical online listing */}
              <div>
                <div className="bg-white border-2 border-neutral-900 p-4 mb-3">
                  <h4 className="font-bold text-red-900 mb-2">A typical online listing</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-red-200">
                      <p className="font-semibold">Sparkling Water 12oz</p>
                      <p className="text-xs text-neutral-500">$1.99</p>
                      <p className="text-xs mt-2 text-neutral-600">That's it. Just name and price.</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-neutral-600 italic">
                  A typical online listing: name and price — and not much else to build a shopper's confidence.
                </p>
              </div>

              {/* Your VisibleShelf storefront */}
              <div>
                <div className="bg-white border-2 border-neutral-900 p-4 mb-3">
                  <h4 className="font-bold text-green-900 mb-2">Your VisibleShelf storefront</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-green-400 ">
                      <p className="font-semibold">Sparkling Water Classic 12oz</p>
                      <p className="text-xs text-neutral-500 mb-2">$1.99 • By Riverbend</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Nutrition Facts</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Allergen Info</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Ingredients</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Eco-Score</span>
                        </div>
                      </div>
                      <p className="text-xs mt-2 text-green-700 font-semibold">+ Product images, specs, and more</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-green-700 font-semibold">
                  Everything a shopper wants before they buy.
                </p>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* One store, three addresses */}
      <section className="py-16 bg-white border-t-2 border-neutral-900">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-6">One store, three addresses.</h2>
          <p className="text-lg text-neutral-700 mb-6">Your storefront lives at an address that grows with you:</p>
          <ol className="space-y-4 mb-6">
            <li className="border-l-4 border-neutral-900 pl-4">
              <strong className="text-neutral-900">Your page on VisibleShelf</strong>
              <span className="text-neutral-700"> — live from day one, no setup. Shoppers find it through the directory and your links.</span>
            </li>
            <li className="border-l-4 border-neutral-900 pl-4">
              <strong className="text-neutral-900">Your VisibleShelf address</strong>
              <span className="text-neutral-700"> — yourstore.visibleshelf.com when you choose it. Same storefront, your own label in the address bar.</span>
            </li>
            <li className="border-l-4 border-neutral-900 pl-4">
              <strong className="text-neutral-900">Your own domain</strong>
              <span className="text-neutral-700"> — yourstore.com, verified and secured by VisibleShelf. One active custom domain per store, available as an add-on or included with Get Sales.</span>
            </li>
          </ol>
          <p className="text-neutral-700 mb-4">Your products follow the address — the same catalog serves every level, and links you have already shared keep working when you move up.</p>
          <p className="text-sm text-neutral-600 border-t border-neutral-200 pt-4">Selling through Google Shopping requires a domain you control: a VisibleShelf page alone does not qualify, but your VisibleShelf address or your own domain does.</p>
        </div>
      </section>

      {/* Product page anatomy */}
      <section className="py-16 bg-neutral-50 border-t-2 border-neutral-900">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-6">Every product gets a page built for a nearby shopper.</h2>
          <p className="text-lg text-neutral-700 mb-4">Photo, price, and whether it is in stock — no account needed to look. A shopper can ask the store directly (WhatsApp or phone), get directions, or buy for pickup where checkout is enabled.</p>
          <p className="text-neutral-700">The same product details feed the directory, your storefront, and Google — update once.</p>
        </div>
      </section>
    </>
  );
}
