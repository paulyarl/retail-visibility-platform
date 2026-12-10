/**
 * Backfill script — replay signal capture over existing audits (WS-6).
 *
 * Replays SignalCaptureService.captureForAudit chronologically (created_at
 * asc) so the inventory's end state matches what live capture would have
 * produced had it existed since the first import: early audits insert, later
 * audits touch, absent signals settle into their correct stale/open state.
 *
 * Egress-aware per AGENTS.md market-push budgeting: audits are paged by
 * cursor (not loaded wholesale), a sleep between audits throttles IO, and
 * --limit/--campaign scope the run. Dry-run by default — it reads the same
 * rows but writes nothing, reporting what would be captured.
 *
 * Run from apps/api:
 *   doppler run --config stg -- npx tsx src/scripts/backfill-signal-captures.ts                # dry-run
 *   doppler run --config stg -- npx tsx src/scripts/backfill-signal-captures.ts --apply        # write
 *   doppler run --config stg -- npx tsx src/scripts/backfill-signal-captures.ts --apply --campaign mcamp-xxx
 *   doppler run --config stg -- npx tsx src/scripts/backfill-signal-captures.ts --apply --limit 20 --sleep 250
 */
import { prisma } from '../prisma';
import { logger } from '../logger';
import { SignalCaptureService, isSignalBearingAudit } from '../services/SignalCaptureService';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';

const args = process.argv.slice(2);
const APPLY = args.includes('--apply');
// --reset zeroes audit_count and strips occurrence history before replaying,
// so a re-run rebuilds exact counts + full detection history instead of
// inflating them. Needed after any pre-occurrence-tracking or doubled run.
const RESET = args.includes('--reset');
const campaignFilter = args.includes('--campaign') ? args[args.indexOf('--campaign') + 1] : null;
const limitCampaigns = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : null;
const sleepMs = args.includes('--sleep') ? Number(args[args.indexOf('--sleep') + 1]) : 100;
const PAGE_SIZE = 25;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const svc = SignalCaptureService.getInstance();
  logger.info('backfill-signal-captures: starting', undefined, {
    apply: APPLY, campaignFilter, limitCampaigns, sleepMs,
  });

  if (RESET && APPLY) {
    const resetCount = await prisma.$executeRaw`
      UPDATE mkt_signal_captures
      SET audit_count = 0,
          evidence = coalesce(evidence, '{}'::jsonb) - 'occurrences',
          updated_at = now()
    `;
    logger.info('backfill-signal-captures: reset audit_count + occurrences', undefined, { rows: Number(resetCount) });
  }

  let cursor: { created_at: Date; id: string } | null = null;
  let processedAudits = 0;
  let skippedAudits = 0;
  const campaignsSeen = new Set<string>();
  const totals = { inserted: 0, touched: 0, staled: 0, wouldInsert: 0 };
  const errors: { auditId: string; error: string }[] = [];

  for (;;) {
    const page: Array<{ id: string; campaign_id: string; platform: string; audit_data: any; created_at: Date }> = await prisma.mkt_audits_list.findMany({
      where: {
        audit_data: { not: null as any },
        ...(campaignFilter ? { campaign_id: campaignFilter } : {}),
        ...(cursor
          ? {
              OR: [
                { created_at: { gt: cursor.created_at } },
                { created_at: cursor.created_at, id: { gt: cursor.id } },
              ],
            }
          : {}),
      },
      select: { id: true, campaign_id: true, platform: true, audit_data: true, created_at: true },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      take: PAGE_SIZE,
    });
    if (page.length === 0) break;

    for (const audit of page) {
      cursor = { created_at: audit.created_at, id: audit.id };

      if (limitCampaigns !== null && !campaignsSeen.has(audit.campaign_id) && campaignsSeen.size >= limitCampaigns) {
        continue;
      }
      campaignsSeen.add(audit.campaign_id);

      if (isStubBusinessAnalysisAudit({ platform: audit.platform, audit_data: audit.audit_data })) {
        skippedAudits += 1;
        continue;
      }
      if (!isSignalBearingAudit(audit.platform, audit.audit_data)) {
        skippedAudits += 1;
        continue;
      }

      try {
        if (APPLY) {
          const res = await svc.captureForAudit({
            campaignId: audit.campaign_id,
            auditId: audit.id,
            platform: audit.platform,
            auditData: audit.audit_data,
          });
          totals.inserted += res.inserted;
          totals.touched += res.touched;
          totals.staled += res.staled;
        } else {
          // Dry-run — compute only, no writes.
          const campaign = await prisma.mkt_campaigns_list.findUnique({
            where: { id: audit.campaign_id },
            select: {
              id: true, last_review_date: true, unaddressed_reviews: true,
              nap_consistent: true, has_website: true, website_url: true,
            } as any,
          });
          if (campaign) {
            const set = svc.computeCaptureSet(campaign, audit.audit_data);
            totals.wouldInsert += set.size;
          }
        }
        processedAudits += 1;
      } catch (err) {
        errors.push({ auditId: audit.id, error: (err as Error).message });
      }

      await sleep(sleepMs);
    }

    logger.info('backfill-signal-captures: page complete', undefined, {
      processedAudits, skippedAudits, campaigns: campaignsSeen.size, ...totals,
    });
  }

  logger.info('backfill-signal-captures: done', undefined, {
    apply: APPLY, processedAudits, skippedAudits, campaigns: campaignsSeen.size,
    ...totals, errorCount: errors.length,
  });
  if (errors.length > 0) {
    console.error('errors:', JSON.stringify(errors.slice(0, 20), null, 1));
  }
  console.log(JSON.stringify({
    apply: APPLY, processedAudits, skippedAudits,
    campaigns: campaignsSeen.size, ...totals, errors: errors.length,
  }));
  process.exit(0);
}

main().catch((err) => {
  logger.error('backfill-signal-captures: failed', undefined, { error: (err as Error).message });
  console.error(err);
  process.exit(1);
});
