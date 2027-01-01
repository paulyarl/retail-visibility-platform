'use client';

/**
 * MerchantProofSection — fetches published proof rows and renders the
 * "What merchants say" section when real merchant_proof_list rows exist
 * (D6). When none are published the beat still renders, pointing at the
 * live demo storefront so the journey keeps a proof step.
 */
import { useEffect, useState } from 'react';
import MerchantProofStrip, { type MerchantProof } from './MerchantProofStrip';
import { DEMO_STOREFRONT_URL } from '@/lib/demo-tenant';
import { trackBehaviorClient } from '@/utils/behaviorTracking';

export default function MerchantProofSection({
  heading = 'What merchants say',
}: {
  heading?: string;
}) {
  const [proofs, setProofs] = useState<MerchantProof[]>([]);
  const [loaded, setLoaded] = useState(false);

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
      .catch(() => setProofs([]))
      .finally(() => setLoaded(true));
  }, []);

  if (proofs.length === 0) {
    if (!loaded) return null;
    return (
      <section className="py-16 bg-white border-t-2 border-neutral-900" aria-labelledby="merchant-proof-title">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 id="merchant-proof-title" className="text-3xl font-bold text-neutral-900 mb-4">
            See a real store
          </h2>
          <p className="text-base sm:text-lg text-neutral-600 max-w-2xl mb-6">
            No merchant quotes are published yet. The demo storefront is a live shop on
            VisibleShelf, so you can see what a listing looks like before you claim yours.
          </p>
          <a
            href={DEMO_STOREFRONT_URL}
            onClick={() =>
              trackBehaviorClient({
                entityType: 'platform',
                entityId: 'home_proof_demo',
                entityName: 'See a live storefront (proof beat)',
                pageType: 'platform_home',
              })
            }
            className="inline-flex items-center gap-2 border-2 border-neutral-900 bg-white px-5 py-3 text-sm font-semibold text-neutral-900 hover:bg-neutral-50"
          >
            See a live storefront
          </a>
        </div>
      </section>
    );
  }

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
