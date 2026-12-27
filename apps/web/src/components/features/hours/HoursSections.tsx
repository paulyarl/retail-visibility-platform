'use client';

/**
 * HoursSections — /features/hours depth body.
 *
 * Uses the same Hallmark feature-page grammar as the other capability
 * chapters: ruled sections, hard-edged artifacts, real product states, and
 * conditional claims. The status examples render the shared status
 * vocabulary/config; the schedule is explicitly illustrative, not a tenant
 * claim or a fabricated case study.
 */
import Link from 'next/link';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { CheckMark } from '@/components/features/shared';

const STATUS_EXAMPLES = [
  {
    status: 'open' as const,
    label: 'Open now • Closes at 9:00 PM EST',
    title: 'Open now',
    body: 'A regular schedule, split shift, or post-midnight tail can resolve to open.',
  },
  {
    status: 'closing-soon' as const,
    label: 'Closing soon • Closes at 9:00 PM EST',
    title: 'Closing soon',
    body: 'The engine enters this state within 30 minutes of the configured close.',
  },
  {
    status: 'opening-soon' as const,
    label: 'Opening soon • Opens at 9:00 AM EST',
    title: 'Opening soon',
    body: 'The next opening is inside the 30-minute window; isOpen stays false.',
  },
  {
    status: 'closed' as const,
    label: 'Closed • Opens tomorrow at 9:00 AM EST',
    title: 'Closed, with a next step',
    body: 'Regular closed states can carry the next opening instead of ending the answer.',
  },
];

// Explicit fixtures for the product-state examples. These are not a live
// tenant, a Kloudz claim, or a measure of merchant outcomes.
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
    body: 'Supported directory cards fetch the computed state and show a short badge before the shopper clicks.',
    href: '/features/visibility',
    cta: 'See visibility surfaces',
  },
  {
    title: 'Product surfaces',
    body: 'Product cards and product pages can carry the same store state beside the item a shopper is considering.',
    href: '/features/storefront',
    cta: 'See the storefront',
  },
  {
    title: 'Storefront header and hours',
    body: 'The full label can render beside the badge, with a weekly grid and special-hours blocks below.',
    href: '/features/storefront',
    cta: 'See the owned surface',
  },
  {
    title: 'QR destination',
    body: 'When directory QR is enabled, the downloaded code points at the live entry with source=qr attribution.',
    href: '/features/visibility#qr',
    cta: 'See QR sharing',
  },
  {
    title: 'Google and assistant knowledge',
    body: 'Eligible linked profiles can receive regular and special-hours updates; assistant hours knowledge refreshes asynchronously.',
    href: '/features/visibility',
    cta: 'See the visibility loop',
  },
  {
    title: 'Organization governance',
    body: 'Org lock mode makes the regular and special-hours write paths organization-owned for member locations.',
    href: '/features/multi-location',
    cta: 'See multi-location control',
  },
];

