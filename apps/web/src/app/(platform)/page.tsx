import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { LandingHero } from '@/components/landing/LandingHero';
import { NarrativeSpineBand } from '@/components/landing/NarrativeSpineBand';
import { platformOrigin } from '@/lib/storefront-routing';
import PlatformSummaryBand from './PlatformSummaryBand';
import PlatformHomeClient from './PlatformHomeClient';
import ServiceLayerStrip from '@/components/merchant/ServiceLayerStrip';
import MerchantProofSection from '@/components/merchant/MerchantProofSection';
import ShelfAvailability from '@/components/landing/ShelfAvailability';

export const metadata: Metadata = {
  // Self-canonical — the apex is the canonical host (www 301s here), so any
  // ?utm/tracked variant consolidates instead of reporting as a duplicate.
  alternates: { canonical: `${platformOrigin()}/` },
};

/**
 * Platform root — server component.
 *
 * The hero (H1, subcopy, CTAs) and the executive summary band are rendered on
 * the server, so they are in the initial HTML for crawlers and link
 * unfurlers instead of the spinner the client used to ship. The interactive
 * remainder — Mantine cards, platform stats, showcase, dashboard — stays in
 * `PlatformHomeClient` behind its mount gate, because Mantine cannot render
 * without its provider during SSR.
 *
 * The intro is skipped when an auth cookie is present so a signed-in user
 * lands on the dashboard without a marketing flash. The cookie is only a
 * hint: if it is stale, the client sees `!isAuthenticated` and renders the
 * intro itself after mount (`introRendered` tells it whether to).
 */

const AUTH_COOKIE_PREFIXES = ['auth0', 'appSession'];

async function hasAuthSession(): Promise<boolean> {
  const store = await cookies();
  return store
    .getAll()
    .some(({ name }) => AUTH_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix)));
}

/** Best-effort: the hero's trust strip. Absent count simply hides the line. */
async function getBusinessCount(): Promise<number | undefined> {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_BASE_URL ||
    process.env.API_URL;
  if (!base) return undefined;

  try {
    const res = await fetch(`${base.replace(/\/+$/, '')}/api/public/platform/stats`, {
      next: { revalidate: 300 },
    });
    if (!res.ok) return undefined;
    const body = await res.json();
    const stats = body?.data ?? body;
    const count = stats?.activeRetailers ?? stats?.activeTenants ?? stats?.totalTenants;
    return typeof count === 'number' && count > 0 ? count : undefined;
  } catch {
    return undefined;
  }
}

export default async function PlatformHomePage() {
  const [signedIn, businessCount] = await Promise.all([hasAuthSession(), getBusinessCount()]);

  return (
    <>
      {!signedIn && (
        <div className="vs-home-public">
          <LandingHero businessCount={businessCount} />
          <PlatformSummaryBand />
          <NarrativeSpineBand />
          {/* Capability layers + real-merchant proof (merchant-comm pivot §11;
              proof renders only when published merchant_proof_list rows exist).
              The neutral band + extra breathing room is the pattern interrupt:
              the step band above ends on a hard black rule and moves on its
              own, so this section sits on a quiet background and stays still
              (cards expand on click only) until the merchant asks. */}
          <section className="bg-neutral-50 border-t-2 border-neutral-900">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
              <ServiceLayerStrip showStatusExamples />
            </div>
          </section>
          <MerchantProofSection />
          {/* Time dimension — the hours state projected onto the shelf after the
              layers and proof, per docs/HOURS_DISPLAY_MANAGEMENT_PAINPOINT_SPEC.md. */}
          <ShelfAvailability />
        </div>
      )}
      <PlatformHomeClient introRendered={!signedIn} />
    </>
  );
}
