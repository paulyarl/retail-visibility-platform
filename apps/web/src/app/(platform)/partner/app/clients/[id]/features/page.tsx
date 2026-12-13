import type { Metadata } from 'next';
import PartnerClientFeaturesClient from '@/components/partner/PartnerClientFeaturesClient';

export const metadata: Metadata = { title: 'Client Features - Partner Portal' };

export default function PartnerClientFeaturesPage() {
  return <PartnerClientFeaturesClient />;
}
