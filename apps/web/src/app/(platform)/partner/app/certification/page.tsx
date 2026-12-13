import type { Metadata } from 'next';
import PartnerCertificationClient from '@/components/partner/PartnerCertificationClient';

export const metadata: Metadata = { title: 'Certification - Partner Portal' };

export default function PartnerCertificationPage() {
  return <PartnerCertificationClient />;
}
