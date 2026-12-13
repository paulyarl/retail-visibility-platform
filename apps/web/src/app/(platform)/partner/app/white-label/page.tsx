import type { Metadata } from 'next';
import PartnerWhiteLabelClient from '@/components/partner/PartnerWhiteLabelClient';

export const metadata: Metadata = { title: 'White-Label - Partner Portal' };

export default function PartnerWhiteLabelPage() {
  return <PartnerWhiteLabelClient />;
}
