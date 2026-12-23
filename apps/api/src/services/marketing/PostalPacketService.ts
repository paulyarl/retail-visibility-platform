/**
 * PostalPacketService — the letter-size merchant packet. Extends the
 * postcard payload (same campaign gate, same copy, same QR resolution via
 * PostalMailerService.generate) with structured sections:
 *
 *   demand — Search Console rollup for the campaign (campaign-demand.ts):
 *            "N people searched for you last month" — the demand proof.
 *   brief  — engagement-brief spine (pains + capability_fits + benefits),
 *            archetype-overlaid to match the resolved copy's lane.
 *   offers — effective-priority offers from the offer ladder (claim → website
 *            → most painful evidence-backed → growth), operator-ordered and
 *            evidence-gated. Top two print on the packet.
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
import {
  getCampaignDemandSnapshot,
  type CampaignDemandSnapshot,
} from './campaign-demand';
import { resolveCampaignSeedId } from '../outreach-openers/outreach-link-vars';
import DirectoryPresenceTrafficService from '../DirectoryPresenceTrafficService';
import { merchantVoiceCleanup } from '../../lib/ai/merchant-vocabulary';
import {
  effectiveOffers,
  loadCatalogRows,
  loadOfferCampaign,
  resolveOfferLadderFromContext,
  toPacketOffer,
  type OfferLadder,
  type PacketOffer,
} from './offer-registry';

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

/** Measured shopper traffic on the campaign's linked seed — Layer-1 view
 *  counts, printed as demand collateral alongside the GSC rollup. */
export interface PacketSeedTraffic {
  views30d: number;
  sessions30d: number;
}

export interface PacketSections {
  demand: CampaignDemandSnapshot | null;
  seedTraffic: PacketSeedTraffic | null;
  brief: PacketBriefSummary | null;
  offers: PacketOffer[];
  offerLadder: OfferLadder;
}

export interface PostalPacketPayload
  extends Omit<PostalMailerPayload, 'offer'>,
    PacketSections {}

const MAX_PAINS = 5;
const MAX_FITS = 6;
const MAX_BENEFITS = 4;
const MAX_PACKET_OFFERS = 2;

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

/** Traffic-as-collateral — resolve the campaign's linked seed and read its
 *  Layer-1 view rollup. Only returned when there's traffic to cite; demand
 *  is never invented. */
async function loadSeedTraffic(campaignId: string): Promise<PacketSeedTraffic | null> {
  try {
    const seedId = await resolveCampaignSeedId(campaignId);
    if (!seedId) return null;
    const t = await DirectoryPresenceTrafficService.getSeedTraffic(seedId);
    if (!t || t.views30d <= 0) return null;
    // Default window is 30d (clampTrafficWindow), so uniqueSessions is the
    // 30-day session count.
    return { views30d: t.views30d, sessions30d: t.uniqueSessions };
  } catch (err) {
    logger.warn('PostalPacketService seed traffic lookup failed', undefined, {
      campaignId,
      error: (err as Error).message,
    });
    return null;
  }
}

function capabilityLabel(raw: string): string {
  const key = raw.trim().toLowerCase().replace(/\s+/g, '_');
  if (CAPABILITY_LABELS[key]) return CAPABILITY_LABELS[key];
  if (/^[a-z0-9]+(_[a-z0-9]+)+$/.test(key)) {
    return key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }
  return raw.trim();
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

  private async loadSections(
    campaignId: string,
    archetype?: string,
  ): Promise<PacketSections> {
    const [demand, pack, campaign, catalogRows, seedTraffic] = await Promise.all([
      getCampaignDemandSnapshot(campaignId).catch((err) => {
        logger.warn('PostalPacketService demand snapshot failed', undefined, {
          campaignId,
          error: (err as Error).message,
        });
        return null;
      }),
      loadBriefSpine(prisma, campaignId).catch(() => null),
      loadOfferCampaign(campaignId),
      loadCatalogRows(),
      loadSeedTraffic(campaignId),
    ]);

    const spine = pack?.spine
      ? applyArchetypeOverlay(pack.spine, archetype ?? null)
      : null;

    const offerLadder = resolveOfferLadderFromContext({ campaign, spine, catalogRows });
    const offers = effectiveOffers(offerLadder)
      .slice(0, MAX_PACKET_OFFERS)
      .map(toPacketOffer);

    return {
      demand,
      seedTraffic,
      brief: spine ? summarizeSpine(spine) : null,
      offers,
      offerLadder,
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
    operatorName?: string,
  ): Promise<PostalPacketPayload> {
    const mailer = await PostalMailerService.getInstance().generate(
      campaignId,
      ctx,
      importCopy,
      qrOptions,
      qrImageDataUrl,
      operatorName,
    );

    const sections = await this.loadSections(campaignId, mailer.archetype);
    const { offer: _offer, ...mailerRest } = mailer;

    return {
      ...mailerRest,
      ...sections,
      filename: `packet-${mailer.campaignId}-${mailer.archetype.toLowerCase()}.pdf`,
    };
  }
}

export default PostalPacketService;
