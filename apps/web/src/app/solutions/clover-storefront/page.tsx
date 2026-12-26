import type { Metadata } from 'next';
import Link from 'next/link';
import { platformOrigin } from '@/lib/storefront-routing';

export const metadata: Metadata = {
  title: 'Clover Register to Google Maps — Live In-Store Inventory',
  description:
    'Clover Online Ordering gives regulars a link. VisibleShelf connects your Clover register inventory to Google Maps and Search (See What\'s In Store) automatically — no double entry. Free listing, packages from $29/mo.',
  alternates: { canonical: `${platformOrigin()}/solutions/clover-storefront` },
  openGraph: {
    title: 'Clover Register to Google Maps — Live In-Store Inventory',
    description:
      'Connect your Clover register once. VisibleShelf syncs your live shelf inventory to Google Maps (See What\'s In Store), Google Search, and a local storefront automatically.',
    type: 'website',
    siteName: 'VisibleShelf',
  },
};

const STEPS = [
  {
    n: '1',
    title: 'Connect your Clover register (read-only)',
    body: 'One-time read-only connection — authorize access and your Clover catalog and stock counts flow in automatically.',
  },
  {
    n: '2',
    title: 'We sync to Google',
    body: 'Your live inventory feeds Google "See What\'s In Store" (Merchant Center) and your local storefront — alongside Clover Online Ordering.',
  },
  {
    n: '3',
    title: 'Maps shoppers find you',
    body: 'Nearby shoppers searching Google Maps for products see your actual shelf — in stock, down the street, ready to buy.',
  },
];

const COMPARISON_ROWS = [
  {
    feature: 'Discovery channel',
    clover: 'Regulars who already have your link',
    visibleshelf: 'Nearby shoppers searching Google Maps & Search',
  },
  {
    feature: 'Google "See What\'s In Store"',
    clover: 'Not included',
    visibleshelf: 'Included (Google Merchant Center local feed)',
  },
  {
    feature: 'Clover register inventory sync',
    clover: 'Native',
    visibleshelf: 'Same Clover register — read-only connection, no double entry',
  },
  {
    feature: 'Product photos & rich details',
    clover: 'Tied to your register',
    visibleshelf: 'Your photos and descriptions — never overwritten by sync',
  },
  {
    feature: 'Works together?',
    clover: 'Keep your Clover Online Ordering link',
    visibleshelf: 'Adds Google Maps & Search discovery on top',
  },
];

const FEATURES = [
  'Automatic Clover inventory & stock sync — no manual data entry',
  'Google "See What\'s In Store" & Merchant Center feed handled for you',
  'Works alongside Clover Online Ordering — no need to replace your setup',
  'Your product photos & descriptions (preserved across syncs)',
  'Local storefront + QR codes for in-store signage',
  'Free directory claim — paid packages from $29/mo',
];

export default function CloverStorefrontPage() {
  return (
    <div className="min-h-screen bg-neutral-950 text-white">
      <main className="max-w-4xl mx-auto px-6 py-16 sm:py-24">
        <p className="text-blue-400 text-sm font-medium uppercase tracking-[0.22em] mb-4">
          Clover register → Google Maps &amp; Search
        </p>
        <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight mb-4">
          Clover puts your products online. VisibleShelf puts your shelves on Google Maps.
        </h1>
        <p className="text-lg text-white/70 max-w-2xl mb-8">
          Clover Online Ordering gives regulars a link to buy. VisibleShelf connects your live
          Clover inventory to Google&apos;s &ldquo;See What&apos;s In Store&rdquo; so nearby
          shoppers searching for products find your store on Google Maps — automatically, with no
          double entry.
        </p>

        <div className="flex flex-col sm:flex-row gap-3 mb-16">
          <Link
            href="/directory"
            className="px-6 py-3 rounded-xl bg-white text-black font-semibold text-center hover:bg-gray-100 transition-colors"
          >
            Find your store — claim it free
          </Link>
          <Link
            href="/auth/signup?utm_content=solutions_clover_storefront"
            className="px-6 py-3 rounded-xl border border-white/20 font-semibold text-center hover:border-white/40 transition-colors"
          >
            Start free trial
          </Link>
          <Link
            href="/contact?topic=pos"
            className="px-6 py-3 rounded-xl border border-white/20 font-semibold text-center hover:border-white/40 transition-colors"
          >
            Talk to us
          </Link>
        </div>

        <section className="grid sm:grid-cols-3 gap-6 mb-16">
          {STEPS.map((s) => (
            <div key={s.n} className="rounded-xl border border-white/10 bg-white/5 p-6">
              <div className="text-blue-400 text-2xl font-bold mb-2">{s.n}</div>
              <h2 className="font-semibold mb-2">{s.title}</h2>
              <p className="text-sm text-white/60">{s.body}</p>
            </div>
          ))}
        </section>

        <section className="mb-16">
          <h2 className="text-xl font-semibold mb-2">
            Already using Clover Online Ordering? Keep it.
          </h2>
          <p className="text-sm text-white/60 mb-6 max-w-2xl">
            Clover Online Ordering is store-driven — it works when shoppers already know your
            store and your online ordering URL. VisibleShelf is product-driven: your live shelf on
            Google Maps and Search brings new local shoppers to your store and online ordering
            storefront.
          </p>
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-white/5">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-white/60">
                  <th className="py-3 px-4 font-medium">Capability</th>
                  <th className="py-3 px-4 font-medium">Clover Online Ordering</th>
                  <th className="py-3 px-4 font-medium text-blue-400">VisibleShelf + Clover</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.feature} className="border-b border-white/10 last:border-b-0">
                    <td className="py-3 px-4 font-medium text-white/90">{row.feature}</td>
                    <td className="py-3 px-4 text-white/60">{row.clover}</td>
                    <td className="py-3 px-4 text-emerald-400">{row.visibleshelf}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mb-16">
          <h2 className="text-xl font-semibold mb-6">Everything included</h2>
          <ul className="grid sm:grid-cols-2 gap-3">
            {FEATURES.map((f) => (
              <li key={f} className="flex items-start gap-2 text-white/80 text-sm">
                <span className="text-emerald-400 mt-0.5">✓</span> {f}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-white/10 bg-gradient-to-br from-blue-600/20 to-indigo-600/10 p-8 text-center">
          <h2 className="text-2xl font-semibold mb-3">Your store may already be listed</h2>
          <p className="text-white/70 mb-6 max-w-xl mx-auto">
            We seed local retailers from public info — search your business name and claim it free.
          </p>
          <Link
            href="/directory"
            className="inline-block px-6 py-3 rounded-xl bg-white text-black font-semibold hover:bg-gray-100 transition-colors"
          >
            Search the directory
          </Link>
          <p className="mt-4 text-sm text-white/50">
            <Link href="/tenant/tid-25we5qgj" className="underline hover:text-white">See a live storefront</Link>
            {' · '}
            <Link href="/features#pricing" className="underline hover:text-white">Pricing</Link>
          </p>
        </section>
      </main>
    </div>
  );
}
