import type { Metadata } from 'next';
import { PinterestLandingPage } from '@/components/marketing/PinterestLandingPage';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://visibleshelf.com';
const heroImage =
  'https://placehold.co/1200x1800/e60023/ffffff?text=Deposits';
const title = 'Take Deposits Online for Local Retailers | VisibleShelf';
const description =
  'Collect deposits online, reserve items, and let customers pay the balance in-store. Reduce no-shows and drive foot traffic.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title,
  description,
  openGraph: {
    title,
    description,
    images: [
      {
        url: heroImage,
        width: 1200,
        height: 1800,
        alt: title,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [heroImage],
  },
};

export default function DepositCommercePage() {
  return (
    <PinterestLandingPage
      title={title}
      headline="Take deposits online and sell in-store without the risk"
      subheadline="Reserve products with a partial deposit, then let shoppers complete the purchase when they pick up."
      description={description}
      features={[
        'Deposit or pay in full',
        'Built-in pickup scheduling and counter workflow',
        'Inventory holds until the balance is collected',
        'See which deposits turn into pickups',
      ]}
      primaryCtaLabel="Start taking deposits"
      primaryCtaHref="/auth/signup?ref=pinterest&utm_content=solutions_deposit_commerce"
      secondaryCtaLabel="See how it works"
      secondaryCtaHref="/features?ref=pinterest"
      heroImage={heroImage}
    />
  );
}
