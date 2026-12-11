'use client';

/**
 * TrialTermsCard — the D8 trial terms, stated plainly wherever a
 * "Start free trial" CTA appears: 14 days, no card, of the package you
 * chose; when it ends you keep Get Found — free, always.
 */
import { CalendarCheck, CreditCard, ArrowDownToLine } from 'lucide-react';

interface TrialTermsCardProps {
  className?: string;
}

const TERMS = [
  {
    icon: CalendarCheck,
    title: '14-day free trial',
    body: 'Of the package you pick — the real thing, not a demo mode.',
  },
  {
    icon: CreditCard,
    title: 'No card required',
    body: 'We never ask for payment details to start a trial.',
  },
  {
    icon: ArrowDownToLine,
    title: 'Ends as Get Found',
    body: 'When the trial ends you keep your free listing — free. No cost, always.',
  },
] as const;

export default function TrialTermsCard({ className = '' }: TrialTermsCardProps) {
  return (
    <section
      className={`rounded-2xl border border-teal-200 bg-teal-50/60 p-5 ${className}`}
      aria-label="Trial terms"
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {TERMS.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex items-start gap-3">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
              <p className="mt-0.5 text-xs leading-snug text-slate-600">{body}</p>
            </div>
          </div>
        ))}
      </div>
      <img
        src="/images/marketing/illustrations/ill-05-trial-state.svg"
        alt="Trial flow: an active trial either upgrades to a paid package or settles into the free read-only listing; export always stays available"
        className="mx-auto mt-5 w-full max-w-md"
      />
    </section>
  );
}
