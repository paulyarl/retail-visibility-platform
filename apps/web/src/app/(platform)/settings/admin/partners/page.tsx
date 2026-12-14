import PartnersRosterClient from '@/components/partners/PartnersRosterClient';

export const dynamic = 'force-dynamic';

export default function AdminPartnersPage() {
  return (
    <PartnersRosterClient
      title="Partners"
      description="External platform relations — organizations stamped with a partner kind (agencies, and any future partner types). Click a row for client management."
    />
  );
}
