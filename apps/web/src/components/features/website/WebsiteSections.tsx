'use client';

/**
 * WebsiteSections — the /features/website body (Get Established).
 *
 * Copy follows MERCHANT_VOICE_GUIDE.md §4: "website" is the merchant word
 * for the one-time designed site; "your storefront" stays the hosted
 * catalog surface (Get Seen). This page must not blur the two — the
 * website carries no catalog and no monthly bill.
 */
import { CheckMark } from '@/components/features/shared';
import { publicPackage } from '@/lib/tiers/public-pricing';

export default function WebsiteSections() {
  const established = publicPackage('established');
  const seen = publicPackage('seen');
  return (
    <>
      <section className="py-24 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* What it is */}
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Designed, not do-it-yourself</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• Your hours, photos, and story</li>
                <li>• Looks right on phones</li>
                <li>• Map and contact details</li>
                <li>• Set up by us, not a builder</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">No website developer needed</span>
              </div>
            </div>

            {/* How it's billed */}
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Pay once, not monthly</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• {established.priceLabel} — one setup charge</li>
                <li>• No subscription, no monthly bill</li>
                <li>• Optional Site Care keeps it current</li>
                <li>• Yours at your VisibleShelf address</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">One-time package</span>
              </div>
            </div>

            {/* What it isn't */}
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <div className="text-4xl mb-3"></div>
              <h3 className="text-lg font-bold text-neutral-900 mb-2">Know the boundary</h3>
              <ul className="space-y-1 text-sm text-neutral-700">
                <li>• No product catalog — that's a storefront</li>
                <li>• No checkout or online payments</li>
                <li>• No Google Shopping sync</li>
                <li>• Grow into Get Seen when you're ready</li>
              </ul>
              <div className="mt-3 pt-3 border-t border-blue-300">
                <span className="text-xs font-semibold text-blue-800">A website, not a store</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Before / after */}
      <section className="py-24 bg-neutral-50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mt-12 bg-white p-8 border-2 border-green-200 vs-feature-hard-shadow">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              What a shopper sees on your website
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Without */}
              <div>
                <div className="bg-white border-2 border-neutral-900 p-4 mb-3">
                  <h4 className="font-bold text-red-900 mb-2"> Without your own website</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-red-200">
                      <p className="font-semibold">Your Shop</p>
                      <p className="text-xs text-neutral-500">A social page and a map pin.</p>
                      <p className="text-xs mt-2 text-neutral-600">Shoppers piece together your hours and story from wherever they can find them.</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-neutral-600 italic">
                  Scattered details — and no single page that tells your story the way you'd tell it.
                </p>
              </div>

              {/* With */}
              <div>
                <div className="bg-white border-2 border-neutral-900 p-4 mb-3">
                  <h4 className="font-bold text-green-900 mb-2"> With a designed website</h4>
                  <div className="space-y-2 text-sm text-neutral-700">
                    <div className="bg-white p-3 rounded border border-green-400 ">
                      <p className="font-semibold">Your Shop</p>
                      <p className="text-xs text-neutral-500 mb-2">yourshop.visibleshelf.com</p>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Hours & directions</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Photo gallery</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Your story</span>
                        </div>
                        <div className="flex items-center gap-1">
                          <CheckMark className="text-green-700" />
                          <span>Contact & inquiries</span>
                        </div>
                      </div>
                      <p className="text-xs mt-2 text-green-700 font-semibold">Designed once, always yours.</p>
                    </div>
                  </div>
                </div>
                <p className="text-sm text-green-700 font-semibold">
                  One page a shopper can trust — built for you, not by you.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Website vs storefront */}
      <section className="py-16 bg-white border-t-2 border-neutral-900">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl md:text-4xl font-bold text-neutral-900 mb-6">A website or a storefront — pick the one that fits.</h2>
          <p className="text-lg text-neutral-700 mb-6">Get Established is a designed website: your story, hours, and photos, set up once. When you're ready to sell from a real product catalog, Get Seen turns that into a storefront — same address, same details, now with your products.</p>
          <ol className="space-y-4 mb-6">
            <li className="border-l-4 border-neutral-900 pl-4">
              <strong className="text-neutral-900">Get Established</strong>
              <span className="text-neutral-700"> — a designed website, {established.priceLabel}. No catalog, no monthly bill.</span>
            </li>
            <li className="border-l-4 border-neutral-900 pl-4">
              <strong className="text-neutral-900">Get Seen</strong>
              <span className="text-neutral-700"> — a hosted storefront with your live catalog, {seen.priceLabel}.</span>
            </li>
          </ol>
          <p className="text-sm text-neutral-600 border-t border-neutral-200 pt-4">Site Care ($99/yr) keeps your website current — seasonal hours, new photos, small changes handled for you.</p>
        </div>
      </section>
    </>
  );
}
