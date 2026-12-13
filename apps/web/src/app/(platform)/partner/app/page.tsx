import type { Metadata } from 'next';
import PartnerOverviewClient from '@/components/partner/PartnerOverviewClient';

export const metadata: Metadata = { title: 'Partner Portal - VisibleShelf' };

export default function PartnerAppPage() {
  return <PartnerOverviewClient />;
}
