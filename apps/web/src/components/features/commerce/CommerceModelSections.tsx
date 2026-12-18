import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';

function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 flex-none text-green-700" fill="none" aria-hidden="true">
      <path d="M3 8.5 6.2 12 13 4" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

export default function CommerceModelSections() {
  const tierName = TIER_DISPLAY_NAMES.omnichannel;
  const tierPrice = TIER_PRICING.omnichannel;

  const shopperSteps = [
    ['Find', 'A nearby shopper finds your product through search, the directory, or your storefront.'],
    ['Choose', 'They select the payment path you allow: deposit, full payment, or either option.'],
    ['Order', 'The order lands in your dashboard as a pick ticket — items, customer details, payment state, and fulfillment method together.'],
    ['Fulfill', 'You pick the order while they’re en route for counter pickup — or prepare it for delivery or shipping when you offer those options.'],
  ];

  const setupCards = [
    {
      title: 'Payment processing',
      body: 'Connect Stripe, Square, or PayPal so online payments settle through your payment account.',
    },
    {
      title: 'Checkout rules',
      body: 'Enable deposit checkout, full payment, or both. Set the deposit percentage and the minimum and maximum amounts.',
    },
    {
      title: 'Fulfillment',
      body: 'Configure pickup instructions and ready times; add delivery or shipping only if your store supports them.',
    },
    {
      title: 'Order handling',
      body: 'Your store is the fulfillment center — each order is a pick ticket staff fill before pickup, or route to delivery or shipping.',
    },
  ];

  return (
    <>
      <section aria-labelledby="commerce-flow-title" className="border-t-2 border-neutral-900 bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="commerce-flow-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              What happens when a shopper is ready to buy
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              Commerce starts after your products are visible. {tierName} adds checkout to that visibility layer, so a shopper can act while the product is still in front of them.
            </p>
          </div>
          <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_380px]">
            <ol className="divide-y divide-neutral-300 border-2 border-neutral-900 bg-neutral-50">
              {shopperSteps.map(([label, body], index) => (
                <li key={label} className="grid grid-cols-[3rem_1fr] gap-4 p-5">
                  <span className="flex h-9 w-9 items-center justify-center border border-neutral-900 bg-white text-sm font-bold text-neutral-900">
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold text-neutral-900">{label}</h3>
                    <p className="mt-1 text-neutral-600">{body}</p>
                  </div>
                </li>
              ))}
            </ol>
            <aside className="border-2 border-neutral-900 bg-neutral-50 p-6 vs-feature-hard-shadow">
              <p className="text-sm font-semibold text-neutral-600">Package requirement</p>
              <h3 className="mt-3 text-2xl font-bold text-neutral-900">{tierName}: ${tierPrice}/mo</h3>
              <p className="mt-4 text-neutral-700">
                {tierName} is the subscription rung that enables deposit checkout, full online payment, QR ordering, pickup, and optional delivery or shipping. It includes the {TIER_DISPLAY_NAMES.storefront} storefront beneath it.
              </p>
              <div className="mt-5 border border-neutral-300 bg-white p-4 text-sm text-neutral-600">
                Only need deposits? {TIER_DISPLAY_NAMES.deposits} takes deposit checkout for ${TIER_PRICING.deposits}/mo —{' '}
                <a href="/features/deposits" className="font-medium text-blue-700 hover:underline">see Deposits</a>.
                You can still start free: claim your listing, build your catalog, and add commerce when your store is ready.
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section aria-labelledby="payment-paths-title" className="border-t-2 border-neutral-900 bg-neutral-50 py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="payment-paths-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              Deposit or full payment: you choose what shoppers see
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              Both payment paths are included in {tierName}. You can turn on one or both. When both are enabled, the shopper chooses the path that fits the purchase.
            </p>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow-sm">
              <p className="text-sm font-semibold text-neutral-600">Payment path</p>
              <h3 className="mt-2 text-2xl font-bold text-neutral-900">Deposit checkout</h3>
              <p className="mt-3 text-neutral-600">
                The shopper pays part of the order online to reserve it, then pays the remaining balance when they pick it up.
              </p>
              <ul className="mt-5 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>Default deposit starts at 15%; you can set the percentage from 5% to 50%.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Minimum and maximum deposit amounts keep small and large orders practical.</span></li>
                <li className="flex gap-2"><CheckMark /><span>The deposit is credited toward the purchase when the order is completed.</span></li>
                <li className="flex gap-2"><CheckMark /><span>You can pick the order while the shopper is en route — it&rsquo;s waiting at the counter when they arrive.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Best for higher-consideration items, inspection-first purchases, and counter pickup.</span></li>
              </ul>
            </article>
            <article className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow-sm">
              <p className="text-sm font-semibold text-neutral-600">Payment path</p>
              <h3 className="mt-2 text-2xl font-bold text-neutral-900">Full payment</h3>
              <p className="mt-3 text-neutral-600">
                The shopper pays the full order online before you prepare it.
              </p>
              <ul className="mt-5 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>Useful for repeat purchases, known items, and orders the shopper does not need to inspect first.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Can be fulfilled by pickup, delivery, or shipping when those fulfillment methods are enabled.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Payment state stays attached to the order so staff can see what has already been paid.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Refunds are handled against the original online payment when an order needs to be reversed.</span></li>
              </ul>
            </article>
          </div>
          <div className="mt-6 border border-neutral-300 bg-white p-4 text-sm text-neutral-700">
            If you enable only one path, checkout shows that path. If you enable both, the shopper sees a choice before payment.
          </div>
        </div>
      </section>

      <section aria-labelledby="merchant-setup-title" className="border-t-2 border-neutral-900 bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="merchant-setup-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              What you set up before the first order
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              Commerce is merchant-controlled checkout, not a marketplace takeover. Your store sets the payment and fulfillment rules before shoppers use them.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {setupCards.map((card) => (
              <article key={card.title} className="border border-neutral-300 bg-neutral-50 p-5">
                <h3 className="text-lg font-semibold text-neutral-900">{card.title}</h3>
                <p className="mt-3 text-sm leading-6 text-neutral-600">{card.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="deposit-resolution-title" className="border-t-2 border-neutral-900 bg-neutral-50 py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="deposit-resolution-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              What happens after pickup, or if they never arrive
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              A deposit is not a fee. It is part of the order payment when the purchase is completed, and it has a defined resolution when the order is abandoned.
            </p>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article className="border-2 border-neutral-900 bg-white p-6">
              <h3 className="text-xl font-bold text-neutral-900">When the shopper picks up</h3>
              <ul className="mt-4 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>The deposit is credited toward the order total.</span></li>
                <li className="flex gap-2"><CheckMark /><span>You can pick the order while the customer is en route — it&rsquo;s waiting when they walk in.</span></li>
                <li className="flex gap-2"><CheckMark /><span>They pay the remaining balance at the register; you mark the order fulfilled in the dashboard.</span></li>
              </ul>
            </article>
            <article className="border-2 border-neutral-900 bg-white p-6">
              <h3 className="text-xl font-bold text-neutral-900">When the shopper does not pick up</h3>
              <ul className="mt-4 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>Deposit orders carry a pickup deadline.</span></li>
                <li className="flex gap-2"><CheckMark /><span>If the deadline passes without fulfillment or cancellation, the deposit is forfeited and reserved inventory is released.</span></li>
                <li className="flex gap-2"><CheckMark /><span>The current forfeiture split is 80% retailer compensation and 20% platform fee.</span></li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section aria-labelledby="commerce-measurement-title" className="border-t-2 border-neutral-900 bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid gap-8 lg:grid-cols-[380px_1fr] lg:items-start">
            <div>
              <h2 id="commerce-measurement-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
                You can see what happened after the click
              </h2>
              <p className="mt-4 text-lg text-neutral-600">
                Discovery only matters if it turns into store action. The order dashboard keeps the checkout and fulfillment record together so you can follow the outcome.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                ['Order record', 'Items, quantities, customer contact details, totals, and timestamps.'],
                ['Payment state', 'Online payment or deposit status, remaining balance, refunds, and transaction references.'],
                ['Fulfillment state', 'Pickup, delivery, or shipping method plus pending, fulfilled, or cancelled status.'],
                ['Staff workflow', 'Search, filter, review, fulfill, refund, or archive orders from the merchant dashboard.'],
              ].map(([title, body]) => (
                <article key={title} className="border border-neutral-300 bg-neutral-50 p-5">
                  <h3 className="font-semibold text-neutral-900">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-neutral-600">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
