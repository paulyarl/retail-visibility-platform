/**
 * DecisionMatrixSection — server wrapper for the public decision matrix
 * (Slice 6.6). Fetches /api/public/decision-matrix (published release or
 * contract-derived fallback) and renders the interactive grid. On fetch
 * failure the section renders nothing — pricing must never break.
 */

import DecisionMatrixGrid, { type PublicMatrix } from './DecisionMatrixGrid';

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

export default async function DecisionMatrixSection() {
  const matrix = await getMatrix();
  if (!matrix || !matrix.surfaces?.length || !matrix.modes?.length) return null;

  return (
    <section id="decision-matrix" className="border-b-2 border-neutral-900 bg-white py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
            Choose your surface. Choose how you pay.
          </h2>
          <p className="mt-3 text-neutral-600">
            Visibility is a set of surfaces, not a single plan. Start free, buy a bounded
            setup once, or subscribe to continuously maintained visibility.
          </p>
        </div>
        <div className="mt-10">
          <DecisionMatrixGrid matrix={matrix} />
        </div>
      </div>
    </section>
  );
}
