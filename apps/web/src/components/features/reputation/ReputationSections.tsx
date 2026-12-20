'use client';

import Link from 'next/link';
import { CheckMark } from '@/components/features/shared';
import { ADDON_PRICING } from '@/lib/tiers/public-pricing';

/**
 * ReputationSections — the /features/reputation chapter body
 * (merchant-comm pivot).
 *
 * Claims discipline (pivot plan §0.2 / Appendix C resolution): the software
 * side is Google-scoped only — review monitoring (gbp_directory_reviews) +
 * AI-drafted responses (gbp_ai_response) + reviews shown on your pages
 * (testimonial_display). Review requests, multi-site monitoring, and
 * competitor benchmarking have no capability keys — roadmap, not bullets.
 *
 * Services are labor promises, which is allowed: Managed+ (subscription),
 * done-for-you Google listing management (subscription, gbp_managed_service
 * SKU), and one-time repair engagements. Nothing below claims an entitlement
 * that doesn't resolve.
 */

const STEPS = [
  {
    title: 'A review lands',
    body: 'We check your Google listing and pull in new reviews — usually within the hour.',
  },
  {
    title: 'You hear about it',
    body: 'A new-review alert goes out the moment one arrives, so a bad night never sits unread for a week.',
  },
  {
    title: 'Drafts are waiting',
    body: 'Three reply options, written in different angles of your voice — pick the one that sounds like you.',
  },
  {
    title: 'You approve, it posts',
    body: 'Edit the draft if you want, then publish. Nothing goes out under your name without you.',
  },
];

export default function ReputationSections() {
  return (
    <>
      {/* What the layer includes — the three real capabilities */}
      <section className="py-24 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <h2 className="text-3xl font-bold text-neutral-900 mb-4">
              What the Reputation layer includes
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed">
              Reviews decide whether a shopper tries you. This layer covers your Google reviews
              end to end: seeing them, answering them, and putting the good ones where shoppers look.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <h3 className="text-lg font-bold text-neutral-900 mb-3">Review monitoring</h3>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Every new Google review lands in your VisibleShelf account</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>New-review alerts the moment one arrives</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Star rating, tone, and reply status at a glance</span>
                </li>
              </ul>
            </div>
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <h3 className="text-lg font-bold text-neutral-900 mb-3">AI-drafted responses</h3>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Three reply drafts per review — different angles, your voice</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Pick one, edit if you like, publish to your Google listing</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Nothing posts under your name until you approve it</span>
                </li>
              </ul>
            </div>
            <div className="bg-neutral-50 border-2 border-neutral-900 p-6">
              <h3 className="text-lg font-bold text-neutral-900 mb-3">Testimonials on your pages</h3>
              <ul className="space-y-2 text-sm text-neutral-700">
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Your Google reviews can appear on your storefront</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>And on your directory listing, where shoppers verify you</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckMark className="text-green-600" />
                  <span>Real words from real customers — your best sellers</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* How a review becomes a reply */}
      <section className="py-24 bg-neutral-50 border-b-2 border-neutral-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <h2 className="text-3xl font-bold text-neutral-900 mb-4">
              How a review becomes a reply
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed">
              The gap between "someone left a review" and "we answered well" is usually
              time. This closes it to minutes.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {STEPS.map((step, i) => (
              <div key={step.title} className="bg-white border-2 border-neutral-900 p-6 vs-feature-hard-shadow">
                <div className="w-10 h-10 border-2 border-neutral-900 bg-amber-50 flex items-center justify-center font-bold text-amber-700 mb-4">
                  {i + 1}
                </div>
                <h3 className="text-base font-bold text-neutral-900 mb-2">{step.title}</h3>
                <p className="text-sm text-neutral-600 leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Done for you — services, not software entitlements. One-time repair
          work and ongoing maintenance are labor, scoped per shop. */}
      <section className="py-24 bg-white border-b border-neutral-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-3xl">
            <h2 className="text-3xl font-bold text-neutral-900 mb-4">
              Want it handled? Hand it over.
            </h2>
            <p className="text-lg text-neutral-600 leading-relaxed">
              These are services — people doing the work, not more software to learn.
              Ongoing care runs as a subscription; cleanup and repair is a one-time service.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="border-2 border-neutral-900 p-6 bg-neutral-50">
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <h3 className="text-lg font-bold text-neutral-900">Managed+</h3>
                <span className="whitespace-nowrap text-sm font-semibold text-neutral-700">
                  ${ADDON_PRICING.managed_plus}/mo
                </span>
              </div>
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-3">Subscription service</p>
              <p className="text-sm text-neutral-700 leading-relaxed">
                We monitor your reviews daily, keep your hours and info current, and refresh
                your catalog — ongoing maintenance, done for you.
              </p>
            </div>
            <div className="border-2 border-neutral-900 p-6 bg-neutral-50">
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <h3 className="text-lg font-bold text-neutral-900">Google listing management</h3>
                <span className="whitespace-nowrap text-sm font-semibold text-neutral-700">${ADDON_PRICING.managed_plus}/mo</span>
              </div>
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-3">Subscription service</p>
              <p className="text-sm text-neutral-700 leading-relaxed">
                Done-for-you management of your Google listing — posts, review responses,
                photos, business info. You approve, or let us publish.
              </p>
            </div>
            <div className="border-2 border-neutral-900 p-6 bg-amber-50">
              <div className="flex items-baseline justify-between gap-2 mb-1">
                <h3 className="text-lg font-bold text-neutral-900">Reputation repair</h3>
                <span className="whitespace-nowrap text-sm font-semibold text-neutral-700">One-time</span>
              </div>
              <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500 mb-3">One-time service</p>
              <p className="text-sm text-neutral-700 leading-relaxed">
                A stale or damaged review profile is fixable. We audit your listings, correct
                what's wrong, and put a response plan in place — scoped per shop.
              </p>
              <Link
                href="/contact?topic=repair"
                className="mt-4 inline-flex items-center border-2 border-neutral-900 bg-white px-4 py-2 text-sm font-semibold text-neutral-900 hover:bg-neutral-900 hover:text-white transition-colors"
              >
                Talk to us about repair
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Honest boundaries — what this layer is and isn't */}
      <section className="py-24 bg-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="border-2 border-neutral-900 bg-neutral-50 p-8 vs-feature-hard-shadow">
            <h2 className="text-2xl font-bold text-neutral-900 mb-6">Where it stands, honestly</h2>
            <ul className="space-y-3 text-sm text-neutral-700">
              <li className="flex items-start gap-2">
                <CheckMark className="text-green-600" />
                <span><strong>Google reviews today.</strong> Monitoring and replies cover your Google listing — not Yelp, Facebook, or other sites yet.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckMark className="text-green-600" />
                <span><strong>You stay the voice.</strong> Drafts save the writing time; you approve every reply before it publishes.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckMark className="text-green-600" />
                <span><strong>Included at Get Scale</strong>, or add it to any paid package — and Managed+ covers the daily watching if you'd rather not.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckMark className="text-green-600" />
                <span><strong>Repair is people, not a switch.</strong> Cleaning up a damaged profile takes real work — that's why it's a scoped service, not a checkbox.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
