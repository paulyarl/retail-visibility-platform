import Link from 'next/link';
import { TIER_DISPLAY_NAMES, TIER_PRICING } from '@/lib/tiers/tier-features';
import { publicPackage } from '@/lib/tiers/public-pricing';

function CheckMark() {
  return (
    <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 flex-none text-green-700" fill="none" aria-hidden="true">
      <path d="M3 8.5 6.2 12 13 4" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
    </svg>
  );
}

export default function DepositsSections() {
  const tierName = TIER_DISPLAY_NAMES.deposits;
  const tierPrice = TIER_PRICING.deposits;
  const sales = publicPackage('sales');

  const shopperSteps = [
    ['Find', 'A nearby shopper finds your product through search, the directory, or your storefront.'],
    ['Reserve', 'They pay a deposit online — a slice of the price, not the whole order.'],
    ['Order', 'The order lands in your dashboard as a pick ticket — items, customer details, and deposit state together.'],
    ['Pickup', 'You pick the order while they’re en route — they pay the balance at the register and walk out.'],
  ];

  const setupCards = [
    {
      title: 'Deposit percentage',
      body: 'The default is 15% of the order. You set your own, from 5% to 50% — per your kind of product.',
    },
    {
      title: 'Minimum & maximum',
      body: 'Floor and cap amounts keep the deposit practical on both small items and large orders.',
    },
    {
      title: 'Pickup deadline',
      body: 'Deposit orders carry a pickup deadline so reserved inventory never sits locked forever.',
    },
    {
      title: 'Order handling',
      body: 'Each deposit order is a pick ticket — your staff fills it from the shelf while the customer is on the way.',
    },
  ];

  return (
    <>
      <section aria-labelledby="deposits-flow-title" className="border-t-2 border-neutral-900 bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="deposits-flow-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              What happens when a shopper reserves
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              {tierName} adds deposit checkout to your storefront — enough commitment online to hold the item, with the rest settled at your counter. Your store is the fulfillment center: each order arrives as a pick ticket your staff fills before the customer walks in.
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
                {tierName} is the subscription rung that enables deposit checkout and counter pickup. It includes the {TIER_DISPLAY_NAMES.storefront} storefront beneath it.
              </p>
              <div className="mt-5 border border-neutral-300 bg-white p-4 text-sm text-neutral-600">
                Need full payments, QR ordering, or delivery too? {sales.displayName} covers the full checkout for {sales.priceLabel} —{' '}
                <Link href="/features/commerce" className="font-medium text-blue-700 hover:underline">
                  see Commerce &amp; Pickup
                </Link>
                .
              </div>
            </aside>
          </div>
        </div>
      </section>

      <section aria-labelledby="deposits-setup-title" className="border-t-2 border-neutral-900 bg-neutral-50 py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="deposits-setup-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              Your deposit rules, not ours
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              You decide how much commitment a reservation takes. The defaults are sensible for most stores; every number is yours to change.
            </p>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {setupCards.map((card) => (
              <article key={card.title} className="border border-neutral-300 bg-white p-5">
                <h3 className="text-lg font-semibold text-neutral-900">{card.title}</h3>
                <p className="mt-3 text-sm leading-6 text-neutral-600">{card.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section aria-labelledby="deposits-resolution-title" className="border-t-2 border-neutral-900 bg-white py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="deposits-resolution-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              When they pick up — and when they don&rsquo;t
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              A deposit is not a fee. It is part of the order payment when the purchase completes, and it has a defined resolution when the order is abandoned.
            </p>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article className="border-2 border-neutral-900 bg-neutral-50 p-6">
              <h3 className="text-xl font-bold text-neutral-900">When the shopper picks up</h3>
              <ul className="mt-4 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>The deposit is credited toward the order total.</span></li>
                <li className="flex gap-2"><CheckMark /><span>You can pick the order while the customer is en route — it&rsquo;s waiting when they walk in.</span></li>
                <li className="flex gap-2"><CheckMark /><span>They pay the remaining balance at the register; you mark the order fulfilled in the dashboard.</span></li>
              </ul>
            </article>
            <article className="border-2 border-neutral-900 bg-neutral-50 p-6">
              <h3 className="text-xl font-bold text-neutral-900">When the shopper does not pick up</h3>
              <ul className="mt-4 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>If the pickup deadline passes without fulfillment or cancellation, the deposit is forfeited and the item goes back on sale.</span></li>
                <li className="flex gap-2"><CheckMark /><span>The current forfeiture split is 80% retailer compensation and 20% platform fee.</span></li>
                <li className="flex gap-2"><CheckMark /><span>You can also cancel and refund the deposit yourself when the situation calls for it.</span></li>
              </ul>
            </article>
          </div>
        </div>
      </section>

      <section aria-labelledby="deposits-boundary-title" className="border-t-2 border-neutral-900 bg-neutral-50 py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 id="deposits-boundary-title" className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
              Deposits only, or the full checkout
            </h2>
            <p className="mt-4 text-lg text-neutral-600">
              {tierName} is deliberately narrow: it takes money without asking for the full commerce stack. If you later want more ways to take payment, you move up — nothing is thrown away.
            </p>
          </div>
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow-sm">
              <p className="text-sm font-semibold text-neutral-600">This page</p>
              <h3 className="mt-2 text-2xl font-bold text-neutral-900">{tierName} — ${tierPrice}/mo</h3>
              <ul className="mt-5 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>Deposit checkout — shoppers reserve online, settle at pickup.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Pick-ahead fulfillment — the order is waiting when they arrive, not shopped for.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Everything in {TIER_DISPLAY_NAMES.storefront}: designed storefront, gallery, hours, 200 products.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Best for higher-consideration items and budget-aware stores starting to take money online.</span></li>
              </ul>
            </article>
            <article className="border-2 border-neutral-900 bg-white p-6 vs-feature-hard-shadow-sm">
              <p className="text-sm font-semibold text-neutral-600">One rung up</p>
              <h3 className="mt-2 text-2xl font-bold text-neutral-900">{sales.displayName} — {sales.priceLabel}</h3>
              <ul className="mt-5 space-y-3 text-neutral-700">
                <li className="flex gap-2"><CheckMark /><span>Everything in {tierName}, plus full online payment.</span></li>
                <li className="flex gap-2"><CheckMark /><span>QR ordering at the counter and tables.</span></li>
                <li className="flex gap-2"><CheckMark /><span>Delivery and shipping options alongside pickup.</span></li>
                <li className="flex gap-2"><CheckMark /><span>2,000 product slots and register integrations (Clover, Square, NRS).</span></li>
              </ul>
              <div className="mt-5 border-t border-neutral-200 pt-4">
                <Link href="/features/commerce" className="font-semibold text-blue-700 hover:underline">
                  See Commerce &amp; Pickup →
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}
