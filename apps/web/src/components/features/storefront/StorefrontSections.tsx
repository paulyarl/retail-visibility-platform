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
      <section className="py-16 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Storefront */}
            <div className="bg-gradient-to-br from-blue-50 to-blue-100 border-2 border-blue-200 rounded-lg p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Complete Storefront</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Product catalog with search</li>
                <li>• Mobile-responsive design</li>
                <li>• Interactive store maps</li>
                <li>• Automatic SEO optimization</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">No website developer needed!</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-neutral-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Rich Storefront Examples */}
          <div className="mt-12 bg-white rounded-xl p-8 border-2 border-green-200 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              What Your Customers See on Your Storefront
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Without Our Platform */}
              <div>
                <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4 mb-3">
                  <h4 className="font-bold text-red-900 mb-2"> Without Our Platform</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-red-200">
                      <p className="font-semibold">Coca-Cola 12oz</p>
                      <p className="text-xs text-neutral-500">$1.99</p>
                      <p className="text-xs mt-2 text-neutral-600">That's it. Just name and price.</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-neutral-600 italic">
                  A typical online listing: name and price — and not much else to build a shopper's confidence.
                </p>
              </div>

              {/* With Our Platform */}
              <div>
                <div className="bg-green-50 border-2 border-green-400 rounded-lg p-4 mb-3">
                  <h4 className="font-bold text-green-900 mb-2"> With Our Platform</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-green-400 shadow-sm">
                      <p className="font-semibold">Coca-Cola Classic 12oz</p>
                      <p className="text-xs text-neutral-500 mb-2">$1.99 • By Coca-Cola</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Nutrition Facts</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Allergen Info</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Ingredients</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-600" />
                          <span>Eco-Score</span>
                        </div>
                      </div>
                      <p className="text-xs mt-2 text-green-700 font-medium">+ Product images, specs, and more!</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-green-700 font-medium">
                  Professional product pages that build customer trust and drive sales!
                </p>
              </div>
            </div>
          </div>

        </div>
      </section>
    </>
  );
}
