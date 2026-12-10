'use client';

import PublicChromeHeader from '@/components/PublicChromeHeader';
import { usePlatformUrl } from '@/components/storefront/StorefrontUrlContext';

/**
 * DirectoryHeader — claimed-directory surface subchrome. The shared public
 * slab owns the visual system; this adapter preserves directory routing and
 * tenant-host platform URL behavior.
 */
export default function DirectoryHeader() {
  const platformUrl = usePlatformUrl();

  return (
    <PublicChromeHeader
      surface="directory"
      surfaceLabel="Business Directory"
      brandHref={platformUrl('/directory')}
      showActions={false}
      navItems={[
        { href: platformUrl('/directory'), label: 'Browse All' },
        { href: '/', label: 'Home' },
      ]}
    />
  );
}
