'use client';

import PublicChromeHeader from '@/components/PublicChromeHeader';
import { usePlatformUrl } from '@/components/storefront/StorefrontUrlContext';

/**
 * PlaceHeader — place-surface subchrome. The shared public slab owns the
 * visual system; this adapter preserves place/directory routing and tenant-host
 * platform URL behavior.
 */
export default function PlaceHeader() {
  const platformUrl = usePlatformUrl();

  return (
    <PublicChromeHeader
      surface="place"
      surfaceLabel="Directory"
      brandHref={platformUrl('/place')}
      showActions={false}
      navItems={[
        { href: '/', label: 'Home' },
        { href: platformUrl('/place'), label: 'Directory' },
      ]}
    />
  );
}
