import { SURFACE_POLICY_DISCLAIMER } from '@/lib/policy-copy';

/**
 * §3.3 Layer 1 — the shared legal footnote attached to every Google-surface
 * marketing claim marked with `*`. One component so the line and its muted
 * styling cannot drift between pages; pass className for the surface's tone
 * (e.g. `text-white/40` on dark heroes).
 */
export function SurfacePolicyFootnote({ className = 'text-neutral-400' }: { className?: string }) {
  return (
    <p className={`text-[11px] leading-snug ${className}`}>
      {SURFACE_POLICY_DISCLAIMER}
    </p>
  );
}

export default SurfacePolicyFootnote;
