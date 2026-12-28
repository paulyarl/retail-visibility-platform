'use client';

/**
 * WhySections — verbatim extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §11, Slice 1 batch E).
 *
 * Copy was verbatim-locked through Slice 1; the Slice 3/4 copy pass and the
 * 2026-12-16 verify-first audit have since corrected unsupported claims
 * (real-time → automated sync; Clover-only → POS-neutral where the claim
 * was universal).
 */
import { Button } from '@mantine/core';
import { useUTM } from '@/hooks/useUTM';

export default function WhySections() {
  const { withUTM } = useUTM();
  return (
    <>
      {/* Competitive Positioning & Market Moat Section */}
            <section className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-5xl font-bold text-neutral-900 mb-4">
              Why local stores choose VisibleShelf
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              VisibleShelf is built around the realities of independent retail: physical inventory, counter pickup, small teams, and no time for enterprise software projects.
            </p>
          </div>

          {/* Market Problem Analysis */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The four barriers local stores face
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Complexity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-red-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                </div>
                <h4 className="font-bold text-red-700 mb-2">Building it yourself</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Showing your inventory online takes real engineering
                </p>
                <div className="text-xs text-red-700 bg-red-50 rounded p-2">
                  Small shops can't build or maintain that on their own
                </div>
              </div>

              {/* Connectivity */}
              <div className="text-center">
                <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-orange-800" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                </div>
                <h4 className="font-bold text-orange-800 mb-2">Linking your register to Google</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Your register and Google don't talk to each other on their own
                </p>
                <div className="text-xs text-orange-700 bg-orange-50 rounded p-2">
                  It takes deep integration work most shops can't take on
                </div>
              </div>

              {/* Availability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-amber-800" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <h4 className="font-bold text-amber-800 mb-2">Nobody built it for small shops</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  The tools that do this are made for big chains and online-only stores
                </p>
                <div className="text-xs text-amber-800 bg-amber-50 rounded p-2">
                  Big-box chains built theirs in-house; independent stores had no path
                </div>
              </div>

              {/* Affordability */}
              <div className="text-center">
                <div className="w-16 h-16 bg-yellow-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-yellow-800" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
                  </svg>
                </div>
                <h4 className="font-bold text-yellow-800 mb-2">Enterprise price tags</h4>
                <p className="text-sm text-neutral-600 mb-3">
                  Small shops can't carry enterprise software costs
                </p>
                <div className="text-xs text-yellow-900 bg-yellow-50 rounded p-2">
                  No IT team, no enterprise budget, no spare hours
                </div>
              </div>
            </div>
          </div>

          {/* Barriers to Entry */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Why this takes more than a website builder
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* What it takes to build */}
              <div className="p-6 bg-purple-50 ">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                  </svg>
                  What it takes to build
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  Most people underestimate the work — and stop here.
                </p>
                <ul className="space-y-2 text-sm text-purple-700">
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Register sync, Google Search, Shopping, and Maps — working together</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Your products stay in sync everywhere they appear</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Your hours, holiday dates, and closures stay right on supported cards and storefronts</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-purple-600 mt-0.5">•</span>
                    <span>Checkout that takes deposits and settles the balance at pickup</span>
                  </li>
                </ul>
                <p className="text-xs text-purple-800 mt-4 italic">
                  A status chip looks small — but keeping your open-or-closed answer honest on every card, storefront, and page, for every store on the platform, is a level of visibility awareness most storefront software doesn&apos;t offer.
                </p>
              </div>

              {/* Already built */}
              <div className="p-6 bg-indigo-50 ">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  We've already done it
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  Building this yourself takes months or years. On VisibleShelf it's already working.
                </p>
                <ul className="space-y-2 text-sm text-indigo-700">
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>Each new store adds more choice for nearby shoppers</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>More shopper activity improves search and recommendations</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-indigo-600 mt-0.5">•</span>
                    <span>You start from what's already live, not from zero</span>
                  </li>
                </ul>
              </div>

              {/* Google Search, Shopping, and Maps Access */}
              <div className="p-6 bg-neutral-50 ">
                <h4 className="font-semibold text-blue-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                  </svg>
                  Getting on Google Search, Shopping, and Maps
                </h4>
                <p className="text-sm text-blue-800 mb-4">
                  Most website tools leave Google out. We built the connection.
                </p>
                <ul className="space-y-2 text-sm text-blue-700">
                  <li className="flex items-start gap-2">
                    <span className="text-blue-700 mt-0.5">•</span>
                    <span>Google's local product listings are hard to set up</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-700 mt-0.5">•</span>
                    <span>It takes real Google Maps and Shopping know-how</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-700 mt-0.5">•</span>
                    <span>When your Google listing is linked and eligible, saving your hours can update it too</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-blue-700 mt-0.5">•</span>
                    <span>Unglamorous work most software companies skip</span>
                  </li>
                </ul>
              </div>

              {/* Works with your register */}
              <div className="p-6 bg-green-50 ">
                <h4 className="font-semibold text-green-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                  Works with Your Register
                </h4>
                <p className="text-sm text-green-800 mb-4">
                  Meets you where you already work — at the register you use every day.
                </p>
                <ul className="space-y-2 text-sm text-green-700">
                  <li className="flex items-start gap-2">
                    <span className="text-green-700 mt-0.5">•</span>
                    <span>Works with the register you already use — Clover, Square, NRS</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-700 mt-0.5">•</span>
                    <span>Your products sync from the system you already run</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="text-green-700 mt-0.5">•</span>
                    <span>No new hardware or workflow to learn</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Network Effects */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Why every new store helps yours
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-8">
              {/* More Retailers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Stores</h4>
                <p className="text-sm text-neutral-600">
                  Each new store adds more products and more neighborhoods
                </p>
              </div>

              {/* More Shoppers */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">More Shoppers</h4>
                <p className="text-sm text-neutral-600">
                  Better selection brings more shoppers to VisibleShelf
                </p>
              </div>

              {/* More Data */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Better Search</h4>
                <p className="text-sm text-neutral-600">
                  More shopper activity improves search and recommendations
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>Why it adds up:</strong> every new store gives shoppers more to find. More shoppers make search and recommendations better, which makes the directory more useful for the next store — including yours.
              </p>
            </div>
          </div>

          {/* Market Positioning */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Built for the stores that fall in between
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Middle Market Neglect */}
              <div className="p-6 bg-red-50 ">
                <h4 className="font-semibold text-red-900 mb-4">What's left for local retailers</h4>
                <p className="text-sm text-red-800 mb-4">
                  Local retail is too small for enterprise vendors, too complex for website builders, and too spread out for the big online marketplaces.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Enterprise vendors overlook small shops</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Website builders don't connect to your register</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-red-500 rounded-full"></div>
                    <span className="text-sm text-red-700">Big online marketplaces are built for online-only sellers</span>
                  </div>
                </div>
              </div>

              {/* Our Solution */}
              <div className="p-6 bg-green-50 ">
                <h4 className="font-semibold text-green-900 mb-4">VisibleShelf is built for that gap</h4>
                <p className="text-sm text-green-800 mb-4">
                  Built for independent stores with a physical location — with the exact tools to make your shelves visible.
                </p>
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Your store is where shoppers pick up — no delivery fleet to manage</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">Works with your register — your products stay in sync automatically</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                    <span className="text-sm text-green-700">No commission on your in-store sales — you keep your margins</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 p-4 bg-neutral-50 text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>In plain terms:</strong> VisibleShelf puts your shelves online so nearby shoppers can find you, know you're open, reserve with a deposit, and pick up at your counter — without asking a small team to become an IT department.
              </p>
            </div>
          </div>
        </div>
      </section>
      
      {/* Platform North Star Section */}
            <section className="py-20 bg-neutral-900 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-5xl font-bold mb-6">
            What guides VisibleShelf
          </h2>
          <div className="text-xl mb-8 space-y-4">
            <p className="text-neutral-200">
              <strong>We meet you where you are — and show you where you could be.</strong>
            </p>
            <p className="text-neutral-300">
              Every package runs on the same setup and register connection.
              You move up as you grow — without ever changing systems.
            </p>
          </div>

          <div className="bg-white/10 border border-white/20 p-8 mb-8">
            <h3 className="text-2xl font-bold mb-4">One mission across every package</h3>
            <p className="text-lg text-neutral-200 mb-6">
              Product visibility that helps neighbors choose your store — without an IT team.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="bg-white/5 p-4">
                <div className="w-12 h-12 bg-neutral-700 flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">1</span>
                </div>
                <h4 className="font-semibold mb-2">One Connection</h4>
                <p className="text-neutral-300">
                  One register connection powers everything from Google Search to taking orders online — and one schedule sets your open or closed answer on supported cards and storefronts
                </p>
              </div>
              <div className="bg-white/5 p-4">
                <div className="w-12 h-12 bg-neutral-700 flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">2</span>
                </div>
                <h4 className="font-semibold mb-2">Grow at Your Pace</h4>
                <p className="text-neutral-300">
                  Start with a free listing, grow to full checkout when you're ready
                </p>
              </div>
              <div className="bg-white/5 p-4">
                <div className="w-12 h-12 bg-neutral-700 flex items-center justify-center mx-auto mb-3">
                  <span className="text-white font-bold">3</span>
                </div>
                <h4 className="font-semibold mb-2">Built to Deliver</h4>
                <p className="text-neutral-300">
                  From Google Search to deposit-backed visits, every package adds something you use
                </p>
              </div>
            </div>
          </div>

          <div className="text-center">
            <p className="text-lg text-neutral-300 mb-6">
              Start with a free listing. Connect your inventory. Turn on checkout when it pays.
            </p>
            <a href={withUTM('/directory')}>
              <Button size="lg" className="bg-white text-neutral-900 hover:bg-neutral-100">
                Claim your free listing
              </Button>
            </a>
          </div>
        </div>
      </section>
          </>
  );
}
