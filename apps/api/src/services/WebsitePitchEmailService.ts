/**
 * Website Pitch Email Service — PB-08 / A7 simplified-pitch email.
 *
 * The spec'd copy (docs/LocalBiz/WEBSITE_PITCH_EMAIL_SPEC.md) is the
 * deterministic floor: "fast setup, low cost — the layouts are already
 * built, all that's left is setup; just say yes." One shared body, a
 * per-state hook line resolved from the campaign's website evidence
 * (business_analysis `website` block → website_positioning
 * `presence_classification` → campaign columns — the same precedence the
 * A7 archetype selector uses), and merge fields from the outreach
 * intelligence worksheet.
 *
 * Analyst-touch lane (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC §5.4 pattern):
 * a `website_pitch_draft` artifact audit (template
 * mpt-seed-websitepitch-001, schema website_pitch_draft) supersedes the
 * deterministic floor on presence only — the send path reads through this
 * service either way.
 *
 * Send mirrors SeedAnnounceService.sendAnnounceEmail: emailService
 * transport, `[TEST]` subject prefix on test sends, and a real send is
 * logged on the campaign's outreach ledger (channel 'email', outcome
 * 'reached').
 */

import { BaseService } from './BaseService';
import { prisma } from '../prisma';
import { unifiedConfig } from '../config/unifiedConfig';
import { loadAnnounceBranding } from './PlatformBrandingService';
import { announceBodyToHtml } from './SeedAnnounceService';
import {
  isSocialPlatformHost,
  isBuilderSubdomainHost,
  thirdPartyPlatformLabel,
} from './triage/website-host-classification';
import { MarketingOutreachService } from './MarketingOutreachService';
import { NotFoundError, ValidationError } from '../middleware/errorHandler';
import type { RequestCtx } from '../context';

// ─── Spec copy ───────────────────────────────────────────────────────────

export const WEBSITE_PITCH_SUBJECT = "your website's already built — just say the word";
export const WEBSITE_PITCH_PREVIEW_TEXT = 'No design phase, no weeks of waiting. Setup only.';

/** The website-gap states the email's hook line adapts to — the A7
 *  `website.status` / host-class vocabulary, normalized. */
export type WebsitePitchState =
  | 'no_website'
  | 'social_page'
  | 'hijacked'
  | 'broken'
  | 'parked'
  | 'builder_subdomain'
  | 'no_audit';

const SHARED_CONSEQUENCE =
  "Either way, people who'd have come in just move on to the next result.";

/** Per-state hook line — {business} / {platform} slots resolved at render. */
const STATE_LINES: Record<WebsitePitchState, string> = {
  no_website:
    'When someone looks up {business} online, they find your Google listing — but no website to land on.',
  social_page:
    'The only online home for {business} right now is {social_label} — nothing under your own name.',
  hijacked:
    "The website link on your Google profile opens a page that isn't yours — it looks like the domain got taken over.",
  broken:
    "The website link for {business} doesn't load — anyone clicking through from Google hits a dead page.",
  parked:
    'The website link for {business} opens a parked or placeholder page — nothing customers can use.',
  builder_subdomain:
    'The only web address {business} has right now is a free builder subdomain — nothing under your own name.',
  no_audit:
    'When someone looks up {business} online, they find your Google listing — but no website to land on.',
};

// ─── Types ───────────────────────────────────────────────────────────────

export interface WebsitePitchDraft {
  subject: string;
  previewText: string;
  body: string;
  state: WebsitePitchState;
  stateLine: string;
  salutation: string;
  senderName: string;
  /** 'analyst' when a website_pitch_draft artifact row supplied the copy. */
  source: 'analyst' | 'deterministic';
  artifactAuditId?: string;
  /** Best resolved recipient — campaign email, then worksheet email. */
  suggestedTo: string | null;
}

export interface SendWebsitePitchEmailResult {
  sent: boolean;
  test?: boolean;
  to?: string;
  error?: string;
}

// ─── Service ─────────────────────────────────────────────────────────────

class WebsitePitchEmailService extends BaseService {
  private static instance: WebsitePitchEmailService;

  static getInstance(): WebsitePitchEmailService {
    if (!WebsitePitchEmailService.instance) {
      WebsitePitchEmailService.instance = new WebsitePitchEmailService();
    }
    return WebsitePitchEmailService.instance;
  }