export default function HoursSections() {
  return (
    <>
      <section className="border-b border-neutral-200 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold text-neutral-500">Product-state examples</p>
            <h2 className="mt-2 text-3xl font-bold text-neutral-900 md:text-4xl">Four states. One live answer.</h2>
            <p className="mt-4 text-lg leading-relaxed text-neutral-600">
              The engine returns a state and a human-readable label. Surfaces can render the short badge,
              the full sentence, or both. These are the actual shared badge configurations.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            {STATUS_EXAMPLES.map((example) => (
              <article key={example.status} className="border-2 border-neutral-900 bg-neutral-50 p-6">
                <HoursStatusBadge status={{ status: example.status, label: example.label }} size="lg" />
                <h3 className="mt-5 text-lg font-bold text-neutral-900">{example.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-neutral-700">{example.body}</p>
                <p className="mt-4 border-t border-neutral-200 pt-3 text-xs leading-relaxed text-neutral-600">
                  {example.label}
                </p>
              </article>
            ))}
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-neutral-600">
            “Soon” is a 30-minute engine threshold. The exact moment a visitor sees a transition also
            depends on the surface’s fetch and cache path; it is not a promise of second-by-second updates.
          </p>
        </div>
      </section>

      <section className="border-b-2 border-neutral-900 bg-neutral-50 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">The schedule behind the badge</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Weekly periods can include split shifts and overnight closes. Special-date rows replace
                the regular schedule for that date instead of being treated as a footnote.
              </p>
              <ul className="mt-6 space-y-3 text-neutral-700">
                {[
                  'Split shifts like 9–2 and 5–11 are separate periods.',
                  'A Saturday 11 AM–3 AM window stays open into Sunday morning.',
                  'Special shorter, longer, split, and closed dates take precedence.',
                  'The next-opening search skips a holiday-closed date.',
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
                <p className="mt-1 text-xs text-neutral-500">America/New_York · merchant-configurable</p>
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

      <section className="border-b-2 border-neutral-900 bg-white py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">Holiday hours become part of the answer</h2>
              <p className="mt-4 text-lg leading-relaxed text-neutral-600">
                Holiday preset packs resolve dates for US federal, retail-season, and winter-season
                occasions. The merchant chooses the hours and saves them; the status path carries the
                occasion label and holiday key when that date arrives.
              </p>
              <div className="mt-8 space-y-4">
                <div className="border-2 border-neutral-900 bg-neutral-50 p-5">
                  <p className="font-semibold text-neutral-900">Christmas Eve · 10:00 AM – 4:00 PM</p>
                  <p className="mt-1 text-sm text-neutral-600">A special open range with an occasion-aware badge.</p>
                </div>
                <div className="border-2 border-neutral-900 bg-neutral-50 p-5">
                  <p className="font-semibold text-neutral-900">Christmas Day · Closed</p>
                  <p className="mt-1 text-sm text-neutral-600">A closed special can name the holiday and the next real opening.</p>
                </div>
              </div>
            </div>
            <div className="border-2 border-neutral-900 bg-neutral-50 p-8">
              <p className="text-sm font-semibold text-neutral-900">Occasion-aware status</p>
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
                The status union stays <code className="font-mono text-xs">closed</code>; the occasion
                adds the holiday presentation and label. Custom occasions use the fallback treatment,
                and note-only rows stay plain.
              </p>
              <p className="mt-4 border-t border-neutral-200 pt-4 text-xs leading-relaxed text-neutral-600">
                Holiday dates are resolved by the server. Annual recurrence still needs the merchant’s
                next-year review/save workflow; the preset is not an automatic closure.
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
              The value is not a badge sitting on one page. It is the same schedule and state model
              reaching the surfaces where a shopper decides whether to visit.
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
          <h2 className="text-3xl font-bold text-neutral-900 md:text-4xl">What is live, and what depends on setup</h2>
          <p className="mt-4 text-lg leading-relaxed text-neutral-600">
            The hours model is shared; connected accounts, tenant settings, and surface configuration
            determine what a particular shopper sees.
          </p>
          <div className="mt-8 overflow-x-auto border-2 border-neutral-900">
            <table className="w-full min-w-[42rem] border-collapse bg-white text-left text-sm">
              <thead className="bg-neutral-50">
                <tr>
                  <th className="border-b-2 border-neutral-900 p-4 font-semibold text-neutral-900">Capability</th>
                  <th className="border-b-2 border-neutral-900 p-4 font-semibold text-neutral-900">What to expect</th>
                </tr>
              </thead>
              <tbody className="text-neutral-700">
                {[
                  ['Four-state status', 'Computed from weekly, overnight, special, and location-state inputs. Full labels appear only on surfaces that render them.'],
                  ['Holiday-aware badges', 'Occasion-keyed special hours can theme the badge and name the holiday. The base status remains open, closed, opening-soon, or closing-soon.'],
                  ['Google write-back', 'Conditional on a linked, capability-eligible Google Business Profile; saves fire asynchronous regular and special syncs.'],
                  ['Assistant hours knowledge', 'An hours edit enqueues a refresh. Verify the resulting answer rather than assuming instant or perfect Q&A.'],
                  ['Directory QR', 'Rendered only when the entry layout and directory QR option allow it. Scans measure source=qr landings, not proven store visits.'],
                  ['Franchise lock', 'The regular and special-hours write endpoints reject member edits with 403 in org lock mode.'],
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