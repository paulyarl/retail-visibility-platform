import MarketingOpsPageShell from '@/components/marketing-ops/MarketingOpsPageShell';
import SignalInventoryClient from './SignalInventoryClient';

export default function SignalInventoryPage() {
  return (
    <MarketingOpsPageShell
      title="Signal Inventory"
      subtitle="Running inventory of detected audit signals — captured automatically at audit import"
      breadcrumbs={[
        { label: 'Settings', href: '/settings' },
        { label: 'Admin' },
        { label: 'Marketing Ops', href: '/settings/admin/marketing-ops' },
        { label: 'Signal Inventory' },
      ]}
    >
      <SignalInventoryClient />
    </MarketingOpsPageShell>
  );
}
