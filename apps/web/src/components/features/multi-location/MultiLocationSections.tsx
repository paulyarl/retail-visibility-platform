'use client';

/**
 * MultiLocationSections — extraction from the /features monolith
 * (HALLMARK_FEATURES_NARRATIVE_RESTRUCTURE_SPEC §10.5, Slice 1 batch E).
 *
 * Copy is verbatim except one spec-mandated exclusion: the legacy
 * chain-pricing cards (chain_starter/chain_professional/chain_enterprise)
 * are inactive_legacy in shared/tier-contract.json and were NOT carried
 * over as live pricing, per the §10.5 pricing-truth rule. Multi-location
 * pricing must be verified against organization/enterprise packaging
 * before it is published here.
 */
import ChainPropagationCallout from '@/components/ChainPropagationCallout';
import { CheckMark } from '@/components/features/shared';

export default function MultiLocationSections() {
  return (
    <>
      {/* Chain Management - 8 Propagation Types */}
      <ChainPropagationCallout />


      {/* Multi-Location & Organization Model Section */}
      <section className="py-20 bg-neutral-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-5xl font-bold text-neutral-900 mb-4">
              Built for Multiple Locations
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Run one store or fifty. Pick a package for your organization, and any location can move up on its own as it grows.
            </p>
          </div>

          {/* Organization vs Individual Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-16">
            {/* Individual Location */}
            <div className="bg-white border-2 border-neutral-900 p-6 vs-feature-hard-shadow">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-blue-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-blue-700">Individual Location</h3>
                <p className="text-sm text-neutral-600 mt-1">Perfect for independent retailers</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-700" />
                  <span>Direct package selection — Get Nearby through Get Scale</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-700" />
                  <span>Full control over features and capabilities</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-700" />
                  <span>Independent billing and management</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-700" />
                  <span>Simple setup and administration</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-700" />
                  <span>Standalone analytics and reporting</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-neutral-50 text-center">
                <p className="text-xs text-blue-700 font-semibold">Start here, scale later</p>
              </div>
            </div>

            {/* Organization Account */}
            <div className="bg-white border-2 border-purple-500 p-6 vs-feature-hard-shadow relative">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="border-2 border-neutral-900 bg-white text-neutral-900 px-4 py-1 rounded-full text-sm font-bold tracking-wide">
                  ORGANIZATION ACCOUNT
                </span>
              </div>
              <div className="text-center mb-4 mt-2">
                <div className="w-12 h-12 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-purple-600">Organization Account</h3>
                <p className="text-sm text-neutral-600 mt-1">Designed for chains & multi-location businesses</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Set one package for all locations</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Any location can move up to a higher package</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Per-location billing — each store pays its own package rate</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Cross-location product search for shoppers</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Centralized brand control with local flexibility</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-purple-50 text-center">
                <p className="text-xs text-purple-700 font-semibold">Scale with confidence</p>
              </div>
            </div>
          </div>

          {/* Inheritance & Upgrade Model */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              One package for every store — any store can move up
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Every location starts on the chain package */}
              <div className="p-6 bg-purple-50 ">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                  Every store starts on the chain package
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  All locations automatically get the package your organization picks.
                </p>
                <div className="bg-white p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Your organization picks:</span>
                      <span className="font-semibold">Get Seen</span>
                    </div>
                    <div className="flex justify-between">
                      <span>All locations get:</span>
                      <span className="font-semibold text-green-700">Get Seen</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Moving a store up:</span>
                      <span className="font-semibold">Allowed any time</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Any location can move up */}
              <div className="p-6 bg-indigo-50 ">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                  Any store can move up
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  Any location can move up to a higher package than the rest of the chain.
                </p>
                <div className="bg-white p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Chain package:</span>
                      <span className="font-semibold">Get Seen</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Flagship moves up to:</span>
                      <span className="font-semibold text-amber-800">Get Sales</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Other locations stay at:</span>
                      <span className="font-semibold">Get Seen</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Visual Flow */}
            <div className="bg-neutral-50 p-6">
              <div className="text-center mb-4">
                <h4 className="font-semibold text-purple-900">Example chain</h4>
              </div>
              <div className="flex flex-col lg:flex-row items-center justify-center gap-4">
                <div className="text-center">
                  <div className="w-20 h-20 bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-700 font-bold mb-2">
                    Chain
                  </div>
                  <p className="text-xs font-semibold">Get Seen</p>
                  <p className="text-xs text-neutral-600">Chain package</p>
                </div>
                <div className="hidden lg:block text-2xl text-purple-600">↓</div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 flex items-center justify-center text-white font-bold mb-2">
                      A
                    </div>
                    <p className="text-xs font-semibold">Get Seen</p>
                    <p className="text-xs text-neutral-600">Chain package</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 flex items-center justify-center text-white font-bold mb-2">
                      B
                    </div>
                    <p className="text-xs font-semibold">Get Seen</p>
                    <p className="text-xs text-neutral-600">Chain package</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-amber-500 flex items-center justify-center text-white font-bold mb-2">
                      C
                    </div>
                    <p className="text-xs font-semibold">Get Sales</p>
                    <p className="text-xs text-amber-800">Moved up</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 flex items-center justify-center text-white font-bold mb-2">
                      D
                    </div>
                    <p className="text-xs font-semibold">Get Seen</p>
                    <p className="text-xs text-neutral-600">Chain package</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Location Shopper Experience */}
          <div className="bg-white border-2 border-neutral-900 p-8 vs-feature-hard-shadow">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              One Search, Every Location
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              {/* Discovery */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Product Discovery</h4>
                <p className="text-sm text-neutral-600">
                  Shopper searches for products across all nearby locations
                </p>
              </div>

              {/* Location Selection */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Choose Location</h4>
                <p className="text-sm text-neutral-600">
                  View availability across multiple nearby stores
                </p>
              </div>

              {/* Purchase */}
              <div className="text-center">
                <div className="w-16 h-16 bg-neutral-50 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Complete Purchase</h4>
                <p className="text-sm text-neutral-600">
                  Checkout at chosen location with preferred payment method
                </p>
              </div>
            </div>

            <div className="bg-neutral-50 p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold mb-2">
                  <strong>How checkout works:</strong> checkout finds the nearest stocked location across your stores — one register or spreadsheet connection per store.
              </p>
              <p className="text-xs text-neutral-600">
                Shoppers see availability across all your locations and choose their preferred store — bringing traffic to your whole chain.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
