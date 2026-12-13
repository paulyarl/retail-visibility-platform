import type { Metadata } from 'next';
import PartnerPricingClient from './PartnerPricingClient';

export const metadata: Metadata = {
  title: 'Partner Pricing - VisibleShelf',
  description: 'Wholesale rates, revenue share, and monthly ledgered billing for agency partners.',
};

export default function PartnerPricingPage() {
  return <PartnerPricingClient />;
}
