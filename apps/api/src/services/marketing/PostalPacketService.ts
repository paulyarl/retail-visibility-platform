/**
 * PostalPacketService — the letter-size merchant packet. Extends the
 * postcard payload (same campaign gate, same copy, same QR resolution via
 * PostalMailerService.generate) with two structured sections:
 *
 *   demand — Search Console rollup for the campaign (campaign-demand.ts):
 *            "N people searched for you last month" — the demand proof.
 *   brief  — engagement-brief spine (pains + capability_fits + benefits),
 *            archetype-overlaid to match the resolved copy's lane.
 *
 *   offer  — optional one-time Get Established website offer, included only
 *            when the brief confirms a website need (a client-safe website
 *            pain or a hosted_storefront/custom_domain fit). Price comes from
 *            bsaas_catalog, never a literal.
 *
 * Merchant-facing rule: only rows explicitly tagged client_safe or public_safe
 * print — a missing visibility tag is not a pass. The spine's internal
 * pains/gates stay operator-only. Capability keys map to merchant labels and
 * legacy operator-voice lines get a conservative cleanup pass.
 */
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import type { RequestCtx } from '../../context';
import PostalMailerService, {
  type MailerQrOptions,
  type PostalMailerPayload,
} from './PostalMailerService';
import {
  applyArchetypeOverlay,
  loadBriefSpine,
  spineBenefits,
} from '../engagement-brief/brief-spine';
import { classifyDomain } from '../engagement-brief/brief-assembler';
import {
  getCampaignDemandSnapshot,
  type CampaignDemandSnapshot,
} from './campaign-demand';
import { merchantVoiceCleanup } from '../../lib/ai/merchant-vocabulary';

export interface PacketPain {
  consequence: string;
  severity: string | null;
  fix: string | null;
}

export interface PacketCapabilityFit {
  capability: string;
  whyItFits: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface PacketBriefSummary {
  pains: PacketPain[];
  capabilityFits: PacketCapabilityFit[];
  benefits: string[];
}

export interface PacketEstablishedOffer {
  name: string;
  priceLabel: string;
  siteCareLabel: string | null;
  blurb: string;
}

export interface PacketSections {
  demand: CampaignDemandSnapshot | null;
  brief: PacketBriefSummary | null;
  establishedOffer: PacketEstablishedOffer | null;
}

export interface PostalPacketPayload extends PostalMailerPayload, PacketSections {}

const MAX_PAINS = 5;
const MAX_FITS = 6;
const MAX_BENEFITS = 4;

/** Only rows explicitly tagged for merchant eyes print — a missing tag is not a pass. */
const clientSafe = (row: { visibility?: string }) =>
  row?.visibility === 'client_safe' || row?.visibility === 'public_safe';

/** Merchant labels for the brief's capability keys (the brief stores keys, not labels). */
const CAPABILITY_LABELS: Record<string, string> = {
  custom_domain: 'Your own domain',
  hosted_storefront: 'A real storefront page',
  product_catalog: 'Your products, browsable',
  deposit_and_full_payment: 'Deposits and online payments',
  bopis: 'Pickup at your counter',
  directory_listing: 'A listing in the directory',
  claim_service: 'Claim your listing',
  review_response: 'Reviews answered',
};

function capabilityLabel(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, '_');
  if (CAPABILITY_LABELS[key]) return CAPABILITY_LABELS[key];
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(key)) {
    return key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }
  return raw.trim();
}

const ESTABLISHED_BLURB =
  'A designed website, set up once — your hours, photos, and story on one page. No catalog, no checkout, no subscription.';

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

interface EstablishedCatalogRow {
  feature_key: string;
  price_cents: number;
  billing_cycle: string | null;
  is_active: boolean;
  is_private: boolean;
}

function dollars(cents: number): string {
  const value = cents / 100;
  return Number.isInteger(value) ? `$${value}` : `$${value.toFixed(2)}`;
}

