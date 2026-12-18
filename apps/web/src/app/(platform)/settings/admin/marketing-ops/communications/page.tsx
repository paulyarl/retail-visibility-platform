import MarketingOpsPageShell from '@/components/marketing-ops/MarketingOpsPageShell';
import ProspectCommunicationsClient from './ProspectCommunicationsClient';

interface PageProps {
  // ?prospect=<queueEntryId> prefills the selector on load (the openers /
  // follow-ups deep-link pattern). ?compose=1 auto-opens the Composer drawer.
  searchParams: Promise<{ prospect?: string; compose?: string }>;
}

export default async function ProspectCommunicationsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  return (
    <MarketingOpsPageShell
      title="Prospect Communications"
      subtitle="Full communication history for a prospect — pre-campaign touches through campaign outreach"
      breadcrumbs={[
        { label: 'Settings', href: '/settings' },
        { label: 'Admin' },
        { label: 'Marketing Ops', href: '/settings/admin/marketing-ops' },
        { label: 'Prospect Communications' },
      ]}
    >
      <ProspectCommunicationsClient
        initialProspectId={params.prospect}
        initialCompose={params.compose === '1' || params.compose === 'true'}
      />
    </MarketingOpsPageShell>
  );
}
