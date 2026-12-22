import ProspectQueuePage from '@/app/(platform)/settings/admin/marketing-ops/queue/page';
import SetTenantId from '@/components/client/SetTenantId';

export default async function TenantScopedProspectQueue({
  params,
  searchParams,
}: {
  params: Promise<{ tenantId: string }>;
  searchParams: Promise<{ prospect?: string }>;
}) {
  const { tenantId } = await params;
  return (
    <>
      {tenantId ? <SetTenantId tenantId={tenantId} /> : null}
      <ProspectQueuePage searchParams={searchParams} />
    </>
  );
}