  /**
   * Server mirror of repairCampaignGate.isWebsiteGapCampaign — playbook_code
   * 'PB-08' definitive, accepted-triage effective archetype 'A7' fallback
   * (same precedence as confirmWebsiteBuildScope).
   */
  private async assertWebsiteGap(campaign: any): Promise<void> {
    if (campaign.playbook_code === 'PB-08') return;
    const triageRow = await this.prisma.mkt_campaign_triage_results.findFirst({
      where: { campaign_id: campaign.id, is_operator_accepted: true },
      include: {
        playbook: { select: { archetype: true } },
        overridden_playbook: { select: { archetype: true } },
      },
    });
    const archetype =
      (triageRow as any)?.overridden_playbook?.archetype ??
      (triageRow as any)?.playbook?.archetype ??
      campaign.archetype ??
      null;
    if (archetype !== 'A7') {
      throw new ValidationError('The website pitch email is only available for website-gap (PB-08 / A7) campaigns');
    }
  }

  /**
   * Resolve the website-gap state for the hook line. business_analysis
   * `website` block first (the A7 selector's source), then the
   * website_positioning audit's presence_classification, then the campaign
   * columns — same precedence as the signal extractor's fallback lane.
   */
  private classifyState(
    businessAnalysis: any,
    positioningAudit: any,
    campaign: any,
  ): WebsitePitchState {
    const website = (businessAnalysis?.audit_data as any)?.website;
    if (website && typeof website === 'object') {
      const status = typeof website.status === 'string' ? website.status : null;
      const url = website.url ?? campaign.website_url ?? null;
      if (status === 'hijacked') return 'hijacked';
      if (status === 'broken' || status === 'unreachable' || status === 'error') return 'broken';
      if (status === 'parked') return 'parked';
      if (status === 'social_media_only' || isSocialPlatformHost(url)) return 'social_page';
      if (isBuilderSubdomainHost(url)) return 'builder_subdomain';
      if (status === 'none_found' || status === 'unable_to_verify' || !url) return 'no_website';
    }

    const presenceClass = (positioningAudit?.audit_data as any)?.presence_classification;
    switch (presenceClass) {
      case 'no_presence': return 'no_website';
      case 'third_party_only': return 'social_page';
      case 'builder_subdomain': return 'builder_subdomain';
      case 'broken': return 'broken';
      case 'parked': return 'parked';
      case 'unfinished': return 'broken';
      case 'hijacked': return 'hijacked';
      default: break;
    }

    // Campaign-column fallback — the extractor's no-audit lane.
    if (isSocialPlatformHost(campaign.website_url)) return 'social_page';
    if (isBuilderSubdomainHost(campaign.website_url)) return 'builder_subdomain';
    if (campaign.has_website === 'no' || !campaign.website_url) {
      return 'no_website';
    }
    return 'no_audit';
  }

