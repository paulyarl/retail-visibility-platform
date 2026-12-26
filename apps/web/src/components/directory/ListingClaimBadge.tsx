'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { platformSettingsService } from '@/services/PlatformSettingsSingletonService';

/**
 * Platform flag (platform_feature_flags_list) gating the "Unclaimed" badge
 * on store cards. Off/absent = silenced — admin opt-in from
 * /settings/admin/directory/display. The Claimed badge is unaffected.
 */
export const UNCLAIMED_BADGE_FLAG = 'directory_show_unclaimed_badge';

/**
 * ListingClaimBadge — claim-state chip for store cards, mirroring the
 * place-entry hero badge. Unclaimed presence seeds read "Unclaimed" with an
 * amber dot; claimed tenants read "Claimed" with a check. Claim state comes
 * from `isClaimed` (tenants.org_standing_mode) when the API provides it,
 * falling back to the listingOrigin heuristic (`directory_seed` = unclaimed).
 */
export default function ListingClaimBadge({
  listingOrigin,
  isClaimed,
  className = '',
}: {
  listingOrigin?: string | null;
  /** Canonical claim state from tenants.org_standing_mode — when the API
   *  provides it, it wins over the listingOrigin heuristic (non-seed
   *  origins like public_suggestion/owner_submitted are still unclaimed). */
  isClaimed?: boolean;
  className?: string;
}) {
  const claimed = isClaimed ?? listingOrigin !== 'directory_seed';
  const [unclaimedVisible, setUnclaimedVisible] = useState(false);

  useEffect(() => {
    if (claimed) return;
    let cancelled = false;
    platformSettingsService
      .getPlatformFlag(UNCLAIMED_BADGE_FLAG)
      .then((flag) => {
        if (!cancelled) setUnclaimedVisible(flag?.enabled === true);
      });
    return () => {
      cancelled = true;
    };
  }, [claimed]);

  if (claimed) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/20 dark:text-green-300 dark:border-green-800 ${className}`}
      >
        <ShieldCheck className="w-3 h-3" aria-hidden="true" />
        Claimed
      </span>
    );
  }

  if (!unclaimedVisible) return null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800 ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
      Unclaimed
    </span>
  );
}
