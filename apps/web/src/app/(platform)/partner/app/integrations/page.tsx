import type { Metadata } from 'next';
import PartnerWebhooksClient from '@/components/partner/PartnerWebhooksClient';

export const metadata: Metadata = { title: 'Integrations - Partner Portal' };

export default function PartnerIntegrationsPage() {
  return <PartnerWebhooksClient />;
}
