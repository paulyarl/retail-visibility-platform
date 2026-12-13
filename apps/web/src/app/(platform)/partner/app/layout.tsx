import React from 'react';
import type { Metadata } from 'next';
import PartnerPortalShell from '@/components/partner/PartnerPortalShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Partner Portal - VisibleShelf',
  description: 'Agency partner portal — client roster, billing, and certification.',
};

export default function PartnerAppLayout({ children }: { children: React.ReactNode }) {
  return <PartnerPortalShell>{children}</PartnerPortalShell>;
}
