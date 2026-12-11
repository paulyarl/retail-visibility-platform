import FeaturesPageClient from './FeaturesPageClient';
import type { PublicMatrix } from '@/components/features/decision-matrix/DecisionMatrixGrid';

// Server-shell page: a 'use client' page leaf under a nested layout fails to
// resolve through Next 16.5.0's segment-cache navigation path
// (navigateToUnknownRoute → .catch(() => state) — silent NoOp; see
// vercel/next.js#97807, #98066). /features was the only nav target with that
// shape; siblings are server pages and navigate fine. Keep this a server
// component — the interactive body lives in FeaturesPageClient.

async function getMatrix(): Promise<PublicMatrix | null> {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/public/decision-matrix`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.matrix ?? null;
  } catch {
    return null;
  }
}

export default async function FeaturesPage() {
  const matrix = await getMatrix();
  return <FeaturesPageClient matrix={matrix} />;
}
