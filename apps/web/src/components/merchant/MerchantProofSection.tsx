'use client';

/**
 * MerchantProofSection — fetches published proof rows and renders the
 * "What merchants say" section only when real merchant_proof_list rows
 * exist (D6). Safe to drop into any marketing page — silent when empty.
 */
import { useEffect, useState } from 'react';
import MerchantProofStrip, { type MerchantProof } from './MerchantProofStrip';

export default function MerchantProofSection({
  heading = 'What merchants say',
}: {
  heading?: string;
}) {
  const [proofs, setProofs] = useState<MerchantProof[]>([]);

  useEffect(() => {
    fetch('/api/public/merchant-proof?limit=6')
      .then((r) => (r.ok ? r.json() : { proofs: [] }))
      .then((d) => {
        const rows: MerchantProof[] = Array.isArray(d?.proofs) ? d.proofs : [];
        // Composites are templated fill-in — drop them the moment a real
        // published row exists (migration 399 / operator override of D6).
        const real = rows.filter((p) => !p.is_composite);
        setProofs(real.length > 0 ? real : rows);
      })
      .catch(() => setProofs([]));
  }, []);

  if (proofs.length === 0) return null;

  const allComposite = proofs.every((p) => p.is_composite);

  return (
    <section className="py-16 bg-white border-t-2 border-neutral-900" aria-labelledby="merchant-proof-title">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 id="merchant-proof-title" className="text-3xl font-bold text-neutral-900 mb-8">
          {allComposite ? 'What early stores get' : heading}
        </h2>
        <MerchantProofStrip proofs={proofs} />
      </div>
    </section>
  );
}
