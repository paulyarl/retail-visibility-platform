import PartnersRosterClient from '@/components/partners/PartnersRosterClient';

export const dynamic = 'force-dynamic';

export default function AdminAgenciesPage() {
  return (
    <PartnersRosterClient
      fixedType="agency"
      title="Agencies"
      description="Agency partners — the agencies roster of the partner program (client tenants, consent, and pending invitations). Click a row for client management."
    />
  );
}
