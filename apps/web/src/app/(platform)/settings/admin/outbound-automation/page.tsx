'use client';

import PageHeader, { Icons } from '@/components/PageHeader';
import { Spinner } from '@/components/ui';
import { useAccessControl, AccessPresets } from '@/lib/auth/useAccessControl';
import AccessDenied from '@/components/AccessDenied';
import OutboundAutomationPanel from '@/components/admin/OutboundAutomationPanel';

export default function OutboundAutomationPage() {
  const { hasAccess, loading: accessLoading } = useAccessControl(
    null,
    AccessPresets.PLATFORM_ADMIN_ONLY
  );

  if (accessLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!hasAccess) {
    return (
      <AccessDenied
        title="Platform Admin Access Required"
        message="Only platform administrators can manage outbound automation senders."
        backLink={{ href: '/settings/admin', label: 'Back to Admin Settings' }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <PageHeader
        title="Outbound Automation"
        description="Inventory of automated outgoing messages — triggers, enable gates, review stamps, and draft/test inspection before a sender is left live."
        icon={Icons.Bell}
        backLink={{ href: '/settings/admin', label: 'Back to Admin Settings' }}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <OutboundAutomationPanel />
      </div>
    </div>
  );
}
