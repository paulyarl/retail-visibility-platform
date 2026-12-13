import type { Metadata } from 'next';
import PartnerCoMarketingClient from '@/components/partner/PartnerCoMarketingClient';

export const metadata: Metadata = { title: 'Co-Marketing - Partner Portal' };

export default function PartnerCoMarketingPage() {
  return <PartnerCoMarketingClient />;
}
