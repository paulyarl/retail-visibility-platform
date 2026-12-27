/**
 * SeedOwnerInviteService — the automated claim-invite evaluator.
 *
 * Spec: docs/LocalBiz/SEED_OWNER_INVITE_AUTOMATION_SPEC.md
 *
 * The trigger is email-evidence arrival, not publish: whenever a usable
 * owner email lands on a published, unclaimed seed — operator-entered,
 * hydration-written, or present since publish — this evaluator decides
 * whether the one-shot invite email fires. Idempotent via the
 * (invite_email_sent_at, invite_email_sent_to) pair on the seed: re-entry
 * is cheap and correct, a changed email re-fires deliberately.
 */

import { BaseService } from './BaseService';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { audit } from '../audit';
import { emailService } from './email-service';
import { generateClaimInvitePng } from './ClaimInviteQrKitService';

export interface InviteEvalResult {
  fired: boolean;
  reason: string;
  seedId: string;
}

interface SeedGateRow {
  id: string;
  tenant_id: string | null;
  status: string;
  business_name: string;
  category: string | null;
  city: string | null;
  state: string | null;
  owner_name: string | null;
  owner_email: string | null;
  claimed_at: any;
  invite_email_sent_to: string | null;
  secondary_categories?: unknown;
}

export class SeedOwnerInviteService extends BaseService {
  private static instance: SeedOwnerInviteService;

  static getInstance(): SeedOwnerInviteService {
    if (!SeedOwnerInviteService.instance) {
      SeedOwnerInviteService.instance = new SeedOwnerInviteService();
    }
    return SeedOwnerInviteService.instance;
  }

  /** The gate query — the seed row + listing fields the email composes from.
   *  Shared by evaluate (auto path) and preview/test (operator path). */
  private async loadSeedRow(seedId: string): Promise<SeedGateRow | null> {
    const rows = await prisma.$queryRaw<SeedGateRow[]>`
      SELECT dps.id, dps.tenant_id, dps.status,
             COALESCE(dl.business_name, 'your business') AS business_name,
             dps.category, dps.city, dps.state,
             dps.owner_name, dps.owner_email, dps.claimed_at, dps.invite_email_sent_to,
             dl.secondary_categories
      FROM directory_presence_seeds dps
      LEFT JOIN directory_listings_list dl ON dl.id = dps.listing_id
      WHERE dps.id = ${seedId} LIMIT 1
    `;
    return rows[0] ?? null;
  }

  /**
   * The evaluator gate — every condition must pass. Pure read, no side effects.
   */
  private async evaluate(seedId: string): Promise<{ proceed: boolean; reason: string; seed?: SeedGateRow }> {
    const seed = await this.loadSeedRow(seedId);
    if (!seed) return { proceed: false, reason: 'seed_not_found' };
    if (!['published', 'invited'].includes(String(seed.status))) return { proceed: false, reason: 'not_published', seed };
    if (seed.claimed_at) return { proceed: false, reason: 'already_claimed', seed };
    if (!seed.owner_email) return { proceed: false, reason: 'no_owner_email', seed };
    if (seed.invite_email_sent_to && seed.invite_email_sent_to.toLowerCase() === seed.owner_email.toLowerCase()) {
      return { proceed: false, reason: 'already_sent_to_this_email', seed };
    }
    const consumed = await prisma.$queryRaw<any[]>`
      SELECT 1 FROM directory_claim_tokens WHERE seed_id = ${seedId} AND consumed_at IS NOT NULL LIMIT 1
    `;
    if (consumed[0]) return { proceed: false, reason: 'owner_already_engaged', seed };
    return { proceed: true, reason: 'fire', seed };
  }

