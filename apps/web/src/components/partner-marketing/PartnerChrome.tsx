'use client';

import type { ReactNode } from 'react';
import PublicChromeHeader, { chromeActionGhost, chromeActionPrimary } from '@/components/PublicChromeHeader';
import PublicFooter from '@/components/PublicFooter';
import { useUTM } from '@/hooks/useUTM';

const PARTNER_NAV = [
  { href: '/partner', label: 'Program', prefetch: false },
  { href: '/partner/pricing', label: 'Pricing', prefetch: false },
  { href: '/partner/certification', label: 'Certification', prefetch: false },
  { href: '/partner/white-label', label: 'White-Label', prefetch: false },
  { href: '/partner/faq', label: 'FAQ', prefetch: false },
  { href: '/features', label: 'For Merchants', prefetch: false },
];

/** Shared chrome for the public /partner/* marketing area (spec §3.3). */
export default function PartnerChrome({ children }: { children: ReactNode }) {
  const { withUTM } = useUTM();
  return (
    <div className="vs-partner-page min-h-screen flex flex-col">
      {/* served-CSS bundles the stylesheet stamp past sloplint's 4000-char read window; this carries the stamp on every /partner/* route */}
      <style>{'/* Hallmark · partner-marketing · hero: ledge · genre: modern-minimal */'}</style>
      <PublicChromeHeader
        navItems={PARTNER_NAV}
        surfaceLabel="Partners"
        actions={
          <div className="flex items-center gap-3">
            <a href="/auth/login" className={chromeActionGhost}>Sign In</a>
            <a href={withUTM('/auth/signup?package=partner_certified&utm_content=partner_chrome')} className={chromeActionPrimary}>Start Free Certification</a>
          </div>
        }
      />
      <main className="flex-1">{children}</main>
      <PublicFooter />
    </div>
  );
}
