/**
 * DecisionMatrixSection — shell for the public decision matrix (Slice 6.6).
 * Receives the published/contract-fallback matrix snapshot fetched by the
 * server page (this component must stay synchronous: it is imported into the
 * client island, and an async component inside a client boundary never
 * resolves — hydration stalls and every sibling motion element stays at
 * opacity 0). Renders nothing on empty data — pricing must never break.
 */

import DecisionMatrixGrid, { type PublicMatrix } from './DecisionMatrixGrid';

export default function DecisionMatrixSection({ matrix }: { matrix: PublicMatrix | null }) {
  if (!matrix || !matrix.surfaces?.length || !matrix.modes?.length) return null;

  return (
    <section id="decision-matrix" className="border-b-2 border-neutral-900 bg-white py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-balance text-3xl font-bold tracking-tight text-neutral-900 sm:text-4xl">
            Choose your surface. Choose how you pay.
          </h2>
          <p className="mt-3 text-neutral-600">
            Visibility is a set of surfaces, not a single package. Start free, buy a bounded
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
