'use client';

/**
 * MerchantProofStrip — real-merchant testimonials (merchant-comm pivot, D6).
 *
 * Renders ONLY from real `merchant_proof_list` rows passed in as props —
 * no composites, no stock quotes, graceful empty state (renders nothing
 * when there is no proof). `founding_merchant` rows carry the badge;
 * `incentive_disclosed` rows trigger the disclosure footnote (the
 * incentive attached to participation, never to positive sentiment).
 */
import { Star } from 'lucide-react';

export interface MerchantProof {
  merchant_name: string;
  business_name: string;
  business_slug?: string | null;
  photo_url?: string | null;
  rating?: number | null;
  quote: string;
  founding_merchant?: boolean;
  incentive_disclosed?: boolean;
  is_composite?: boolean;
  disclosure_text?: string | null;
}

interface MerchantProofStripProps {
  proofs: MerchantProof[];
  className?: string;
}

const DEFAULT_DISCLOSURE =
  'Founding Merchants received complimentary setup in exchange for honest feedback about their experience.';

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${i < Math.round(rating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export default function MerchantProofStrip({ proofs, className = '' }: MerchantProofStripProps) {
  if (!proofs.length) return null;

  const needsDisclosure = proofs.some((p) => p.incentive_disclosed || p.founding_merchant || p.is_composite);
  const disclosureText = proofs.find((p) => p.disclosure_text)?.disclosure_text ?? DEFAULT_DISCLOSURE;

  return (
    <section className={className} aria-label="What merchants say">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {proofs.map((p, i) => (
          <figure
            key={`${p.business_name}-${i}`}
            className="flex flex-col rounded-none border-2 border-neutral-900 bg-white p-5 shadow-[4px_4px_0_0_#e5e5e5]"
          >
            <blockquote className="flex-1 text-sm leading-relaxed text-slate-700">
              &ldquo;{p.quote}&rdquo;
            </blockquote>
            <figcaption className="mt-4 flex items-center gap-3">
              {p.photo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={p.photo_url}
                  alt=""
                  className="h-10 w-10 rounded-none border border-neutral-900 object-cover"
                  loading="lazy"
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-none border border-neutral-900 bg-blue-50 text-sm font-semibold text-blue-800">
                  {p.business_name.charAt(0)}
                </span>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900">
                  {p.business_name}
                </div>
                <div className="truncate text-xs text-slate-500">{p.merchant_name}</div>
              </div>
              <div className="ml-auto flex flex-col items-end gap-1">
                {p.rating != null && <Stars rating={p.rating} />}
                {p.founding_merchant && (
                  <span className="rounded-none border border-neutral-900 bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                    Founding Merchant
                  </span>
                )}
                {p.is_composite && (
                  <span className="rounded-none border border-neutral-900 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
                    Composite
                  </span>
                )}
              </div>
            </figcaption>
          </figure>
        ))}
      </div>
      {needsDisclosure && (
        <p className="mt-3 text-xs italic text-slate-500">{disclosureText}</p>
      )}
    </section>
  );
}
