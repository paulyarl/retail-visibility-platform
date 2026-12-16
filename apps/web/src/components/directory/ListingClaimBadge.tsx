import { ShieldCheck } from 'lucide-react';

/**
 * ListingClaimBadge — claim-state chip for store cards, mirroring the
 * place-entry hero badge. `directory_seed` listings (unclaimed presence
 * seeds) read "Unclaimed" with an amber dot; every other listing is a
 * claimed tenant and reads "Claimed" with a check.
 */
export default function ListingClaimBadge({
  listingOrigin,
  className = '',
}: {
  listingOrigin?: string | null;
  className?: string;
}) {
  const claimed = listingOrigin !== 'directory_seed';
  return claimed ? (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/20 dark:text-green-300 dark:border-green-800 ${className}`}
    >
      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
      Claimed
    </span>
  ) : (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
      Unclaimed
    </span>
  );
}
