import type { Metadata } from 'next';
import ConsentClient from './ConsentClient';

export const metadata: Metadata = {
  title: 'Agency Authorization Request - VisibleShelf',
  description: 'Review and authorize an agency partner to manage your business on VisibleShelf.',
};

export default function PartnerConsentPage() {
  return <ConsentClient />;
}
