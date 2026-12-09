import { Metadata } from 'next';
import { platformOrigin } from '@/lib/storefront-routing';
import AboutDirectoryClient from './AboutDirectoryClient';

export const metadata: Metadata = {
  title: 'How It Works | Store Directory',
  description: 'Learn how listings start from public business information and improve as owners claim, correct, and enrich them.',
  alternates: { canonical: `${platformOrigin()}/directory/about` },
};


export default function AboutDirectoryPage() {
  return <AboutDirectoryClient />;
}
