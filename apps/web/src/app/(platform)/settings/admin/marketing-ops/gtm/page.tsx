import MarketingOpsPageShell from '@/components/marketing-ops/MarketingOpsPageShell';
import GtmProspectsClient from './GtmProspectsClient';

export default function GtmProspectsPage() {
  return (
    <MarketingOpsPageShell
      title="GTM Prospect Dashboard"
      subtitle="Prospect-level operational worklist — windowed outreach, inbound replies, claim funnel and engagement"
      breadcrumbs={[
        { label: 'Settings', href: '/settings' },
        { label: 'Admin' },
        { label: 'Marketing Ops', href: '/settings/admin/marketing-ops' },
        { label: 'GTM Prospects' },
      ]}
    >
      <GtmProspectsClient />
    </MarketingOpsPageShell>
  );
}
