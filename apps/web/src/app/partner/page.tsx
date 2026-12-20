import type { Metadata } from 'next';
import PartnerPageClient from './PartnerPageClient';

export const metadata: Metadata = {
  title: 'Agency Partner Program - VisibleShelf',
  description:
    'Wholesale client packages you resell at your own price — keep the margin, or earn 20–30% recurring revenue on clients we bill. Free 9-hour certification for agencies.',
};

export default function PartnerPage() {
  return <PartnerPageClient />;
}
