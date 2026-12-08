import { Metadata } from 'next';
import { platformOrigin } from '@/lib/storefront-routing';
import PlaceAboutClient from './PlaceAboutClient';

export const metadata: Metadata = {
  // The root layout appends "| VisibleShelf" via title.template — never bake
  // the brand into a page title or it renders twice.
  title: 'Make your physical shelves visible',
  description:
    'Claim your free store listing to manage categories, product lines, store features, and your public description — then put inventory in front of nearby shoppers. Zero delivery logistics, zero commissions.',
  alternates: { canonical: `${platformOrigin()}/place/about` },
};

export default function PlaceAboutPage() {
  return <PlaceAboutClient />;
}
