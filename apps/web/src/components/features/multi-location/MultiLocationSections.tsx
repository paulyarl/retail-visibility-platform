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
      <section className="py-20 bg-blue-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="text-4xl font-bold text-neutral-900 mb-4">
              Built for Multi-Location Success
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our organization model scales from single locations to enterprise chains. Set your baseline tier and let individual locations upgrade as they grow.
            </p>
          </div>

          {/* Organization vs Individual Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-16">
            {/* Individual Location */}
            <div className="bg-white border-2 border-blue-200 rounded-xl p-6 shadow-lg">
              <div className="text-center mb-4">
                <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-blue-600">Individual Location</h3>
                <p className="text-sm text-neutral-600 mt-1">Perfect for independent retailers</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Direct tier selection (Discovery Enterprise)</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Full control over features and capabilities</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Independent billing and management</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Simple setup and administration</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-blue-600" />
                  <span>Standalone analytics and reporting</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-blue-50 rounded-lg text-center">
                <p className="text-xs text-blue-700 font-semibold">Start here, scale later</p>
              </div>
            </div>

            {/* Organization Account */}
            <div className="bg-white border-2 border-purple-500 rounded-xl p-6 shadow-lg relative">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="border-2 border-neutral-900 bg-white text-neutral-900 px-4 py-1 rounded-full text-sm font-bold tracking-wide">
                  ENTERPRISE
                </span>
              </div>
              <div className="text-center mb-4 mt-2">
                <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg aria-hidden="true" className="w-6 h-6 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
                <h3 className="text-lg font-bold text-purple-600">Organization Account</h3>
                <p className="text-sm text-neutral-600 mt-1">Designed for chains and franchises</p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Set baseline tier for all locations</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Individual locations can upgrade above baseline</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Unified billing and management</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Consolidated analytics across all locations</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckMark className="text-purple-600" />
                  <span>Centralized brand control with local flexibility</span>
                </div>
              </div>

              <div className="mt-4 p-3 bg-purple-50 rounded-lg text-center">
                <p className="text-xs text-purple-700 font-semibold">Scale with confidence</p>
              </div>
            </div>
          </div>

          {/* Inheritance & Upgrade Model */}
          <div className="bg-white border-2 border-purple-200 rounded-xl p-8 shadow-lg mb-12">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              The Inheritance & Upgrade Model
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
              {/* Downward Inheritance */}
              <div className="p-6 bg-purple-50 rounded-lg">
                <h4 className="font-semibold text-purple-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                  </svg>
                  Downward Inheritance
                </h4>
                <p className="text-sm text-purple-800 mb-4">
                  All locations automatically receive the organization's baseline tier features.
                </p>
                <div className="bg-white rounded-lg p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Org sets baseline:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                    <div className="flex justify-between">
                      <span>All locations get:</span>
                      <span className="font-semibold text-green-600">Storefront features</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Individual upgrades:</span>
                      <span className="font-semibold">Allowed above baseline</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Upward Flexibility */}
              <div className="p-6 bg-indigo-50 rounded-lg">
                <h4 className="font-semibold text-indigo-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                  </svg>
                  Upward Flexibility
                </h4>
                <p className="text-sm text-indigo-800 mb-4">
                  Individual locations can upgrade above the organizational baseline.
                </p>
                <div className="bg-white rounded-lg p-4">
                  <div className="text-sm space-y-2">
                    <div className="flex justify-between">
                      <span>Org baseline:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Flagship upgrades to:</span>
                      <span className="font-semibold text-amber-600">Professional</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Other locations stay at:</span>
                      <span className="font-semibold">Storefront</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Visual Flow */}
            <div className="bg-blue-50 rounded-lg p-6">
              <div className="text-center mb-4">
                <h4 className="font-semibold text-purple-900">Organizational Structure Example</h4>
              </div>
              <div className="flex flex-col lg:flex-row items-center justify-center gap-4">
                <div className="text-center">
                  <div className="w-20 h-20 bg-neutral-100 border border-neutral-200 rounded-lg flex items-center justify-center text-neutral-700 font-bold mb-2">
                    ORG
                  </div>
                  <p className="text-xs font-semibold">Storefront Tier</p>
                  <p className="text-xs text-neutral-600">Baseline</p>
                </div>
                <div className="hidden lg:block text-2xl text-purple-600">↓</div>
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      A
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      B
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-amber-500 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      C
                    </div>
                    <p className="text-xs font-semibold">Professional</p>
                    <p className="text-xs text-amber-600">Upgraded</p>
                  </div>
                  <div className="text-center">
                    <div className="w-16 h-16 bg-purple-300 rounded-lg flex items-center justify-center text-white font-bold mb-2">
                      D
                    </div>
                    <p className="text-xs font-semibold">Storefront</p>
                    <p className="text-xs text-neutral-600">Baseline</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Multi-Location Shopper Experience */}
          <div className="bg-white border-2 border-neutral-200 rounded-xl p-8 shadow-lg">
            <h3 className="text-2xl font-bold text-neutral-900 mb-6 text-center">
              Seamless Multi-Location Shopping Experience
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
              {/* Discovery */}
              <div className="text-center">
                <div className="w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
                <div className="w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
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
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg aria-hidden="true" className="w-8 h-8 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <h4 className="font-semibold text-neutral-900 mb-2">Complete Purchase</h4>
                <p className="text-sm text-neutral-600">
                  Checkout at chosen location with preferred payment method
                </p>
              </div>
            </div>

            <div className="bg-blue-50 rounded-lg p-6 text-center">
              <p className="text-sm text-neutral-800 font-semibold mb-2">
                  <strong>Platform Advantage:</strong> Even large retailers struggle with multi-location inventory visibility.
                VisibleShelf delivers it natively through a single Clover integration.
              </p>
              <p className="text-xs text-neutral-600">
                Shoppers see availability across all your locations and choose their preferred store - driving traffic to your entire network.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
