import type { Metadata } from 'next';
import PartnerApiKeysClient from '@/components/partner/PartnerApiKeysClient';
import PartnerWebhooksClient from '@/components/partner/PartnerWebhooksClient';

export const metadata: Metadata = { title: 'Integrations - Partner Portal' };

export default function PartnerIntegrationsPage() {
  return (
    <div className="space-y-4">
      <PartnerApiKeysClient />
      <PartnerWebhooksClient />
    </div>
  );
}
