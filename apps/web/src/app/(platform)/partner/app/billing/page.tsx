import type { Metadata } from 'next';
import PartnerBillingClient from '@/components/partner/PartnerBillingClient';

export const metadata: Metadata = { title: 'Billing - Partner Portal' };

export default function PartnerBillingPage() {
  return <PartnerBillingClient />;
}
