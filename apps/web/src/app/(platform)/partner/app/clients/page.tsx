import type { Metadata } from 'next';
import PartnerClientsClient from '@/components/partner/PartnerClientsClient';

export const metadata: Metadata = { title: 'Clients - Partner Portal' };

export default function PartnerClientsPage() {
  return <PartnerClientsClient />;
}
