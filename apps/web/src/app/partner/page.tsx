import type { Metadata } from 'next';
import PartnerPageClient from './PartnerPageClient';

export const metadata: Metadata = {
  title: 'Agency Partner Program - VisibleShelf',
  description: 'Wholesale pricing, per-client feature grants, consent records, and ledgered monthly billing for agencies managing local merchant visibility.',
};

export default function PartnerPage() {
  return <PartnerPageClient />;
}
