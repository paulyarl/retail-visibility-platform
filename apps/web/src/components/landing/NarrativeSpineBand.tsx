/**
 * Narrative spine band — the six-stage visibility model as one compact
 * specification rail (parent spec §7.1 slot 2, matrix §2).
 *
 * Static markup on purpose: this renders in the server HTML for signed-out
 * visitors and again inside the stale-cookie fallback in PlatformHomeClient,
 * so it must not depend on framer-motion or client providers.
 */

const STAGES = [
  'Found',
  'Claimed',
  'Connected',
  'Visible',
  'Chosen',
  'Measured',
] as const;

export function NarrativeSpineBand() {
  return (
    <section
      aria-label="The VisibleShelf visibility loop"
      className="border-y-2 border-neutral-900 bg-white"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
        <p className="text-lg sm:text-xl md:text-2xl font-bold text-neutral-900 leading-snug mb-6">
          Found from public evidence. Claimed by you. Connected to your real
          inventory. Visible where nearby shoppers search. Chosen at your
          counter. Measured as demand.
        </p>
        <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px bg-neutral-900 border-2 border-neutral-900 mb-6">
          {STAGES.map((stage, i) => (
            <li
              key={stage}
              className="flex items-baseline gap-2 px-3 py-2.5 bg-neutral-50"
            >
              <span className="font-mono text-xs text-neutral-500">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span className="text-sm font-semibold text-neutral-900">
                {stage}
              </span>
            </li>
          ))}
        </ol>
        <p className="text-base sm:text-lg text-neutral-600 leading-relaxed max-w-2xl">
          Your shelf already has a public trail. VisibleShelf assembles public
          business information into a listing you can claim. Verify the
          details, connect your catalog once, and choose where real products
          appear: in the directory, on Google, on a hosted storefront, or on
          your own address. When shoppers act, the visibility loop should help
          you understand what discovery is producing.
        </p>
      </div>
    </section>
  );
}

export default NarrativeSpineBand;
