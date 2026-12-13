import type { Metadata } from 'next';
import AgencyClient from './AgencyClient';

export const metadata: Metadata = { title: 'Agency Management - Settings' };

export default function AgencySettingsPage() {
  return <AgencyClient />;
}
