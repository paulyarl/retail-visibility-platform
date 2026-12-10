function CheckMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-shrink-0 ${className}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

export default function CommerceModelSections() {
  return (
    <>
      <section className="border-t-2 border-neutral-900 bg-neutral-50 py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="mb-4 text-balance text-4xl font-bold text-neutral-900 sm:text-5xl">
              Commitment Commerce: a fairer way to sell
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our Commitment Commerce model protects retailers while giving shoppers the flexibility they want. A small deposit turns a maybe into a committed visit.
            </p>
          </div>

          {/* Commerce Model Comparison */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-16">
            {/* Traditional E-commerce */}
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <div className="text-center mb-4">
                <h3 className="text-lg font-bold text-red-600">Traditional E-commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">High Risk, High Abandonment</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>About 70% of online carts are abandoned (Baymard Institute, average across 50 studies)</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>No upfront commitment from shoppers</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>Inventory held without guarantee</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>Full payment required upfront</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-red-400 mt-0.5">•</span>
                  <span>High customer acquisition cost</span>
                </li>
              </ul>
              <div className="mt-4 border border-red-200 bg-red-50 p-3 text-center">
                <p className="text-xs text-red-700 font-semibold">Retailer bears all the risk</p>
              </div>
            </div>

            {/* Commitment Commerce */}
            <div className="relative border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                <span className="border border-green-950 bg-green-800 px-3 py-1 text-sm font-bold text-white">
                  VISIBLESHELF
                </span>
              </div>
              <div className="text-center mb-4 mt-2">
                <h3 className="text-lg font-bold text-green-800">Commitment Commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">Smart Risk Management</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-800" />
                  <span>Holding deposit secures commitment: 15% by default, configurable from 5% to 50%</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-800" />
                  <span>Shopper financial stake in transaction</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-800" />
                  <span>Inventory never held without protection</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-800" />
                  <span>Remaining balance paid in store</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-800" />
                  <span>Deposit-backed commitment & pickup</span>
                </li>
              </ul>
              <div className="mt-4 border border-green-200 bg-green-50 p-3 text-center">
                <p className="text-xs text-green-700 font-semibold">Shared risk, shared success</p>
              </div>
            </div>

            {/* Professional E-commerce */}
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <div className="text-center mb-4">
                <h3 className="text-lg font-bold text-amber-800">Professional E-commerce</h3>
                <p className="text-sm text-neutral-600 mt-1">Maximum Flexibility</p>
              </div>
              <ul className="space-y-3 text-sm">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-800" />
                  <span>Shopper chooses payment path</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-800" />
                  <span>Deposit OR full payment option</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-800" />
                  <span>Delivery and fulfillment services</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-800" />
                  <span>Complete online transactions</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-amber-800" />
                  <span>Advanced analytics & insights</span>
                </li>
              </ul>
              <div className="mt-4 border border-amber-200 bg-amber-50 p-3 text-center">
                <p className="text-xs text-amber-700 font-semibold">Customer choice, retailer control</p>
              </div>
            </div>
          </div>

          {/* Holding Fee Breakdown */}
          <div className="mb-12 border-2 border-neutral-900 bg-white p-8 vs-feature-hard-shadow">
            <h3 className="mb-6 text-balance text-center text-2xl font-bold text-neutral-900">
              How the Holding Fee Model Works
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              {/* Step 1 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2"><span className="mr-2 font-bold text-green-800">1</span>Shopper Commits</h4>
                <p className="text-sm text-neutral-600">
                  Shopper pays a holding deposit at checkout: 15% by default, configurable by the store. This secures their commitment and reserves the inventory.
                </p>
                <div className="mt-3 border border-green-200 bg-green-50 p-2 text-xs text-green-700">
                  Example: $100 item, $15 deposit
                </div>
              </div>

              {/* Step 2 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2"><span className="mr-2 font-bold text-blue-700">2</span>Retailer Protected</h4>
                <p className="text-sm text-neutral-600">
                  Inventory is reserved with financial commitment. No more holding products for shoppers who never show up.
                </p>
                <div className="mt-3 border border-blue-200 bg-blue-50 p-2 text-xs text-blue-700">
                  Deposit-backed visits
                </div>
              </div>

              {/* Step 3 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2"><span className="mr-2 font-bold text-purple-700">3</span>Transaction Completes</h4>
                <p className="text-sm text-neutral-600">
                  Shopper picks up and pays remaining balance in store, or forfeits deposit if they don't show up.
                </p>
                <div className="mt-3 border border-purple-200 bg-purple-50 p-2 text-xs text-purple-700">
                  Win-win outcome
                </div>
              </div>
            </div>
          </div>

          {/* Abandoned Fee Distribution */}
          <div className="border-2 border-neutral-900 bg-white p-8 vs-feature-hard-shadow">
            <h3 className="mb-6 text-balance text-center text-2xl font-bold text-neutral-900">
              Fair & Transparent Fee Distribution
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Successful Transaction */}
              <div className="border border-green-200 bg-green-50 p-6">
                <h4 className="font-semibold text-green-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Order Fulfilled
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Holding deposit:</span>
                    <span className="font-semibold">Credited to purchase</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform fee:</span>
                    <span className="font-semibold">Small processing fee</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Retailer gets:</span>
                    <span className="font-semibold text-green-800">Full sale revenue</span>
                  </div>
                </div>
              </div>

              {/* Abandoned Transaction */}
              <div className="border border-amber-200 bg-amber-50 p-6">
                <h4 className="font-semibold text-amber-900 mb-4 flex items-center gap-2">
                  <svg aria-hidden="true" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  Order Abandoned
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span>Holding deposit:</span>
                    <span className="font-semibold">Forfeited by shopper</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Platform fee:</span>
                    <span className="font-semibold">20% of deposit (default)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Retailer gets:</span>
                    <span className="font-semibold text-amber-800">remaining balance</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 border border-blue-200 bg-blue-50 p-4 text-center">
              <p className="text-sm text-blue-900 font-semibold">
                  The retailer is never the loser. The platform never takes more than it earns.
                The shopper bears the consequence of their own behavior.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-t-2 border-neutral-900 bg-white py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <h2 className="mb-4 text-balance text-4xl font-bold text-neutral-900 sm:text-5xl">
              Shopper Choice, Retailer Control
            </h2>
            <p className="text-xl text-neutral-600 max-w-3xl mx-auto">
              Our commerce plans give shoppers the freedom to choose their payment path while retailers maintain complete control over their business.
            </p>
          </div>

          {/* Payment Path Options */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-12">
            {/* Commitment Path */}
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <div className="flex items-center gap-4 mb-4">
                <div>
                  <h3 className="text-lg font-bold text-green-800">Commitment Path</h3>
                  <p className="text-sm text-neutral-600">Commitment tier &amp; above</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="border border-green-200 bg-green-50 p-4">
                  <h4 className="font-semibold text-green-900 mb-2">How it Works</h4>
                  <ul className="space-y-2 text-sm text-green-800">
                    <li className="flex items-start gap-2">
                      <span className="text-green-800 mt-0.5">•</span>
                      <span>Shopper pays the holding deposit</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-800 mt-0.5">•</span>
                      <span>Inventory reserved immediately</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-800 mt-0.5">•</span>
                      <span>Remaining balance paid at pickup</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-green-800 mt-0.5">•</span>
                      <span>Deposit-backed store visits</span>
                    </li>
                  </ul>
                </div>

                <div className="border border-blue-200 bg-blue-50 p-4">
                  <h4 className="font-semibold text-blue-900 mb-2">Best For</h4>
                  <ul className="space-y-1 text-sm text-blue-800">
                    <li>• Shoppers who want to see/try products</li>
                    <li>• High-value items requiring inspection</li>
                    <li>• Building customer relationships</li>
                    <li>• Driving additional in-store purchases</li>
                  </ul>
                </div>
              </div>
            </div>

            {/* Full Payment Path */}
            <div className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow">
              <div className="flex items-center gap-4 mb-4">
                <div>
                  <h3 className="text-lg font-bold text-amber-800">Full Payment Path</h3>
                  <p className="text-sm text-neutral-600">E-commerce & Omnichannel tiers</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="border border-amber-200 bg-amber-50 p-4">
                  <h4 className="font-semibold text-amber-900 mb-2">How it Works</h4>
                  <ul className="space-y-2 text-sm text-amber-800">
                    <li className="flex items-start gap-2">
                      <span className="text-amber-800 mt-0.5">•</span>
                      <span>Shopper pays full amount online</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-800 mt-0.5">•</span>
                      <span>Transaction completed immediately</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-800 mt-0.5">•</span>
                      <span>Choose pickup or delivery</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="text-amber-800 mt-0.5">•</span>
                      <span>Convenience-focused experience</span>
                    </li>
                  </ul>
                </div>

                <div className="border border-purple-200 bg-purple-50 p-4">
                  <h4 className="font-semibold text-purple-900 mb-2">Best For</h4>
                  <ul className="space-y-1 text-sm text-purple-800">
                    <li>• Repeat customers who know products</li>
                    <li>• Time-sensitive purchases</li>
                    <li>• Delivery and fulfillment services</li>
                    <li>• Maximum convenience shoppers</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Shopper Experience Flow */}
          <div className="border-2 border-neutral-900 bg-white p-8 vs-feature-hard-shadow">
            <h3 className="mb-6 text-balance text-center text-2xl font-bold text-neutral-900">
              The Shopper's Decision Journey
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              {/* Step 1 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2">Discover Product</h4>
                <p className="text-sm text-neutral-600">
                  Found on Google, platform, or directory
                </p>
              </div>

              {/* Step 2 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2">View Details</h4>
                <p className="text-sm text-neutral-600">
                  Check availability, specs, pricing
                </p>
              </div>

              {/* Step 3 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2">Choose Path</h4>
                <p className="text-sm text-neutral-600">
                  Select deposit or full payment
                </p>
              </div>

              {/* Step 4 */}
              <div className="text-center">
                <h4 className="font-semibold text-neutral-900 mb-2">Complete Purchase</h4>
                <p className="text-sm text-neutral-600">
                  Pay deposit/full amount & checkout
                </p>
              </div>
            </div>

            <div className="mt-8 border border-neutral-300 bg-neutral-50 p-4 text-center">
              <p className="text-sm text-neutral-800 font-semibold">
                  <strong>Result:</strong> Retailer gets a deposit-backed commitment or full payment.
                Shopper gets the flexibility they want. Everyone wins.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