  /**
   * Evaluate one seed and fire the invite email if the gate passes.
   * Never throws — callers wire this fire-and-forget into write paths.
   */
  async maybeFireOwnerInvite(seedId: string, ctx?: { actorType?: string; actorId?: string }): Promise<InviteEvalResult> {
    try {
      const gate = await this.evaluate(seedId);
      if (!gate.proceed || !gate.seed) return { fired: false, reason: gate.reason, seedId };
      const seed = gate.seed;
      const email = String(seed.owner_email).toLowerCase().trim();

      // Operator control plane — the evaluator is an automated sender; when
      // `seed_owner_invite` is disabled, suppress + count rather than send.
      const { outboundAutomationService } = await import('./OutboundAutomationService');
      if (!(await outboundAutomationService.isEnabled('seed_owner_invite'))) {
        await outboundAutomationService.recordSuppressed('seed_owner_invite', {
          seedId,
          trigger: ctx?.actorType ?? 'evaluator',
        });
        return { fired: false, reason: 'disabled_by_operator', seedId };
      }

      // §7.2 — a seed in a volunteered group (members share bound_email)
      // routes to the single grouped send: mints all unclaimed members, one
      // email naming every location, idempotency pair stamped on each — the
      // per-seed email below would otherwise fire N times into one box.
      try {
        const svc = (await import('./DirectoryPresenceSeedService')).default;
        const grouped = await svc.inviteSeedGroupAware(seedId, 90, {
          actorType: ctx?.actorType,
          actorId: ctx?.actorId,
        } as any);
        if (grouped.grouped) {
          if (grouped.sendSuppressed) {
            return { fired: false, reason: 'group_invite_suppressed', seedId };
          }
          return { fired: true, reason: `grouped:${grouped.minted.length}`, seedId };
        }
      } catch (err: any) {
        logger.warn('SeedOwnerInviteService: grouped path failed (per-seed fallback)', undefined, {
          seedId,
          error: err?.message,
        });
      }

      const composed = await this.compose(seed, seedId);
      const { unifiedConfig } = await import('../config/unifiedConfig');
      const result = await emailService.sendEmail({
        to: email,
        from: unifiedConfig.emailReplyTo,
        fromName: 'Claims',
        replyTo: unifiedConfig.emailReplyTo,
        subject: composed.subject,
        html: composed.html,
        text: composed.text,
        attachments: composed.attachments,
      });

      if (!result.success) {
        logger.error('SeedOwnerInviteService: send failed', undefined, { seedId, error: result.error });
        return { fired: false, reason: `send_failed:${result.error}`, seedId };
      }

      await prisma.$executeRaw`
        UPDATE directory_presence_seeds
        SET invite_email_sent_at = now(), invite_email_sent_to = ${email}, updated_at = now()
        WHERE id = ${seedId}
      `;
      audit({
        actor: ctx?.actorId,
        actorType: (ctx?.actorType as any) || 'system',
        action: 'directory_presence_seed.invite_email_sent',
        payload: { seedId, email, shortCode: composed.shortCode },
      });
      logger.info('SeedOwnerInviteService: invite email fired', undefined, { seedId });
      return { fired: true, reason: 'sent', seedId };
    } catch (err: any) {
      logger.error('SeedOwnerInviteService.maybeFireOwnerInvite failed', undefined, { seedId, error: err?.message });
      return { fired: false, reason: 'error', seedId };
    }
  }

