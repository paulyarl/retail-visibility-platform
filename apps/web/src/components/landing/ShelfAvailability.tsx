import Link from 'next/link';
import HoursStatusBadge from '@/components/storefront/HoursStatusBadge';
import { STATUS_CONFIG } from '@/lib/store-status';

/**
 * Shelf availability — the time dimension projected onto the shelf.
 *
 * Follows docs/HOURS_DISPLAY_MANAGEMENT_PAINPOINT_SPEC.md: the four schedule
 * states are four customer moments — plus the honest fifth for "no schedule
 * yet" — the motion is the shared badge config's own
 * animation (pulse / ping / bounce), and the labels are the verified engine
 * fixtures from the /features/hours depth page. Illustrative states only —
 * not a live tenant or an outcome claim.
 */
type ShelfState = 'opening-soon' | 'open' | 'closing-soon' | 'closed' | 'unlisted';

interface ShelfStateCopy {
  status: ShelfState;
  title: string;
  moment: string;
  label: string;
  note: string;
}

const SHELF_STATES: ShelfStateCopy[] = [
  {
    status: 'opening-soon',
    title: 'Opening soon',
    moment: 'Should I wait, or come back shortly?',
    label: 'Opening soon • Opens at 9:00 AM EST',
    note: 'Lights warming up inside the 30-minute window.',
  },
  {
    status: 'open',
    title: 'Open now',
    moment: 'Can I go now?',
    label: 'Open now • Closes at 9:00 PM EST',
    note: 'Lights on — ready for the walk-in.',
  },
  {
    status: 'closing-soon',
    title: 'Closing soon',
    moment: 'Can I still make it?',
    label: 'Closing soon • Closes at 9:00 PM EST',
    note: 'The amber signal starts inside the 30-minute window.',
  },
  {
    status: 'closed',
    title: 'Closed',
    moment: 'When can I come?',
    label: 'Closed • Opens tomorrow at 9:00 AM EST',
    note: 'Lights off — the next opening appears when the schedule has one.',
  },
  {
    status: 'unlisted',
    title: 'Hours not listed yet',
    moment: 'Is it open? Nobody has said.',
    label: 'Hours not listed yet',
    note: 'No schedule behind the shelf yet — the lamp stays dim until the first hours are set.',
  },
];

const SHELF_TONE: Record<ShelfState, { board: string; item: string; lamp: string; itemOpacity: string }> = {
  'opening-soon': { board: 'bg-neutral-900', item: 'bg-blue-300', lamp: 'bg-blue-500', itemOpacity: 'opacity-60' },
  open: { board: 'bg-neutral-900', item: 'bg-emerald-400', lamp: 'bg-emerald-500', itemOpacity: 'opacity-100' },
  'closing-soon': { board: 'bg-neutral-900', item: 'bg-orange-400', lamp: 'bg-orange-500', itemOpacity: 'opacity-85' },
  closed: { board: 'bg-neutral-950', item: 'bg-neutral-700', lamp: 'bg-red-500', itemOpacity: 'opacity-45' },
  unlisted: { board: 'bg-neutral-900', item: 'bg-neutral-600', lamp: 'bg-neutral-400', itemOpacity: 'opacity-30' },
};

const SHELF_BARS = [16, 24, 20, 28, 18, 22, 14, 26];

function ShelfPanel({ state }: { state: ShelfState }) {
  const tone = SHELF_TONE[state];
  return (
    <div className={`relative overflow-hidden border-b-2 border-neutral-900 p-3 ${tone.board}`} aria-hidden="true">
      <div className="space-y-2">
        {[0, 1, 2].map((row) => (
          <div key={row} className="flex items-end gap-1 border-b-2 border-neutral-700 pb-1">
            {SHELF_BARS.map((height, index) => (
              <span
                key={index}
                className={`block flex-1 rounded-none ${tone.item} ${tone.itemOpacity}`}
                style={{ height: `${height}px` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ShelfAvailability() {
  return (
    <section aria-labelledby="shelf-availability-title" className="border-t-2 border-neutral-900 bg-neutral-50">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="max-w-3xl">
          <h2 id="shelf-availability-title" className="text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
            Your hours are a state, not a string
          </h2>
          <p className="mt-4 text-base leading-relaxed text-neutral-600 sm:text-lg">
            One schedule, computed in your configured timezone and projected into supported cards and
            storefronts — business status becomes shelf status, before a shopper clicks.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {SHELF_STATES.map((state) => {
            const tone = SHELF_TONE[state.status];
            const animation = STATUS_CONFIG[state.status].animation;
            return (
              <article key={state.status} className="flex flex-col border-2 border-neutral-900 bg-white">
                <div className="flex items-center justify-between gap-2 border-b-2 border-neutral-900 px-4 py-3">
                  <h3 className="text-sm font-bold text-neutral-900">{state.title}</h3>
                  <span
                    className={`vs-shelf-lamp inline-block h-2.5 w-2.5 shrink-0 rounded-full ${tone.lamp} ${animation}`}
                    aria-hidden="true"
                  />
                </div>
                <ShelfPanel state={state.status} />
                <div className="flex flex-1 flex-col p-4">
                  <HoursStatusBadge status={{ status: state.status, label: state.label }} size="sm" />
                  <p className="mt-3 text-sm font-semibold text-neutral-900">{state.moment}</p>
                  <p className="mt-1 text-xs leading-relaxed text-neutral-600">{state.note}</p>
                  <div className="mt-auto pt-4">
                    <p className="border-t border-neutral-200 pt-3 text-xs leading-relaxed text-neutral-600">
                      {state.label}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <p className="max-w-3xl text-xs leading-relaxed text-neutral-500">
            Illustrative states from the shared status engine. Supported surfaces show the state when
            status data is available; timing follows each surface&apos;s refresh.
          </p>
          <Link
            href="/features/hours"
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-blue-700 underline-offset-4 hover:underline"
          >
            See how hours work
          </Link>
        </div>
      </div>
    </section>
  );
}
