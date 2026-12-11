import FeaturesPageClient from './FeaturesPageClient';

// Server-shell page: a 'use client' page leaf under a nested layout fails to
// resolve through Next 16.5.0's segment-cache navigation path
// (navigateToUnknownRoute → .catch(() => state) — silent NoOp; see
// vercel/next.js#97807, #98066). /features was the only nav target with that
// shape; siblings are server pages and navigate fine. Keep this a server
// component — the interactive body lives in FeaturesPageClient.
export default function FeaturesPage() {
  return <FeaturesPageClient />;
}
