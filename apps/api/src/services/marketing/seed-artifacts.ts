/**
 * Campaign ↔ seed artifact awareness — resolves the seed linked to a campaign
 * (directory_seed_campaign_links via resolveCampaignSeedId) and reports which
 * print/QR artifacts exist for it, so the Outreach Kit tab can surface the
 * seed-side kit (claim invite + report delivery) next to the campaign mailer.
 *
 * All probes are best-effort: a missing claim token or unpublished report
 * just means that kit is absent from the summary.
 */

import { prisma } from '../../prisma';
import { resolveCampaignSeedId } from '../outreach-openers/outreach-link-vars';

export interface ClaimKitArtifact {
  claimUrl: string;
  shortClaimUrl: string | null;
  expiresAt: string | null;
  variants: Array<{ variant: 'mail' | 'walkin' | 'social' | 'email'; qrUrl: string }>;
}

export interface ReportKitArtifact {
  reportPreviewUrl: string;
  reportVersion: number;
  claimUrl: string;
  channels: Array<{
    channel: 'phone' | 'email' | 'social' | 'in_person' | 'text';
    qrUrl: string;
  }>;
}

export interface SeedArtifactsSummary {
  seedId: string;
  businessName: string | null;
  placeSlug: string | null;
  seedStatus: string | null;
  claimKit: ClaimKitArtifact | null;
  reportKit: ReportKitArtifact | null;
}

export async function getCampaignSeedArtifacts(
  campaignId: string,
): Promise<SeedArtifactsSummary | null> {
  const seedId = await resolveCampaignSeedId(campaignId);
  if (!seedId) return null;

  const seedRows = await prisma.$queryRaw<
    Array<{ status: string | null; business_name: string | null; slug: string | null }>
  >`
    SELECT dps.status, dl.business_name, dl.slug
    FROM directory_presence_seeds dps
    LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
    WHERE dps.id = ${seedId}
    LIMIT 1
  `;
  if (!seedRows[0]) return null;

  let claimKit: ClaimKitArtifact | null = null;
  try {
    const { getClaimInviteKitMeta } = await import('../ClaimInviteQrKitService');
    const kit = await getClaimInviteKitMeta(seedId);
    if (kit) {
      claimKit = {
        claimUrl: kit.claimUrl,
        shortClaimUrl: kit.shortClaimUrl,
        expiresAt: kit.expiresAt ? kit.expiresAt.toISOString() : null,
        variants: [
          { variant: 'mail', qrUrl: kit.qrUrl },
          { variant: 'walkin', qrUrl: kit.qrUrlWalkin },
          { variant: 'social', qrUrl: kit.qrUrlSocial },
          { variant: 'email', qrUrl: kit.qrUrlEmail },
        ],
      };
    }
  } catch {
    // No active claim token / lookup failure — kit absent
  }

  let reportKit: ReportKitArtifact | null = null;
  try {
    const { default: reportDelivery } = await import('../intelligence/SeedReportDeliveryService');
    const kit = await reportDelivery.getReportKitMeta(seedId);
    if (kit) {
      reportKit = {
        reportPreviewUrl: kit.reportPreviewUrl,
        reportVersion: kit.reportVersion,
        claimUrl: kit.claimUrl,
        channels: [
          { channel: 'in_person', qrUrl: kit.qrUrlInPerson },
          { channel: 'phone', qrUrl: kit.qrUrlPhone },
          { channel: 'email', qrUrl: kit.qrUrlEmail },
          { channel: 'social', qrUrl: kit.qrUrlSocial },
          { channel: 'text', qrUrl: kit.qrUrlText },
        ],
      };
    }
  } catch {
    // No published report / lookup failure — kit absent
  }

  return {
    seedId,
    businessName: seedRows[0].business_name,
    placeSlug: seedRows[0].slug,
    seedStatus: seedRows[0].status,
    claimKit,
    reportKit,
  };
}