function buildEstablishedOffer(rows: EstablishedCatalogRow[]): PacketEstablishedOffer | null {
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

function summarizeSpine(spine: any): PacketBriefSummary {
  return {
    pains: (spine?.pains ?? [])
      .filter((p: any) => clientSafe(p) && typeof p?.business_consequence === 'string' && p.business_consequence.trim())
      .slice(0, MAX_PAINS)
      .map((p: any) => ({
        consequence: merchantVoiceCleanup(p.business_consequence),
        severity: typeof p.severity === 'string' ? p.severity : null,
        fix: typeof p.fix === 'string' && p.fix.trim() ? merchantVoiceCleanup(p.fix) : null,
      })),
    capabilityFits: (spine?.capability_fits ?? [])
      .filter((f: any) => clientSafe(f) && typeof f?.capability === 'string' && f.capability.trim())
      .slice(0, MAX_FITS)
      .map((f: any) => ({
        capability: capabilityLabel(f.capability),
        whyItFits: typeof f.why_it_fits === 'string' ? merchantVoiceCleanup(f.why_it_fits) : '',
        confidence: f.confidence === 'high' || f.confidence === 'medium' ? f.confidence : 'low',
      })),
    benefits: spineBenefits(spine ?? {}).map(merchantVoiceCleanup).slice(0, MAX_BENEFITS),
  };
}

class PostalPacketService {
  private static instance: PostalPacketService;

  private constructor() {}

  static getInstance(): PostalPacketService {
    if (!PostalPacketService.instance) {
      PostalPacketService.instance = new PostalPacketService();
    }
    return PostalPacketService.instance;
  }

  private async loadCatalogRows(): Promise<EstablishedCatalogRow[]> {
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
      logger.warn('PostalPacketService established offer catalog read failed', undefined, {
        error: (err as Error).message,
      });
      return [];
    }
  }

  private async loadSections(
    campaignId: string,
    archetype?: string,
  ): Promise<PacketSections> {
    const [demand, pack, catalogRows] = await Promise.all([
      getCampaignDemandSnapshot(campaignId).catch((err) => {
        logger.warn('PostalPacketService demand snapshot failed', undefined, {
          campaignId,
          error: (err as Error).message,
        });
        return null;
      }),
      loadBriefSpine(prisma, campaignId).catch(() => null),
      this.loadCatalogRows(),
    ]);

    const spine = pack?.spine
      ? applyArchetypeOverlay(pack.spine, archetype ?? null)
      : null;

    return {
      demand,
      brief: spine ? summarizeSpine(spine) : null,
      establishedOffer: spine && needsWebsite(spine) ? buildEstablishedOffer(catalogRows) : null,
    };
  }

  /** Sections-only read for the composer's "what's inside" line — no QR
   *  mint, no AI call, no mailer gate. */
  async preview(campaignId: string): Promise<PacketSections> {
    return this.loadSections(campaignId);
  }

  /**
   * Build the packet payload. The mailer path owns the gate (business scope,
   * seek/seed/preview_built, mailing address) and the copy + QR bundle — the
   * packet inherits all of it verbatim so a campaign that prints a postcard
   * always prints a consistent packet.
   */
  async generate(
    campaignId: string,
    ctx?: RequestCtx,
    importCopy?: { headline: string; body: string },
    qrOptions?: MailerQrOptions,
    qrImageDataUrl?: string,
    includeEstablishedOffer = true,
  ): Promise<PostalPacketPayload> {
    const mailer = await PostalMailerService.getInstance().generate(
      campaignId,
      ctx,
      importCopy,
      qrOptions,
      qrImageDataUrl,
    );

    const sections = await this.loadSections(campaignId, mailer.archetype);

    return {
      ...mailer,
      ...sections,
      establishedOffer: includeEstablishedOffer ? sections.establishedOffer : null,
      filename: `packet-${mailer.campaignId}-${mailer.archetype.toLowerCase()}.pdf`,
    };
  }
}

export default PostalPacketService;
