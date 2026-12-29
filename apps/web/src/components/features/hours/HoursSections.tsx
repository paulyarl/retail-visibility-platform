'use client';

/**
 * HoursSections — /features/hours depth body.
 *
 * Uses the same Hallmark feature-page grammar as the other capability
 * chapters: ruled sections, hard-edged artifacts, real product states, and
 * conditional claims. Copy follows MERCHANT_VOICE_GUIDE.md — merchant
 * vocabulary, customer moments first, no implementation jargon. The status
 * examples render the shared status vocabulary/config; the schedule is
 * explicitly illustrative, not a live store claim or a fabricated case study.
 */
import Link from 'next/link';
import { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { CheckMark } from '@/components/features/shared';

const STATUS_EXAMPLES = [
  {
    status: 'opening-soon' as const,
    label: 'Opening soon • Opens at 9:00 AM EST',
    moment: 'Should I wait, or come back shortly?',
    title: 'Opening soon',
    body: 'Your opening is inside the next 30 minutes. The store still reads closed until then.',
  },
  {
    status: 'open' as const,
    label: 'Open now • Closes at 9:00 PM EST',
    moment: 'Can I go now?',
    title: 'Open now',
    body: 'Only when your hours are set — a regular day, a split shift, or a late-night window can put you here.',
  },
  {
    status: 'closing-soon' as const,
    label: 'Closing soon • Closes at 9:00 PM EST',
    moment: 'Can I still make it?',
    title: 'Closing soon',
    body: "You're still open, and closing is inside the next 30 minutes — a real closing time, not a countdown.",
  },
  {
    status: 'closed' as const,
    label: 'Closed • Opens tomorrow at 9:00 AM EST',
    moment: 'When can I come?',
    title: 'Closed, with a next step',
    body: 'When your schedule has a next opening, the closed answer can name it instead of ending there.',
  },
  {
    status: 'unlisted' as const,
    label: 'Hours not listed yet',
    moment: 'Is it open? Nobody has said.',
    title: 'Hours not listed yet',
    body: 'Before a schedule exists, the answer stays neutral — no guessed open, no borrowed red closed.',
    cta: 'Set your hours and timezone — the badge turns real the moment you save.',
  },
];

// Explicit fixtures for the product-state examples. These are not a live
// store, a Kloudz claim, or a measure of merchant outcomes.
const WEEK = [
  ['Monday', '9:00 AM – 6:00 PM'],
  ['Tuesday', '9:00 AM – 6:00 PM'],
  ['Wednesday', '9:00 AM – 6:00 PM'],
  ['Thursday', '9:00 AM – 6:00 PM'],
  ['Friday', '9:00 AM – 2:00 PM, 5:00 – 11:00 PM'],
  ['Saturday', '11:00 AM – 3:00 AM'],
  ['Sunday', 'Closed'],
];

const SURFACES = [
  {
    title: 'Directory cards',
    body: 'Supported directory cards show a short badge before a shopper clicks through.',
    href: '/features/visibility',
    cta: 'See where you show up',
  },
  {
    title: 'Product cards and pages',
    body: 'Product cards and product pages can show the same open or closed state beside the item a shopper is considering.',
    href: '/features/storefront',
    cta: 'See the storefront',
  },
  {
    title: 'Storefront header and hours',
    body: 'The full sentence can appear beside the badge, with your weekly hours and special dates below.',
    href: '/features/storefront',
    cta: 'See storefront hours',
  },
  {
    title: 'QR destination',
    body: 'When you turn on the QR option for your listing, the code opens your live listing with your current hours — not a frozen screenshot.',
    href: '/features/visibility#qr',
    cta: 'See QR sharing',
  },
  {
    title: 'Google and the assistant',
    body: "When your Google listing is linked and eligible, saving hours can update it too — and the assistant's answers refresh in the background.",
    href: '/features/visibility',
    cta: 'See Google and directory results',
  },
  {
    title: 'Multi-location control',
    body: 'For organizations, lock mode lets the organization own regular and special hours for its locations.',
    href: '/features/multi-location',
    cta: 'See multi-location control',
  },
];

export default function HoursSections() {
  const tableTrackRef = useRef<HTMLDivElement>(null);
  const scrollTableBy = (dir: 1 | -1) => {
    const el = tableTrackRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  return (
    <>
      <section className="border-b border-neutral-200 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold text-neutral-500">What shoppers see</p>
            <h2 className="mt-2 text-3xl font-bold text-neutral-900 md:text-4xl">Five states. One live answer.</h2>
            <p className="mt-4 text-lg leading-relaxed text-neutral-600">
              Your schedule resolves to one of five answers — four for the schedules you set, and an
              honest fifth for before a schedule exists. Supported cards and storefronts can show the
              short badge, the full sentence, or both — these are the real badges.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-5">
            {STATUS_EXAMPLES.map((example) => (
              <article key={example.status} className="border-2 border-neutral-900 bg-neutral-50 p-6">
                <HoursStatusBadge status={{ status: example.status, label: example.label }} size="lg" />
                <p className="mt-5 text-sm font-semibold text-neutral-900">{example.moment}</p>
                <h3 className="mt-1 text-lg font-bold text-neutral-900">{example.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">{example.body}</p>
                <p className="mt-4 border-t border-neutral-200 pt-3 text-xs leading-relaxed text-neutral-600">
                  {example.label}
                </p>
                {'cta' in example && example.cta ? (
                  <p className="mt-3 text-xs font-semibold leading-relaxed text-emerald-700">
                    {example.cta}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-neutral-600">
            “Soon” means within 30 minutes of opening or closing. When a shopper sees the change also
            depends on how often that page refreshes — it is not second-by-second. The fifth answer is
            what every supported surface shows until a schedule exists — it doesn&apos;t guess.
          </p>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-neutral-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">None of it works until your hours — and timezone — are set</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Every state on this page — open, closing soon, opening soon, closed, the holiday names,
                the marathon weekend — is worked out from your schedule and the timezone it runs on.
                Until a schedule exists, supported cards read &ldquo;Hours not listed yet&rdquo; instead
                of guessing — and until the timezone is right, the right hours can still answer at the
                wrong time.
              </p>
              <ul className="mt-6 space-y-3 text-neutral-700">
                {[
                  'Type your weekly hours once — split shifts and overnight closes included.',
                  'Set your timezone — the badge reads your store’s clock, not the shopper’s.',
                  'Or paste the hours block from your Google listing and review the draft.',
                  'Add special dates and multi-day events as they come up.',
                  'Save — and every supported card and storefront starts answering from the same schedule.',
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckMark className="text-green-700" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-sm text-neutral-600">
                Your store isn&apos;t on the platform yet?{' '}
                <Link href="/directory/suggest?source=features_hours" className="font-semibold text-teal-700 underline-offset-4 hover:underline">
                  Suggest it
                </Link>{' '}
                — once it&apos;s listed, you can claim it and set your hours.
              </p>
            </div>
            <div className="border-2 border-neutral-900 bg-white p-8">
              <p className="text-sm font-semibold text-neutral-900">Before hours are set</p>
              <div className="mt-5">
                <HoursStatusBadge
                  status={{
                    status: 'unlisted',
                    label: 'Hours not listed yet',
                  }}
                  size="lg"
                />
              </div>
              <p className="mt-5 text-lg font-bold text-neutral-900">Hours not listed yet</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                The answer doesn&apos;t pretend — no borrowed red &ldquo;Closed&rdquo; either. A store
                without a schedule gets a neutral placeholder until the real one exists.
              </p>
              <p className="mt-4 border-t border-neutral-200 pt-4 text-xs leading-relaxed text-neutral-600">
                The moment your hours and timezone are saved, the same badge starts answering for real —
                and everything after this section is downstream of that one step.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">The schedule behind the badge</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Set your weekly hours once — split shifts and late-night closes included. Holiday and
                special dates replace your regular hours for that date instead of being buried in a footnote.
              </p>
              <ul className="mt-6 space-y-3 text-neutral-700">
                {[
                  'A split shift like 9–2 and 5–11 is two separate blocks.',
                  'A Saturday 11 AM–3 AM window stays open into Sunday morning.',
                  'A special date — shorter, longer, split, or closed — replaces your regular hours for that day.',
                  'A multi-day event — like a 48-hour run — stays open until its end date instead of flipping closed at midnight.',
                  "When you're closed for a holiday, the next opening skips that date.",
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckMark className="text-green-700" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-2 border-neutral-900 bg-white">
              <div className="border-b-2 border-neutral-900 p-4">
                <h3 className="font-bold text-neutral-900">Illustrative weekly schedule</h3>
                <p className="mt-1 text-xs text-neutral-500">Eastern Time in this example · open and closed read the timezone you set</p>
              </div>
              <dl>
                {WEEK.map(([day, hours]) => (
                  <div key={day} className="grid grid-cols-[7rem_1fr] gap-4 border-b border-neutral-200 px-4 py-3 text-sm last:border-b-0">
                    <dt className="font-semibold text-neutral-900">{day}</dt>
                    <dd className="text-neutral-700">{hours}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-neutral-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">Holiday hours become part of the answer</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Pick from US federal, retail-season, and winter holiday dates. You choose the hours and
                save them — when the date arrives, the badge names the holiday and shows your hours.
              </p>
              <div className="mt-8 space-y-4">
                <div className="border-2 border-neutral-900 bg-white p-5">
                  <p className="font-semibold text-neutral-900">Christmas Eve · 10:00 AM – 4:00 PM</p>
                  <p className="mt-1 text-sm text-neutral-600">A shorter day, still open — with the holiday on the badge.</p>
                </div>
                <div className="border-2 border-neutral-900 bg-white p-5">
                  <p className="font-semibold text-neutral-900">Christmas Day · Closed</p>
                  <p className="mt-1 text-sm text-neutral-600">Closed for the holiday — with the next real opening when your schedule has one.</p>
                </div>
              </div>
            </div>
            <div className="border-2 border-neutral-900 bg-white p-8">
              <p className="text-sm font-semibold text-neutral-900">Holiday status</p>
              <div className="mt-5">
                <HoursStatusBadge
                  status={{
                    status: 'closed',
                    label: 'Closed for Christmas Day • Reopens Friday at 9:00 AM EST',
                    occasion: { key: 'christmas_day', label: 'Christmas Day' },
                  }}
                  size="lg"
                />
              </div>
              <p className="mt-5 text-lg font-bold text-neutral-900">Closed for Christmas Day</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                The answer is still closed — the holiday adds its name, icon, and color. Custom holidays
                and plain notes get a simpler treatment.
              </p>
              <p className="mt-4 border-t border-neutral-200 pt-4 text-xs leading-relaxed text-neutral-600">
                Holiday dates are filled in for you. You still review and save next year&apos;s dates — a
                holiday is never closed automatically.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">Events that outlast the day</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Some openings don&apos;t end at midnight — a 48-hour marathon, a grand-opening weekend, a
                holiday market. Mark the start date, pick the end date, and the answer stays open until
                the real close.
              </p>
              <div className="mt-8 space-y-4">
                <div className="border-2 border-neutral-900 bg-neutral-50 p-5">
                  <p className="font-semibold text-neutral-900">48-hour marathon · Fri 9:00 AM – Sun 6:00 PM</p>
                  <p className="mt-1 text-sm text-neutral-600">One continuous run — open all Saturday night instead of flipping to Closed at midnight.</p>
                </div>
                <div className="border-2 border-neutral-900 bg-neutral-50 p-5">
                  <p className="font-semibold text-neutral-900">Renovations · closed Thursday through Sunday</p>
                  <p className="mt-1 text-sm text-neutral-600">A multi-day closure names the day it ends — and the next real opening after it.</p>
                </div>
              </div>
            </div>
            <div className="border-2 border-neutral-900 bg-neutral-50 p-8">
              <p className="text-sm font-semibold text-neutral-900">Mid-marathon status</p>
              <div className="mt-5">
                <HoursStatusBadge
                  status={{
                    status: 'open',
                    label: 'Open now (48-hour marathon) • Closes Sunday at 6:00 PM EST (special hours)',
                  }}
                  size="lg"
                />
              </div>
              <p className="mt-5 text-lg font-bold text-neutral-900">Open through the weekend</p>
              <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                The close lands on the end date — &ldquo;Closes Sunday at 6:00 PM&rdquo;, not &ldquo;11:59 PM
                tonight&rdquo;. On the last day the answer goes back to a normal close.
              </p>
              <p className="mt-4 border-t border-neutral-200 pt-4 text-xs leading-relaxed text-neutral-600">
                When your Google listing is linked and eligible, the run reaches it as each day&apos;s
                open-to-close — a middle day reads as an all-day window. The editor&apos;s Multi-day toggle
                works on closed dates too.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-neutral-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">One state, projected across the journey</h2>
            <p className="mt-4 text-lg leading-relaxed text-neutral-600">
              The value is not a badge on one page. It is the same answer reaching the places a shopper
              checks before deciding whether to visit — before they click, and before they drive over.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {SURFACES.map((surface) => (
              <article key={surface.title} className="flex flex-col border-2 border-neutral-900 bg-white p-6">
                <h3 className="text-lg font-bold text-neutral-900">{surface.title}</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-neutral-700">{surface.body}</p>
                <Link href={surface.href} className="mt-5 text-sm font-semibold text-teal-700 underline-offset-4 hover:underline">
                  {surface.cta}
                </Link>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-white py-24">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">What shoppers see, and what depends on setup</h2>
          <p className="mt-4 text-lg leading-relaxed text-neutral-600">
            The same hours answer can appear in several places. What a shopper sees depends on your
            connected accounts, your settings, and each card or storefront&apos;s setup.
          </p>
          <div className="mt-6 mb-2 flex justify-end gap-1.5 md:hidden">
            <button
              type="button"
              aria-label="Scroll table left"
              onClick={() => scrollTableBy(-1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-600 shadow-sm hover:bg-neutral-50 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Scroll table right"
              onClick={() => scrollTableBy(1)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-600 shadow-sm hover:bg-neutral-50 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div ref={tableTrackRef} className="mt-2 overflow-x-auto border-2 border-neutral-900">
            <table className="w-full min-w-[42rem] border-collapse bg-white text-left text-sm">
              <thead className="bg-neutral-50">
                <tr>
                  <th className="border-b-2 border-neutral-900 p-4 font-semibold text-neutral-900">Feature</th>
                  <th className="border-b-2 border-neutral-900 p-4 font-semibold text-neutral-900">What to expect</th>
                </tr>
              </thead>
              <tbody className="text-neutral-700">
                {[
                  ['Open, closing soon, opening soon, closed', 'Worked out from your weekly hours, overnight closes, special dates, and location status. The full sentence appears only where that card or storefront shows it.'],
                  ['Your timezone', "Open and closing times — and which day counts as today — read the timezone you set for your store. A shopper in another timezone still sees your store's clock. Check that it matches your address."],
                  ['The schedule you share', 'The answer comes from the hours you set — not from the door itself. If the store closes unexpectedly, a temporary closure or a special date is how the answer learns.'],
                  ['Hours not set yet', "Until a store sets or imports hours, the answer is \"Hours not listed yet\" — not a guessed open or a wrong-looking closed. Setting them once turns it on."],
                  ['Holiday badges', 'Holiday dates can add the holiday name, icon, and color to the badge. The answer underneath is still open, closing soon, opening soon, or closed.'],
                  ['Multi-day events', "A special date can run continuously to an end date — a 48-hour event stays open all weekend; a closure can span several days. A linked Google listing receives it as each day's open-to-close."],
                  ['Temporary closure', 'A closed or inactive location shows Closed and can carry a reason and reopening date where that page displays them.'],
                  ['Google listing hours', 'When your Google listing is linked and eligible, saving your hours can update it in the background — check the result in Google.'],
                  ['Assistant answers', "Saving your hours updates the assistant's knowledge in the background. Check an answer before relying on it."],
                  ['Directory QR code', 'Only shown when your listing and layout include the QR option. Scans count visits to your listing — not proven store visits.'],
                  ['QR logo and style', 'When your package and settings include them, your logo, colors, and export size apply to the downloaded QR code.'],
                  ['Multi-location lock', 'For organizations, lock mode stops location edits to regular and special hours — the organization sets them.'],
                ].map(([capability, expectation]) => (
                  <tr key={capability}>
                    <th className="border-b border-neutral-200 p-4 align-top font-semibold text-neutral-900">{capability}</th>
                    <td className="border-b border-neutral-200 p-4 align-top leading-relaxed">{expectation}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </>
  );
}
