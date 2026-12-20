import type { Metadata } from 'next';
import PartnerPricingClient from './PartnerPricingClient';

export const metadata: Metadata = {
  title: 'Partner Pricing - VisibleShelf',
  description:
    'Wholesale client packages at about 60% of list. Set your own retail and keep the margin, or earn 20–30% recurring revenue on clients we bill.',
};

export default function PartnerPricingPage() {
  return <PartnerPricingClient />;
}
