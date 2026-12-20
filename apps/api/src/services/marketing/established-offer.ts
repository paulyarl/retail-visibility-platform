/**
 * Get Established (one-time designed website) offer — shared by the letter
 * packet and the postcard mailer.
 *
 * Eligibility is audit-confirmed: the engagement brief must carry a client-safe
 * website-domain pain (not inferred / not verify_with_owner) or a
 * high/medium-confidence hosted_storefront / custom_domain capability fit.
 * Pricing always comes from bsaas_catalog, never a literal.
 */
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { classifyDomain } from '../engagement-brief/brief-assembler';
import { applyArchetypeOverlay, loadBriefSpine } from '../engagement-brief/brief-spine';

export interface EstablishedOffer {
  name: string;
  priceLabel: string;
  siteCareLabel: string | null;
  blurb: string;
}

export interface EstablishedCatalogRow {
  feature_key: string;
  price_cents: number;
  billing_cycle: string | null;
  is_active: boolean;
  is_private: boolean;
}

export const ESTABLISHED_BLURB =
  'A designed website, set up once — your hours, photos, and story on one page. No catalog, no checkout, no subscription.';

/** Only rows explicitly tagged for merchant eyes count — a missing tag is not a pass. */
const clientSafe = (row: { visibility?: string }) =>
  row?.visibility === 'client_safe' || row?.visibility === 'public_safe';

/** Audit-confirmed website need: a client-safe website-domain pain, or a confident website capability fit. */
export function needsWebsite(spine: any): boolean {
  if (!spine) return false;
  const pains = Array.isArray(spine.pains) ? spine.pains : [];
  const websitePain = pains.some((p: any) => {
    if (!clientSafe(p)) return false;
    const text = `${p?.business_consequence ?? ''} ${p?.pain ?? ''}`;
    const domain = p?.domain ?? classifyDomain(text);
    if (domain !== 'website') return false;
    return p?.confidence !== 'inferred' && p?.confidence !== 'verify_with_owner';
  });
  if (websitePain) return true;
  const fits = Array.isArray(spine.capability_fits) ? spine.capability_fits : [];
  return fits.some((f: any) => {
    if (!clientSafe(f)) return false;
    const cap = String(f?.capability ?? '').trim().toLowerCase();
    if (cap !== 'hosted_storefront' && cap !== 'custom_domain') return false;
    return f?.confidence === 'high' || f?.confidence === 'medium';
  });
}

function dollars(cents: number): string {
  const value = cents / 100;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

export function buildEstablishedOffer(rows: EstablishedCatalogRow[]): EstablishedOffer | null {
  const base = rows.find(
    (r) => r.feature_key === 'established_storefront' && r.is_active && !r.is_private,
  );
  if (!base || base.price_cents <= 0) return null;
  const care = rows.find(
    (r) => r.feature_key === 'established_storefront_annual' && r.is_active && !r.is_private,
  );
  return {
    name: 'Get Established',
    priceLabel: `${dollars(base.price_cents)} once`,
    siteCareLabel: care && care.price_cents > 0 ? `${dollars(care.price_cents)}/yr` : null,
    blurb: ESTABLISHED_BLURB,
  };
}

export async function loadEstablishedCatalogRows(): Promise<EstablishedCatalogRow[]> {
  try {
    const rows = await prisma.bsaas_catalog.findMany({
      where: {
        feature_key: { in: ['established_storefront', 'established_storefront_annual'] },
      },
      select: {
        feature_key: true,
        price_cents: true,
        billing_cycle: true,
        is_active: true,
        is_private: true,
      },
    });
    return (rows ?? []) as EstablishedCatalogRow[];
  } catch (err) {
    logger.warn('Established offer catalog read failed', undefined, {
      error: (err as Error).message,
    });
    return [];
  }
}

/** Resolve the offer for a campaign (brief spine + catalog), or null when not eligible. */
export async function resolveEstablishedOfferForCampaign(
  campaignId: string,
  archetype?: string | null,
): Promise<EstablishedOffer | null> {
  const pack = await loadBriefSpine(prisma, campaignId).catch(() => null);
  const spine = pack?.spine ? applyArchetypeOverlay(pack.spine, archetype ?? null) : null;
  if (!spine || !needsWebsite(spine)) return null;
  const rows = await loadEstablishedCatalogRows();
  return buildEstablishedOffer(rows);
}