  /**
   * Render the deterministic spec copy for a campaign — the copy floor the
   * analyst draft must beat and the send path's fallback. Merge fields:
   * salutation from the outreach worksheet, sender from announce branding.
   */
  async buildDeterministicDraft(campaign: any, ctx?: RequestCtx): Promise<Omit<WebsitePitchDraft, 'source' | 'suggestedTo'>> {
    const [businessAnalysis, positioningAudit, worksheet] = await Promise.all([
      this.prisma.mkt_audits_list.findFirst({
        where: { campaign_id: campaign.id, platform: 'business_analysis' },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.mkt_audits_list.findFirst({
        where: { campaign_id: campaign.id, platform: 'website_positioning' },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.mkt_outreach_intelligence.findUnique({
        where: { campaign_id: campaign.id },
        select: { recommended_salutation: true },
      }),
    ]);

    const businessName = campaign.business_name || 'your business';
    const state = this.classifyState(businessAnalysis, positioningAudit, campaign);
    const website = (businessAnalysis?.audit_data as any)?.website;
    const socialPlatform = thirdPartyPlatformLabel(website?.url ?? campaign.website_url);
    const stateLine = STATE_LINES[state]
      .replace(/\{business\}/g, businessName)
      .replace(/\{social_label\}/g, socialPlatform ? `a ${socialPlatform} page` : 'a social page');

    const salutation =
      worksheet?.recommended_salutation?.trim() || `Hi ${businessName} team —`;
    const branding = await loadAnnounceBranding().catch(() => ({
      platformName: 'VisibleShelf',
      fromEmail: null,
      replyTo: null,
      ready: false,
      missingRequired: [] as string[],
    }));
    const senderName = `The ${branding.platformName || 'VisibleShelf'} Team`;

    const body = [
      `${salutation} Quick one about ${businessName}'s website.`,
      `${stateLine} ${SHARED_CONSEQUENCE}`,
      "Here's the part most owners don't expect: there's nothing to design and nothing to wait on — our storefront layouts are already built. All that's left is setup: your name, your hours, your photos.",
      'Two ways to go:',
      '  - Get Seen — $49/mo. A designed storefront with your hours, gallery and products — your own web address. 14-day trial, no card.',
      '  - Get Established — $249 once. A designed website, done. No subscription.',
      'No designer, no weeks of back-and-forth. You say yes, we do the setup — most shops are live within a couple of days.',
      "And once it's live, we point the places you're already listed at it — your Google profile, Facebook, Instagram, TikTok, X — everywhere people find you, the new site becomes the link they land on.",
      `Just reply "yes" and we'll take it from there.`,
      `-- ${senderName}`,
    ].join('\n\n');

    return {
      subject: WEBSITE_PITCH_SUBJECT,
      previewText: WEBSITE_PITCH_PREVIEW_TEXT,
      body,
      state,
      stateLine,
      salutation,
      senderName,
    };
  }

  /**
   * Draft/preview read — prefers the latest `website_pitch_draft` artifact
   * audit (analyst copy) over the deterministic floor, and resolves the
   * best recipient from the campaign email then the worksheet's
   * business-published email.
   */
  async getWebsitePitchEmailDraft(campaignId: string, ctx?: RequestCtx): Promise<WebsitePitchDraft> {
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
    });
    if (!campaign) throw new NotFoundError('Campaign not found');
    await this.assertWebsiteGap(campaign);

    const [artifact, worksheet] = await Promise.all([
      this.prisma.mkt_audits_list.findFirst({
        where: { campaign_id: campaignId, platform: 'website_pitch_draft' },
        orderBy: { created_at: 'desc' },
      }),
      this.prisma.mkt_outreach_intelligence.findUnique({
        where: { campaign_id: campaignId },
        select: { recommended_salutation: true, business_email: true },
      }),
    ]);

    const deterministic = await this.buildDeterministicDraft(campaign, ctx);
    const suggestedTo =
      (campaign as any).email?.trim() || worksheet?.business_email?.trim() || null;

    const artifactData = artifact?.audit_data as any;
    if (artifactData?.subject && artifactData?.body) {
      return {
        ...deterministic,
        subject: artifactData.subject,
        body: artifactData.body,
        source: 'analyst',
        artifactAuditId: artifact!.id,
        suggestedTo,
      };
    }
    return { ...deterministic, source: 'deterministic', suggestedTo };
  }

  /**
   * Operator-triggered send — emailService transport, `[TEST]` prefix on
   * test sends (no log row), real sends land on the campaign's outreach
   * ledger as channel 'email' / outcome 'reached'.
   */
  async sendWebsitePitchEmail(
    campaignId: string,
    input: { to: string; subject: string; body: string; test?: boolean },
    ctx?: RequestCtx,
  ): Promise<SendWebsitePitchEmailResult> {
    const isTest = Boolean(input.test);
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { id: true, playbook_code: true, archetype: true },
    });
    if (!campaign) throw new NotFoundError('Campaign not found');
    await this.assertWebsiteGap(campaign);

    const subject =
      isTest && !input.subject.startsWith('[TEST]')
        ? `[TEST] ${input.subject}`
        : input.subject;

    const { emailService } = await import('./email-service.js');
    const result = await emailService.sendEmail({
      to: input.to,
      from: unifiedConfig.emailReplyTo,
      replyTo: unifiedConfig.emailReplyTo,
      subject,
      html: announceBodyToHtml(input.body),
      text: input.body,
    });
    if ((result as any)?.success === false) {
      return { sent: false, error: (result as any).error || 'Email send failed' };
    }

    if (isTest) {
      return { sent: true, test: true, to: input.to };
    }

    await MarketingOutreachService.getInstance().logContact(
      {
        campaignId,
        contactChannel: 'email' as any,
        contactDate: new Date().toISOString().slice(0, 10),
        outcome: 'reached' as any,
        notes: `Website pitch email sent to ${input.to}: ${subject}`,
        messageSnapshot: input.body,
        messageSubject: subject,
        contactedBy: ctx?.userId ?? 'operator',
      },
      ctx,
    );

    return { sent: true, to: input.to };
  }
}

export default WebsitePitchEmailService.getInstance();
export { WebsitePitchEmailService };
