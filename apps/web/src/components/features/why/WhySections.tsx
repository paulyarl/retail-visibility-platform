'use client';

/**
 * WhySections — verbatim extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §11, Slice 1 batch E).
 *
 * Copy is verbatim-locked in this slice: competitive positioning/market
 * moat and the platform North Star moved here unchanged. §11.4 flags this
 * page as high-risk for unsupported claims — fact-checking happens in the
 * Slice 3 copy pass, not here.
 */
import { Button } from '@mantine/core';
import { useUTM } from '@/hooks/useUTM';

export default function WhySections() {
  const { withUTM } = useUTM();
  return (
    <>
      {/* Competitive Positioning & Market Moat Section */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">Why this position is hard to copy — the market analysis<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Why local stores choose VisibleShelf
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              VisibleShelf is built around the realities of independent retail: physical inventory, counter pickup, small teams, and no time for enterprise software projects.
            </p>
          </div>

          {/* Market Problem Analysis */}
          <div className="bg-white border-2 border-red-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The four barriers local stores face
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Complexity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </div>
                <h4 className="font-bold text-red-600 mb-2">COMPLEXITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Real-time inventory systems require sophisticated technical architecture
                </p>
                <div className="text-xs text-red-700 bg-red-50 rounded p-2">
                  Small retailers can't build or maintain this infrastructure
                </div>
              </div>

              {/* Connectivity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-orange-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h4 className="font-bold text-orange-600 mb-2">CONNECTIVITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Linking POS inventory to Google requires deep platform integrations
                </p>
                <div className="text-xs text-orange-700 bg-orange-50 rounded p-2">
                  Multiple platforms, APIs, and technical requirements
                </div>
              </div>

              {/* Availability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h4 className="font-bold text-amber-600 mb-2">AVAILABILITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  No existing solution built specifically for small retailers
                </p>
                <div className="text-xs text-amber-700 bg-amber-50 rounded p-2">
                  Big-box built internally, small retailers have no path
                </div>
              </div>

              {/* Affordability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-yellow-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
                  </svg>
                </div>
                <h4 className="font-bold text-yellow-600 mb-2">AFFORDABILITY</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Small retailers can't sustain enterprise-level technology costs
                </p>
                <div className="text-xs text-yellow-700 bg-yellow-50 rounded p-2">
                  No IT teams, no enterprise budgets, no dedicated resources
                </div>
              </div>
            </div>
          </div>

          {/* Barriers to Entry */}
          <div className="bg-white border-2 border-purple-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Why this is hard to build alone
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Engineering Complexity */}
              <div className="p-6 bg-purple-50 rounded-lg">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                  </svg>
                  Engineering Complexity
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  The technical barrier is substantial - most underestimate the challenge and walk away.
                </p>
                <ul className="space-y-2 text-sm text-purple-700">
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Clover integration + SEO infrastructure + Google SWIS</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Real-time sync across multiple platforms</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Commerce layer with commitment model</span>
                  </li>
                </ul>
              </div>

              {/* Time to Market */}
              <div className="p-6 bg-indigo-50 rounded-lg">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Time to Market Advantage
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  We're years ahead - starting today means beginning months or years behind.
                </p>
                <ul className="space-y-2 text-sm text-indigo-700">
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Head start compounds with every new retailer</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Network effects grow stronger over time</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Customer acquisition costs increase for followers</span>
                  </li>
                </ul>
              </div>

              {/* Google SWIS Access */}
              <div className="p-6 bg-blue-50 rounded-lg">
                <h4 className="font-semibold text-blue-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                  Google SWIS Integration
                </h4>
                <p className="text-sm text-blue-800 mb-4">
                  Google SWIS is underutilized - we've built the bridge others haven't.
                </p>
                <ul className="space-y-2 text-sm text-blue-700">
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>See What's In Store integration is complex</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>Requires deep Google Maps knowledge</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-600 mt-0.5">•</span>
                    <span>Unglamorous work that doesn't attract venture attention</span>
                  </li>
                </ul>
              </div>

              {/* Clover Ecosystem */}
              <div className="p-6 bg-green-50 rounded-lg">
                <h4 className="font-semibold text-green-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  Clover Ecosystem Access
                </h4>
                <p className="text-sm text-green-800 mb-4">
                  Meet retailers where they already work — inside the POS they use every day.
                </p>
                <ul className="space-y-2 text-sm text-green-700">
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>Native integration with your existing Clover setup</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>Your catalog syncs from the system you already run</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-600 mt-0.5">•</span>
                    <span>No new hardware or workflow to learn</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Network Effects */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              How the local network improves
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
              {/* More Retailers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Retailers</h4>
                <p className="text-sm text-neutral-600">
                  Each new retailer expands product variety and geographic coverage
                </p>
              </div>

              {/* More Shoppers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Shoppers</h4>
                <p className="text-sm text-neutral-600">
                  Better selection attracts more shoppers to the platform
                </p>
              </div>

              {/* More Data */}
              <div className="text-center">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Better Data</h4>
                <p className="text-sm text-neutral-600">
                  More activity improves search, recommendations, and insights
                </p>
              </div>
            </div>

            <div className="bg-blue-50 rounded-lg p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>The network effect:</strong> each new retailer adds more choice for shoppers. More shopper activity improves search and insights, which makes the platform more useful for the next retailer.
              </p>
            </div>
          </div>

          {/* Market Positioning */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Built for the gap in local retail
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Middle Market Neglect */}
              <div className="p-6 bg-red-50 rounded-lg">
                <h4 className="font-semibold text-red-900 mb-4">The gap local retailers are left with</h4>
                <p className="text-sm text-red-800 mb-4">
                  Local retail is too small for enterprise vendors, too complex for website builders, too fragmented for large e-commerce platforms.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Enterprise vendors ignore small retailers</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Website builders lack inventory integration</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">E-commerce platforms target online-only businesses</span>
                  </div>
                </div>
              </div>

              {/* Our Solution */}
              <div className="p-6 bg-green-50 rounded-lg">
                <h4 className="font-semibold text-green-900 mb-4">VisibleShelf is built for that gap</h4>
                <p className="text-sm text-green-800 mb-4">
                  VisibleShelf is built specifically for independent retailers with physical stores — with the exact tools to make their shelves visible.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Your store is the fulfillment hub, with no delivery fleet to manage</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Native POS integration with real-time inventory</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">No marketplace commission on in-store sales (protect your margins)</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 p-4 bg-neutral-50 rounded-lg text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>In plain terms:</strong> VisibleShelf connects physical shelves to local online discovery, counter pickup, and deposit-backed visits — without asking a small team to become an IT department.
              </p>
            </div>
          </div>
        </div>
      </section>
      </details>

      {/* Platform North Star Section */}
      <details className="group border-y border-neutral-200 bg-white"><summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex items-center justify-between text-lg font-semibold text-neutral-900 hover:text-blue-700">The platform north star<span className="text-sm font-normal text-blue-600 ml-4">Show detail</span></summary>
      <section className="py-20 bg-gradient-to-br from-neutral-900 to-neutral-800 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-4xl font-bold mb-6">
            What guides the platform
          </h2>
          <div className="text-xl mb-8 space-y-4">
            <p className="text-neutral-700">
              <strong>VisibleShelf meets retailers where they are — and shows them where they could be.</strong>
            </p>
            <p className="text-neutral-600">
              Every tier is powered by the same Clover integration and the same platform infrastructure.
              Retailers move up as their ambition grows — without ever changing systems.
            </p>
          </div>

          <div className="bg-white/10 border border-white/20 rounded-xl p-8 mb-8">
            <h3 className="text-2xl font-bold mb-4">One mission across every tier</h3>
            <p className="text-lg text-neutral-700 mb-6">
              Product visibility that helps neighbors choose your store — without an IT team.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-blue-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">1</span>
                </div>
                <h4 className="font-semibold mb-2">Single Integration</h4>
                <p className="text-neutral-600">
                  One Clover connection powers everything from Google visibility to e-commerce
                </p>
              </div>
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-purple-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">2</span>
                </div>
                <h4 className="font-semibold mb-2">Progressive Growth</h4>
                <p className="text-neutral-600">
                  Start with visibility, grow to full e-commerce at your own pace
                </p>
              </div>
              <div className="bg-white/5 rounded-lg p-4">
                <div className="w-12 h-12 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">3</span>
                </div>
                <h4 className="font-semibold mb-2">Built to Deliver</h4>
                <p className="text-neutral-600">
                  From Google indexing to deposit-backed visits, every tier delivers value
                </p>
              </div>
            </div>
          </div>

          <div className="text-center">
            <p className="text-lg text-neutral-600 mb-6">
              Start with a free listing. Connect your inventory. Turn on commerce when it pays.
            </p>
            <a href={withUTM('/directory/add-business')}>
              <Button size="lg" className="bg-white text-neutral-900 hover:bg-neutral-100">
                Claim your free listing
              </Button>
            </a>
          </div>
        </div>
      </section>
      </details>
    </>
  );
}
