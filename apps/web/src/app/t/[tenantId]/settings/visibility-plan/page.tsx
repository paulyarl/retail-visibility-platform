import { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { TenantGuard } from '@/components/tenant/TenantGuard';
import VisibilityPlanSettingsClient from './VisibilityPlanSettingsClient';

export const metadata: Metadata = {
  title: 'Visibility Plan - Store Settings',
  description: 'Declare your visibility goals, constraints, and buying preferences',
};

interface PageProps {
  params: Promise<{ tenantId: string }>;
}

export default async function VisibilityPlanSettingsPage({ params }: PageProps) {
  const { tenantId } = await params;

  if (!tenantId) {
    redirect('/');
  }

  return (
    <TenantGuard tenantId={tenantId}>
      <VisibilityPlanSettingsClient tenantId={tenantId} />
    </TenantGuard>
  );
}
