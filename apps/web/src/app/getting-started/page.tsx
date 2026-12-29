'use client';

/**
 * /getting-started — the post-claim orientation page (merchant-comm pivot;
 * linked from /place/about and lifecycle surfaces). Plain-language path:
 * what claiming gave you, what connecting adds, where packages fit.
 */
import Link from 'next/link';
import PublicChromeHeader, { chromeActionGhost, chromeActionPrimary, chromeActionShadow } from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import PackageSelector from '@/components/merchant/PackageSelector';
import TrialTermsCard from '@/components/merchant/TrialTermsCard';
import { useUTM } from '@/hooks/useUTM';
import { trackPublicEvent } from '@/lib/analytics';

const STEPS = [
  {
    n: 1,
    title: 'Your listing is live',
    body: 'Hours, address, phone, category — the page shoppers land on when they look for your store. You can edit every field, pick your own web address, and your 5 free product slots put items on the map shoppers browse.',
  },
  {
    n: 2,
    title: 'Connect your inventory',
    body: 'Clover or Square syncs your real catalog. NRS pricebooks upload as a CSV. Neither? The item wizard or your own spreadsheet works too.',
  },
  {
    n: 3,
    title: 'Pick where products show up',
    body: 'Get Nearby puts them on Google. Get Seen adds a designed storefront. Get Sales turns on checkout. Add-ons fill the gaps.',
  },
] as const;

export default function GettingStartedPage() {
  const { withUTM } = useUTM();

  return (
    <div className="vs-feature-getting-started-page min-h-screen bg-white flex flex-col">
      <PublicChromeHeader actions={
        <div className="flex items-center gap-3">
          <a href="/auth/login" className={chromeActionGhost} style={chromeActionShadow}>Sign In</a>
          <a href={withUTM('/auth/signup')} className={chromeActionPrimary} style={chromeActionShadow}>Get Started</a>
        </div>
      } />

      <section className="py-16 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h1 className="text-4xl md:text-5xl font-bold text-neutral-900 mb-4">
            Getting started
          </h1>
          <p className="text-lg text-neutral-600 max-w-2xl mx-auto">
            Three steps from a claimed listing to a store nearby shoppers can actually shop.
          </p>
        </div>
      </section>

      <section className="pb-16 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <li
                key={s.n}
                className="rounded-2xl border border-slate-200 bg-white p-6 transition-all duration-200 hover:border-teal-400 hover:shadow-md"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-600 text-sm font-bold text-white">
                  {s.n}
                </span>
                <h2 className="mt-4 text-lg font-semibold text-neutral-900">{s.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-neutral-600">{s.body}</p>
              </li>
            ))}
          </ol>

          <figure className="mt-12">
            <img
              src="/images/marketing/illustrations/ill-04-setup-timeline.svg"
              alt="Setup timeline: claim your listing in about two minutes, connect your catalog in five to fifteen minutes, then your store is live"
              className="mx-auto w-full max-w-2xl"
            />
            <figcaption className="mt-3 text-center text-xs text-neutral-500">
              Typical timing — register syncs vary by catalog size; a Launch Pack does the connecting for you.
            </figcaption>
          </figure>

          <div className="mt-10">
            <TrialTermsCard />
          </div>
        </div>
      </section>

      <section className="py-16 bg-neutral-50 border-t border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-neutral-900 mb-8 text-center">
            Pick the package that fits
          </h2>
          <PackageSelector source="/getting-started" />
          <p className="text-center text-sm text-neutral-500 mt-8">
            Not sure yet?{' '}
            <Link
              href="/directory"
              onClick={() => trackPublicEvent('cta_click', { page: '/getting-started', label: 'claim_first', destination: '/directory' })}
              className="font-semibold text-teal-700 hover:underline"
            >
              Claim your free listing first
            </Link>{' '}
            — every package is a step up from there, not a replacement.
          </p>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