  /**
   * Compose the invite email for a seed — token resolution, claim URL,
   * report hook, branding, market snapshot, traffic line, staged-shelf
   * pitch, QR attachment, html + plaintext. Shared by the evaluator send,
   * the operator draft preview, and the [TEST] send.
   */
  private async compose(
    seed: SeedGateRow,
    seedId: string,
  ): Promise<{ subject: string; html: string; text: string; attachments?: any[]; claimUrl: string; shortCode: string | null }> {
    {
      // Reuse a live token when one exists (a QR kit may already be in the
      // mail); otherwise mint — inviteSeed is the single minting path.
      const live = await prisma.$queryRaw<any[]>`
        SELECT short_code, token FROM directory_claim_tokens
        WHERE seed_id = ${seedId} AND consumed_at IS NULL AND expires_at > now()
        ORDER BY created_at DESC LIMIT 1
      `;
      let shortCode: string | null = live[0]?.short_code ?? null;
      if (!live[0]) {
        const svc = (await import('./DirectoryPresenceSeedService')).default;
        const minted = await svc.inviteSeed(seedId, 90, { actorType: 'system' } as any);
        shortCode = minted.shortCode;
      }

      const { unifiedConfig } = await import('../config/unifiedConfig');
      const baseUrl = unifiedConfig.frontendUrl || unifiedConfig.webUrl;
      const claimUrl = shortCode ? `${baseUrl}/qe/${shortCode}` : `${baseUrl}/place/claim/${live[0]?.token ?? ''}`;

      // Report hook — the free report preview is the claim incentive. Link
      // it with the tracked /re/{shortCode} report URL when a published
      // report exists; omit the hint entirely when there's nothing to read.
      let reportUrl: string | null = null;
      try {
        const { SeedIntelligenceReportService } = await import('./intelligence/SeedIntelligenceReportService');
        const published = await SeedIntelligenceReportService.getInstance().getLatestPublishedReport(seedId);
        if (published) {
          reportUrl = shortCode ? `${baseUrl}/re/${shortCode}` : `${baseUrl}/seed-report/${seedId}`;
        }
      } catch {
        reportUrl = null;
      }

      const { loadPlatformBranding } = await import('./marketing/MarketingReceiptPdfService');
      const branding = await loadPlatformBranding();
      const platformName = (branding as any).platformName || 'VisibleShelf';
      const primaryColor = (branding as any).primaryColor || '#2563eb';
      const logoUrl = (branding as any).logoUrl || (branding as any).logo_url || null;
      const supportUrl = `${baseUrl}/support`;
      const salutation = seed.owner_name ? `Hi ${seed.owner_name.split(' ')[0]}` : 'Hello';
      const category = seed.category || 'local';
      const cityLine = seed.city ? ` in ${seed.city}` : '';

      // Market snapshot — real pipeline depth as claim pressure. Counts the
      // seed's own market (category, state-scoped when known): mapped =
      // every non-suppressed seed minted, live = on the public shelf,
      // claimed = owners who already claimed. Rendered only when the
      // pipeline outruns the shelf — a market of one reads as thin, not
      // urgent.
      let market: { mapped: number; live: number; claimed: number; scope: string | null; shelfUrl: string | null } | null = null;
      try {
        const cat = String(seed.category || '').trim();
        if (cat) {
          const statsRows = seed.state
            ? await prisma.$queryRaw<any[]>`
                SELECT
                  COUNT(*) FILTER (WHERE dps.status IS DISTINCT FROM 'suppressed') AS mapped,
                  COUNT(*) FILTER (WHERE dps.status IN ('published','invited','claimed')) AS live,
                  COUNT(*) FILTER (WHERE dps.claimed_at IS NOT NULL) AS claimed
                FROM directory_presence_seeds dps
                WHERE LOWER(dps.category) = LOWER(${cat}) AND dps.state = ${seed.state}
              `
            : await prisma.$queryRaw<any[]>`
                SELECT
                  COUNT(*) FILTER (WHERE dps.status IS DISTINCT FROM 'suppressed') AS mapped,
                  COUNT(*) FILTER (WHERE dps.status IN ('published','invited','claimed')) AS live,
                  COUNT(*) FILTER (WHERE dps.claimed_at IS NOT NULL) AS claimed
                FROM directory_presence_seeds dps
                WHERE LOWER(dps.category) = LOWER(${cat})
              `;
          const r = statsRows[0];
          const mapped = Number(r?.mapped ?? 0);
          const live = Number(r?.live ?? 0);
          const claimed = Number(r?.claimed ?? 0);
          if (mapped > live) {
            const catSlug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            market = {
              mapped,
              live,
              claimed,
              scope: seed.state || null,
              shelfUrl: catSlug ? `${baseUrl}/directory/categories/${catSlug}` : null,
            };
          }
        }
      } catch {
        market = null;
      }

      // Traffic-as-collateral — real measured shopper views strengthen the
      // hook. Only cited when there's traffic to cite; demand is never
      // invented.
      let views30d = 0;
      try {
        const { default: TrafficService } = await import('./DirectoryPresenceTrafficService');
        views30d = (await TrafficService.getSeedTraffic(seedId))?.views30d ?? 0;
      } catch {
        views30d = 0;
      }
      const trafficLine =
        views30d > 0
          ? `Since it went live, shoppers have already viewed it ${views30d.toLocaleString()} time${views30d === 1 ? '' : 's'} in the last 30 days — before we ever reached out.`
          : null;

      // Staged shelves — secondary categories go live on claim (same pitch
      // as the announce draft): the filing is done, confirming it is free.
      const secondaryShelves = Array.isArray(seed.secondary_categories)
        ? seed.secondary_categories.filter((c): c is string => typeof c === 'string' && !!c.trim())
        : [];
      const shelvesLine = secondaryShelves.length
        ? `Claiming also unlocks ${secondaryShelves.length} additional category ${secondaryShelves.length === 1 ? 'shelf' : 'shelves'} we've already staged — ${secondaryShelves.join(', ')} — and the final list is yours to shape once you're in. Shelf filing decides which searches you show up in.`
        : null;

      // QR — inline CID attachment; providers without attachment support
      // omit it and the email still stands on the button + plaintext link.
      let attachments: any[] | undefined;
      try {
        const png = await generateClaimInvitePng(seedId, 'email');
        attachments = [{ filename: png.filename, content: png.pngBuffer, contentType: 'image/png', contentId: 'claim-qr' }];
      } catch {
        attachments = undefined;
      }

      const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 0; padding: 0; background: #f5f5f5; color: #333; }
  .container { max-width: 600px; margin: 0 auto; padding: 20px; }
  .header { text-align: center; padding: 28px 20px 18px; background: white; border-radius: 8px 8px 0 0; }
  .body { padding: 8px 28px 30px; background: white; line-height: 1.55; font-size: 15px; }
  .body p { margin: 0 0 14px; }
  .body ul { margin: 0 0 16px; padding-left: 20px; }
  .body li { margin-bottom: 6px; }
  .cta { text-align: center; margin: 26px 0 10px; }
  .cta a { display: inline-block; padding: 13px 28px; background: ${primaryColor}; color: white; text-decoration: none; border-radius: 6px; font-weight: 600; }
  .qr { text-align: center; margin: 18px 0; color: #777; font-size: 13px; }
  .qr img { margin-top: 8px; width: 150px; height: 150px; }
  .plain { text-align: center; font-size: 13px; color: #777; word-break: break-all; }
  .sig { margin-top: 24px; }
  .footer { text-align: center; padding: 20px; color: #999; font-size: 12px; border-radius: 0 0 8px 8px; background: white; }
  .footer a { color: ${primaryColor}; }
</style></head>
<body><div class="container">
  <div class="header">${logoUrl ? `<img src="${logoUrl}" alt="${platformName}" style="max-height:44px;">` : `<h1 style="color:${primaryColor};margin:0;font-size:22px;">${platformName}</h1>`}</div>
  <div class="body">
    <p>${salutation} — I'll keep this short.</p>
    <p>We were mapping out ${category} shops${cityLine} and <strong>${seed.business_name}</strong> kept coming up. So we pulled together what's publicly out there — directories, registries, map platforms, review sites — and then we did something a little unusual: we published it as a live listing. It's already up, and customers searching the area can already find it.</p>
    ${trafficLine ? `<p>${trafficLine}</p>` : ''}
    <p>Here's why that's mostly good news: a lot of what we found is genuinely flattering. But it all came from third-party sources, so some of it is probably wrong or out of date — old hours, a payment method you dropped, things a customer might act on before ever meeting you.</p>
    <p><strong>You're the only one who can say what's actually right.</strong></p>
    <p>Claiming the page is free — and stays free — and takes a few minutes:</p>
    <ul>
      <li>Correct what's wrong, confirm what's right</li>
      <li>Add your own photos and store features — plus 5 free product slots for your top sellers</li>
      <li>Post flyers and specials publicly; later you can connect your register (Clover, Square) so in-stock items show on Google Maps</li>
      <li>See what customers see first when they find you</li>
    </ul>
    <p>It goes from a page <em>about</em> you to a page that works <em>for</em> you.</p>
    ${shelvesLine ? `<p>${shelvesLine}</p>` : ''}
    ${reportUrl ? `<p>We also wrote up what we found — sources checked, market signals, and where your business could be filed. The free preview is at <a href="${reportUrl}" style="color:${primaryColor};">${reportUrl}</a> — claiming unlocks the full report.</p>` : ''}
    ${market ? `<p>Where your market stands${market.scope ? ` in ${market.scope}` : ''}:</p>
    <ul>
      <li><strong>${market.mapped}</strong> ${category} shops mapped in our pipeline</li>
      <li><strong>${market.live}</strong> live on the shelf${market.shelfUrl ? ` — <a href="${market.shelfUrl}" style="color:${primaryColor};">see the whole market</a>` : ''}${market.live === 1 ? ' (yours)' : ' — yours included'}</li>
      <li><strong>${market.claimed}</strong> claimed by ${market.claimed === 1 ? 'an owner' : 'owners'} so far</li>
    </ul>
    <p>${market.claimed === 0
      ? "Nobody in this market has claimed theirs yet — whoever claims first sets the listing everyone else gets compared against."
      : market.claimed < market.live
        ? "Some owners have already claimed theirs."
        : 'Every other live listing in this market is already claimed.'}</p>` : ''}
    <div class="cta"><a href="${claimUrl}">Take a look at your listing</a></div>
    ${attachments ? `<div class="qr">Or scan with your phone:<br><img src="cid:claim-qr" alt="Claim QR code"></div>` : ''}
    <p class="plain">Or paste this link: ${claimUrl}</p>
    <p>Questions? Just reply — a real person reads these. You can also visit <a href="${supportUrl}" style="color:${primaryColor};">our support page</a>.</p>
    <p>And if this isn't your business — no worries, and no follow-ups. This is the only email we'll send.</p>
    <p class="sig">— The ${platformName} team</p>
  </div>
  <div class="footer">${platformName} · <a href="${supportUrl}">Support</a></div>
</div></body></html>`;

      const text = `${salutation} — we were mapping out ${category} shops${cityLine} and ${seed.business_name} kept coming up. We pulled together what's publicly out there and published it as a live listing.${trafficLine ? ` ${trafficLine}` : ''} Some of it may be wrong or out of date — you're the only one who can say what's actually right. Claiming is free (and stays free) and takes a few minutes — correct what's wrong, add photos and store features, post flyers and specials, and get 5 free product slots for your top sellers. Later you can connect your register (Clover, Square) so in-stock items show on Google Maps: ${claimUrl}${shelvesLine ? `\n\n${shelvesLine}` : ''}${reportUrl ? `\n\nWe also wrote up a free report on what we found — take a look: ${reportUrl} (claiming unlocks the full report).` : ''}${market ? `\n\nWhere your market stands${market.scope ? ` in ${market.scope}` : ''}:\n- ${market.mapped} ${category} shops mapped in our pipeline\n- ${market.live} live on the shelf — yours included\n- ${market.claimed} claimed by ${market.claimed === 1 ? 'an owner' : 'owners'} so far${market.shelfUrl ? `\n\nSee the whole market: ${market.shelfUrl}` : ''}\n\n${market.claimed === 0 ? 'Nobody in this market has claimed theirs yet — whoever claims first sets the listing everyone else gets compared against.' : market.claimed < market.live ? 'Some owners have already claimed theirs.' : 'Every other live listing in this market is already claimed.'}` : ''}\n\nQuestions? Just reply — a real person reads these. If this isn't your business, no follow-ups — this is the only email we'll send.\n\n— The ${platformName} team`;

      return {
        subject: `we did some homework on ${seed.business_name}`,
        html,
        text,
        attachments,
        claimUrl,
        shortCode,
      };
    }
  }

  /**
   * Operator draft preview — the composed invite exactly as the real send
   * renders it. No send, no state stamps.
   */
  async previewForSeed(seedId: string): Promise<{ subject: string; html: string; text: string; to: string | null; claimUrl: string | null } | null> {
    const seed = await this.loadSeedRow(seedId);
    if (!seed) return null;
    const c = await this.compose(seed, seedId);
    return { subject: c.subject, html: c.html, text: c.text, to: seed.owner_email, claimUrl: c.claimUrl };
  }

  /**
   * Operator test send — the announce convention: [TEST]-prefixed subject,
   * real composition + attachments, no idempotency stamps, not gated (the
   * test is the pre-approval inspection tool).
   */
  async sendTestInvite(seedId: string, to: string): Promise<{ sent: boolean; subject?: string; error?: string }> {
    const seed = await this.loadSeedRow(seedId);
    if (!seed) return { sent: false, error: 'seed_not_found' };
    const c = await this.compose(seed, seedId);
    const { unifiedConfig } = await import('../config/unifiedConfig');
    const subject = `[TEST] ${c.subject}`;
    const result = await emailService.sendEmail({
      to,
      from: unifiedConfig.emailReplyTo,
      fromName: 'Claims',
      replyTo: unifiedConfig.emailReplyTo,
      subject,
      html: c.html,
      text: c.text,
      attachments: c.attachments,
    });
    return result.success ? { sent: true, subject } : { sent: false, subject, error: result.error };
  }

  /**
   * Scoped sweep — evaluate every matching seed. Operator-triggered at PG
   * batch, campaign, or full-backfill scope per the spec's rollout plan.
   */
  async sweepScope(scope: { seedId?: string; batchId?: string; campaignId?: string }, limit = 200): Promise<{ evaluated: number; fired: number; results: InviteEvalResult[] }> {
    let rows: Array<{ id: string }>;
    if (scope.seedId) {
      rows = [{ id: scope.seedId }];
    } else if (scope.batchId) {
      rows = await prisma.$queryRaw`SELECT id FROM directory_presence_seeds WHERE seed_batch = ${scope.batchId} ORDER BY created_at ASC LIMIT ${limit}`;
    } else if (scope.campaignId) {
      rows = await prisma.$queryRaw`
        SELECT dps.id FROM directory_presence_seeds dps
        JOIN directory_seed_campaign_links l ON l.seed_id = dps.id
        WHERE l.campaign_id = ${scope.campaignId}
        ORDER BY dps.created_at ASC LIMIT ${limit}`;
    } else {
      rows = await prisma.$queryRaw`
        SELECT id FROM directory_presence_seeds
        WHERE status IN ('published','invited') AND claimed_at IS NULL AND owner_email IS NOT NULL
        ORDER BY created_at ASC LIMIT ${limit}`;
    }
    const results: InviteEvalResult[] = [];
    let fired = 0;
    for (const row of rows) {
      const r = await this.maybeFireOwnerInvite(row.id);
      results.push(r);
      if (r.fired) fired++;
    }
    return { evaluated: rows.length, fired, results };
  }
}

export const seedOwnerInviteService = SeedOwnerInviteService.getInstance();
