'use client';

/**
 * VisibilitySections — verbatim extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §10.2, Slice 1 batch C).
 *
 * Copy is verbatim-locked in this slice: the Google Integration Suite,
 * QR Code Marketing, and Performance Analytics cards moved here unchanged
 * from features/page.tsx. Narrative rewriting happens only after copy
 * approval in Slice 3.
 */
export default function VisibilitySections() {
  return (
    <section className="py-24 bg-white border-b border-neutral-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="text-5xl font-bold text-neutral-900 mb-4 text-center">Where your products can appear</h2>
        <p className="text-lg text-neutral-600 mb-8 text-center max-w-3xl mx-auto">
          Your business details, correct everywhere shoppers look, and discovery that turns into visits and sales
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Google Integration */}
          <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
            <div className="text-4xl mb-3"></div>
            <h3 className="text-lg font-bold text-neutral-900 mb-2">Google Search, Shopping &amp; Maps</h3>
            <ul className="space-y-1 text-sm text-neutral-700">
              <li>• Products on Google Search and Shopping</li>
              <li>• Your Google listing stays current</li>
              <li>• Directions and map pin</li>
              <li>• Found when nearby shoppers search</li>
            </ul>
              <p className="text-xs text-neutral-600 mt-4 border-t border-neutral-200 pt-3">
                What shows on Google is controlled by Google, your settings, and whether your product category is eligible under Google's listing policies — age-restricted and regulated categories are not eligible for Google product listings. Reviews, posts, and photos follow your Google listing; your VisibleShelf pages are separate from it.
              </p>
            <div className="mt-3 pt-3 border-t border-green-300">
              <span className="text-xs font-semibold text-green-800">Show up where shoppers search</span>
            </div>
          </div>

          {/* QR Marketing */}
          <div id="qr" className="bg-neutral-50 border-2 border-neutral-900 p-6">
            <div className="text-4xl mb-3"></div>
            <h3 className="text-lg font-bold text-neutral-900 mb-2">QR Codes</h3>
            <ul className="space-y-1 text-sm text-neutral-700">
              <li>• High-res QR codes</li>
              <li>• Print-ready formats</li>
              <li>• Product-specific codes</li>
              <li>• See how many people scan</li>
            </ul>
            <div className="mt-3 pt-3 border-t border-purple-300">
              <span className="text-xs font-semibold text-purple-800">Turn a printed QR code into a product page</span>
            </div>
          </div>

          {/* Analytics */}
          <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
            <div className="text-4xl mb-3"></div>
            <h3 className="text-lg font-bold text-neutral-900 mb-2">Performance</h3>
            <ul className="space-y-1 text-sm text-neutral-700">
              <li>• See how many people see your products</li>
              <li>• See which products get clicked</li>
              <li>• Product performance</li>
              <li>• Order activity</li>
            </ul>
            <div className="mt-3 pt-3 border-t border-amber-300">
              <span className="text-xs font-semibold text-amber-800">See which products shoppers look at</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
