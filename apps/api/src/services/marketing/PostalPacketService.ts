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
 * Merchant-facing rule: only rows with visibility !== 'internal' print.
 * The spine's internal pains/gates stay operator-only.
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

export interface PacketSections {
  demand: CampaignDemandSnapshot | null;
  brief: PacketBriefSummary | null;
}

export interface PostalPacketPayload extends PostalMailerPayload, PacketSections {}

const MAX_PAINS = 5;
const MAX_FITS = 6;
const MAX_BENEFITS = 4;

const clientSafe = (row: { visibility?: string }) => row?.visibility !== 'internal';

function summarizeSpine(spine: any): PacketBriefSummary {
  return {
    pains: (spine?.pains ?? [])
      .filter((p: any) => clientSafe(p) && typeof p?.business_consequence === 'string' && p.business_consequence.trim())
      .slice(0, MAX_PAINS)
      .map((p: any) => ({
        consequence: p.business_consequence,
        severity: typeof p.severity === 'string' ? p.severity : null,
        fix: typeof p.fix === 'string' && p.fix.trim() ? p.fix : null,
      })),
    capabilityFits: (spine?.capability_fits ?? [])
      .filter((f: any) => clientSafe(f) && typeof f?.capability === 'string' && f.capability.trim())
      .slice(0, MAX_FITS)
      .map((f: any) => ({
        capability: f.capability,
        whyItFits: typeof f.why_it_fits === 'string' ? f.why_it_fits : '',
        confidence: f.confidence === 'high' || f.confidence === 'medium' ? f.confidence : 'low',
      })),
    benefits: spineBenefits(spine ?? {}).slice(0, MAX_BENEFITS),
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
    const [demand, pack] = await Promise.all([
      getCampaignDemandSnapshot(campaignId).catch((err) => {
        logger.warn('PostalPacketService demand snapshot failed', undefined, {
          campaignId,
          error: (err as Error).message,
        });
        return null;
      }),
      loadBriefSpine(prisma, campaignId).catch(() => null),
    ]);

    const spine = pack?.spine
      ? applyArchetypeOverlay(pack.spine, archetype ?? null)
      : null;

    return {
      demand,
      brief: spine ? summarizeSpine(spine) : null,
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
      filename: `packet-${mailer.campaignId}-${mailer.archetype.toLowerCase()}.pdf`,
    };
  }
}

export default PostalPacketService;
