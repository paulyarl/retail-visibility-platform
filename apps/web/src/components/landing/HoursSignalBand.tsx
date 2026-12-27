import Link from 'next/link';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';

/**
 * Compact homepage proof for the hours depth vector. The examples are
 * illustrative states rendered through the real shared status configuration,
 * not a live tenant or a fabricated metric. The depth story lives at
 * /features/hours; the hub entry lives on /features.
 */
export default function HoursSignalBand() {
  return (
    <section aria-labelledby="hours-signal-title" className="border-b-2 border-neutral-900 bg-neutral-50">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-2 lg:px-8">
        <div>
          <h2 id="hours-signal-title" className="text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
            Your hours are not a static line
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-neutral-600 sm:text-lg">
            Weekly schedules, split shifts, holiday dates, and temporary closures feed a four-state
            display. The same state can appear on directory cards, product pages, your storefront,
            and a QR landing.
          </p>
          <div className="mt-6 flex flex-wrap gap-2">
            <HoursStatusBadge status={{ status: 'open', label: 'Open now • Closes at 9:00 PM EST' }} size="md" />
            <HoursStatusBadge status={{ status: 'closing-soon', label: 'Closing soon • Closes at 9:00 PM EST' }} size="md" />
            <HoursStatusBadge
              status={{
                status: 'closed',
                label: 'Closed for Christmas Day • Reopens Friday at 9:00 AM EST',
                occasion: { key: 'christmas_day', label: 'Christmas Day' },
              }}
              size="md"
            />
          </div>
          <Link
            href="/features/hours"
            className="mt-7 inline-flex min-h-11 items-center text-sm font-semibold text-teal-700 underline-offset-4 hover:underline"
          >
            Explore live hours and holiday status
          </Link>
        </div>

        <div className="border-2 border-neutral-900 bg-white">
          <div className="border-b-2 border-neutral-900 p-4">
            <h3 className="font-bold text-neutral-900">One schedule, several answers</h3>
            <p className="mt-1 text-xs text-neutral-500">Illustrative states from the shared status engine</p>
          </div>
          <dl className="divide-y divide-neutral-200 text-sm">
            <div className="grid grid-cols-[8rem_1fr] gap-4 p-4">
              <dt className="font-semibold text-neutral-900">Friday</dt>
              <dd className="text-neutral-700">9:00 AM – 2:00 PM, 5:00 – 11:00 PM</dd>
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-4 p-4">
              <dt className="font-semibold text-neutral-900">Saturday</dt>
              <dd className="text-neutral-700">11:00 AM – 3:00 AM · the post-midnight tail stays attached to Saturday</dd>
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-4 p-4">
              <dt className="font-semibold text-neutral-900">Special date</dt>
              <dd className="text-neutral-700">The holiday row replaces the regular schedule for that date</dd>
            </div>
            <div className="grid grid-cols-[8rem_1fr] gap-4 p-4">
              <dt className="font-semibold text-neutral-900">Next opening</dt>
              <dd className="text-neutral-700">Closed states can name the next real opening, including after a holiday closure</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}