// Sentry - Must be imported first for error tracking
// deploy touch 2026-09-14
import * as Sentry from '@sentry/node';

// New Relic APM - Must be imported first
import './newrelic';

// Platform-level structured logger — available before any other code runs
import { logger } from "./logger";

import express from 'express';

// Fix for Supabase SSL certificate issues in production
if (process.env.NODE_ENV === 'production') {
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
  logger.warn('SSL certificate validation disabled for Supabase compatibility');
}
import { prisma } from "./prisma";
import { bootstrapMiddleware } from "./middleware/bootstrap";

// Migration fix applied: ProductCondition enum renamed 'new' to 'brand_new'
// Force rebuild v3: Railway build cache bypass
import fs from "fs";
import path from "path";

const app = express();

// Trust proxy - only enable in production where there's an actual proxy (Railway, Vercel)
// In development, there's no proxy so this should be false to avoid security warnings
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', true);
}

// Initialize Sentry for error tracking (only if DSN is provided)
const sentryEnabled = process.env.SENTRY_DSN && process.env.SENTRY_DSN.trim() !== '';

if (sentryEnabled) {
  try {
    Sentry.init({
      dsn: process.env.SENTRY_DSN,
      // Use custom environment variable to distinguish staging from production
      environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
      tracesSampleRate: 0.1,

      // Don't send errors in development
      beforeSend(event, hint) {
        if (process.env.NODE_ENV === 'development') {
          logger.error('Sentry error (not sent in dev)', undefined, { error: hint.originalException || event });
          return null;
        }
        return event;
      },
    });

    logger.info('Sentry error tracking initialized');
  } catch (error) {
    logger.error('Failed to initialize Sentry', undefined, { error: { name: error instanceof Error ? error.name : 'Error', message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined } });
  }
} else {
  logger.warn('Sentry DSN not found - error tracking disabled');
}

/* ------------------------- middleware bootstrap ------------------------- */
bootstrapMiddleware(app);

/* -------------------- static uploads (filesystem for MVP) -------------------- */
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.resolve(process.cwd(), "uploads");
// Create upload directory in both dev and production for MVP
if (!fs.existsSync(UPLOAD_DIR)) {
  try { fs.mkdirSync(UPLOAD_DIR, { recursive: true }); } catch { }
}
// Serve uploads statically in both dev and production for MVP
app.use("/uploads", express.static(UPLOAD_DIR));

/* ------------------------------ route registry ------------------------------ */
import { mountFromRegistry } from './routes/routeRegistry';
mountFromRegistry(app);

// Safety net: redirect root-level /platform-settings to /api/platform-settings
// in case a client constructs the URL without the /api prefix
app.get('/platform-settings', (_req, res) => {
  res.redirect(301, '/api/platform-settings');
});

// Sentry error handler must be after all routes but before other error handlers
if (sentryEnabled) {
  Sentry.setupExpressErrorHandler(app);
}

// Global error handler (terminal middleware — logs to all transports, returns consistent JSON)
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler';
app.use(notFoundHandler);
app.use(globalErrorHandler);

/* ------------------------------ boot ------------------------------ */
const port = Number(process.env.PORT || process.env.API_PORT || 4000);

// Log startup environment
console.log('\n🚀 Starting API server...');
console.log(`   NODE_ENV: ${process.env.NODE_ENV || 'development'}`);
console.log(`   PORT: ${port}`);
console.log(`   DATABASE_URL: ${process.env.DATABASE_URL ? '✓ Set' : '✗ Missing'}`);
console.log(`   SUPABASE_URL: ${process.env.SUPABASE_URL ? '✓ Set' : '✗ Missing'}`);
console.log(`   WEB_URL: ${process.env.WEB_URL || 'Not set'}\n`);

// Only start the server when not running tests
if (process.env.NODE_ENV !== "test") {
  try {
    console.log('🔧 About to start server...');
    const server = app.listen(port, '0.0.0.0', async () => {
      logger.info(`API server running → http://localhost:${port}/health`);
      logger.info(`View all routes → http://localhost:${port}/__routes`);

      // Standby deployments serve API traffic but must not run batch jobs —
      // every job (registry-instrumented and self-scheduled alike) is skipped
      // when BATCH_JOBS_ENABLED=false. Failover = repoint the domain + flip
      // the var to true on the standby.
      {
        const { batchJobsEnabled } = await import('./jobs/registry');
        if (!batchJobsEnabled()) {
          logger.info('BATCH_JOBS_ENABLED=false — standby mode, scheduled jobs will not start');
          return;
        }
      }

      // Register the scheduled-job catalog with the JobRegistry so every job is
      // visible in the admin Scheduled Jobs UI. Jobs migrated to scheduleJob()
      // get full run tracking; the rest show as declared (not instrumented).
      try {
        const { declareJobs } = await import('./jobs/registry');
        declareJobs([
          { name: 'gmc-scheduled-sync', scheduleLabel: 'every 6 hours', description: 'Google Merchant Center product sync' },
          { name: 'gmc-sync-retry', scheduleLabel: 'every 2 hours', description: 'Retries failed GMC syncs' },
          { name: 'oauth-token-refresh', scheduleLabel: 'every hour', description: 'Refreshes expiring OAuth tokens' },
          { name: 'subscription-grace-period', scheduleLabel: 'daily at midnight', description: 'Expires grace-period subscriptions' },
          { name: 'bsaas-renewal', scheduleLabel: 'daily at midnight', description: 'BSaaS feature renewals' },
          { name: 'monthly-fee-summary', scheduleLabel: '1st of each month at 00:05 UTC', description: 'Sends Stripe Connect fee summaries to merchants' },
          { name: 'featured-products-expiry-monitor', scheduleLabel: 'daily at 00:05', description: 'Deactivates expired featured products' },
          { name: 'featured-expiration-enforcer', scheduleLabel: 'every 5 minutes', description: 'Enforces featured product expirations' },
          { name: 'featured-placement-renewal', scheduleLabel: 'daily', description: 'Featured placement auto-renewals, grace periods, trials' },
          { name: 'promotion-renewal', scheduleLabel: 'daily', description: 'Directory promotion auto-renewals and expirations' },
          { name: 'bot-product-embedding-sync', scheduleLabel: 'every 12 hours', description: 'Product embedding sync for the bot platform (platform-settings gated)' },
          { name: 'platform-badge-sync', scheduleLabel: 'every 6 hours', description: 'Syncs trending/bestseller/recommended badges to featured products' },
          { name: 'badge-rule-sync', scheduleLabel: 'every 4 hours', description: 'Evaluates sale/new_arrival/clearance badge rules' },
          { name: 'badge-analytics-sync', scheduleLabel: 'every 6 hours', description: 'Aggregates badge_events into badge_analytics' },
          { name: 'qr-analytics-sync', scheduleLabel: 'every 6 hours', description: 'Aggregates qr_scan_events into qr_analytics' },
          { name: 'coupon-analytics-sync', scheduleLabel: 'every 6 hours', description: 'Aggregates coupon_events into coupon_analytics' },
          { name: 'growth-engine-aggregation', scheduleLabel: 'daily', description: 'Populates growth_engine_daily_metrics' },
          { name: 'log-purge', scheduleLabel: 'daily at 2 AM UTC', description: 'Purges old application logs' },
          { name: 'gallery-analytics-sync', scheduleLabel: 'daily at 2 AM UTC', description: 'Gallery analytics aggregation' },
          { name: 'gallery-events-purge', scheduleLabel: 'daily at 2:30 AM UTC', description: 'Purges gallery events past 90-day retention' },
          { name: 'abandoned-cart-recovery', scheduleLabel: 'every 30 minutes', description: 'Sends abandoned cart recovery emails' },
          { name: 'meta-catalog-sync', scheduleLabel: 'every 6 hours', description: 'Meta/Facebook catalog sync' },
          { name: 'meta-token-refresh', scheduleLabel: 'every 6 hours', description: 'Meta user + Threads surface token refresh' },
          { name: 'social-post-scheduler', scheduleLabel: 'every 5 minutes', description: 'Publishes due scheduled social posts' },
          { name: 'tiktok-catalog-sync', scheduleLabel: 'every 6 hours', description: 'TikTok catalog sync' },
          { name: 'supplier-csv-sync', scheduleLabel: 'every 6 hours', description: 'Supplier CSV feed sync' },
          { name: 'supplier-opensource-sync', scheduleLabel: 'hourly incremental + nightly backfill', description: 'Open-source supplier data sync' },
          { name: 'supplier-commercial-sync', scheduleLabel: 'nightly backfill', description: 'Commercial supplier sync + Kroger token refresh' },
          { name: 'supplier-auto-sync', scheduleLabel: 'every hour', description: 'Automatic supplier sync' },
          { name: 'flag-expiry-cleanup', scheduleLabel: 'daily', description: 'Removes stale tenant flag overrides' },
          { name: 'demo-tenant-expiry', scheduleLabel: 'every hour', description: 'Expires demo tenants past their demo_expires_at' },
          { name: 'affiliate-click-expiry', scheduleLabel: 'daily', description: 'Marks pending affiliate clicks expired after 30 days' },
          { name: 'marketing-ops-stage-autoadvance', scheduleLabel: 'daily', description: 'Advances stale shown campaigns to lost' },
          { name: 'marketing-ops-auto-followup', scheduleLabel: 'every 6 hours', description: 'Schedules follow-ups for no-response hot prospects' },
          { name: 'gtm-daily-snapshot', scheduleLabel: 'daily at 02:00 UTC', description: 'Stores daily GTM prospect funnel snapshot' },
          { name: 'proving-ground-hold-release', scheduleLabel: 'hourly', description: 'Re-enters hold prospects into the queued worklist' },
          { name: 'seed-outreach-no-response', scheduleLabel: 'daily', description: 'Marks stale outreach seeds as no_response' },
          { name: 'seed-report-backfill', scheduleLabel: 'daily', description: 'Generates first report version for live seeds' },
          { name: 'gsc-search-demand-ingest', scheduleLabel: 'daily at 9:15 AM UTC', description: 'Pulls Search Console demand into seo_gsc_* and seo_query_signals' },
          { name: 'review-response-scheduler', scheduleLabel: 'every 6 hours', description: 'Review pipeline gates, auto-advance, thread closing' },
          { name: 'recovery-resolution', scheduleLabel: 'every 5 minutes', description: 'Runs pending recovery_resolution prompt executions' },
          { name: 'recovery-orphan-purge', scheduleLabel: 'every hour', description: 'Purges orphaned recovery attachments older than 7 days' },
          { name: 'recovery-delivery-retry', scheduleLabel: 'every 15 minutes', description: 'Retries failed deliveries with backoff' },
          { name: 'supplier-opensource-sync-nightly', scheduleLabel: 'nightly backfill', description: 'Open-source supplier nightly backfill' },
          { name: 'gbp-review-ingestion', scheduleLabel: 'hourly', description: 'Polls Google reviews, refreshes ratings, fires CRM alerts' },
          { name: 'gbp-post-scheduler', scheduleLabel: 'every 5 minutes', description: 'Publishes due scheduled GBP posts' },
          { name: 'clover-stock-sync', scheduleLabel: 'every 15 minutes', description: 'Polls Clover item stock into inventory_items + SWIS local inventory push' },
          { name: 'square-stock-sync', scheduleLabel: 'daily', description: 'Polls Square inventory counts into inventory_items + SWIS local inventory push' },
          { name: 'pos-dirty-flush', scheduleLabel: 'every 15 minutes', description: 'Flushes POS webhook dirty-item queue via Clover stock re-pull + SWIS push' },
          { name: 'flyer-expiry-enforcer', scheduleLabel: 'every 5 minutes', description: 'Transitions flyer windows and releases orphan variants' },
          { name: 'reservation-expiry', scheduleLabel: 'every 15 minutes', description: 'Expires pickup reservations past TTL; releases reserved stock' },
          // Tier B autopilot — declared but NOT scheduled. Flip on via
          // startGbpReviewAutopilot() + GBP_AUTOPILOT_ENABLED (see jobs/gbpReviewAutopilot.ts).
          { name: 'gbp-review-autopilot', scheduleLabel: 'not scheduled — awaiting green light', description: 'Tier B: auto-publishes AI review replies for opted-in tenants' },
        ]);
      } catch (err) {
        logger.error('Failed to declare job catalog', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start GMC scheduled sync (every 6 hours)
      try {
        const { startGMCScheduledSync } = await import('./jobs/gmc-scheduled-sync');
        startGMCScheduledSync();
        logger.info('GMC scheduled sync started (every 6 hours)');
      } catch (err) {
        logger.error('Failed to start GMC scheduled sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start Clover stock sync (every 15 minutes)
      try {
        const { startCloverStockSync } = await import('./jobs/clover-stock-sync');
        startCloverStockSync();
        logger.info('Clover stock sync started (every 15 minutes)');
      } catch (err) {
        logger.error('Failed to start Clover stock sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start reservation expiry (every 15 minutes — §2.7b TTL discipline)
      try {
        const { startReservationExpiryJob } = await import('./jobs/reservation-expiry');
        startReservationExpiryJob();
        logger.info('Reservation expiry job started (every 15 minutes)');
      } catch (err) {
        logger.error('Failed to start reservation expiry job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start Square stock sync (daily)
      try {
        const { startSquareStockSync } = await import('./jobs/square-stock-sync');
        startSquareStockSync();
        logger.info('Square stock sync started (daily)');
      } catch (err) {
        logger.error('Failed to start Square stock sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start POS dirty-item flush (every 15 minutes)
      try {
        const { startPosDirtyFlush } = await import('./jobs/pos-dirty-flush');
        startPosDirtyFlush();
        logger.info('POS dirty-item flush started (every 15 minutes)');
      } catch (err) {
        logger.error('Failed to start POS dirty flush', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start GMC sync retry (every 2 hours)
      try {
        const { startGMCSyncRetry } = await import('./jobs/gmc-sync-retry');
        startGMCSyncRetry();
        logger.info('GMC sync retry started (every 2 hours)');
      } catch (err) {
        logger.error('Failed to start GMC sync retry', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start OAuth token refresh (every hour)
      try {
        const { startOAuthTokenRefresh } = await import('./jobs/oauth-token-refresh');
        startOAuthTokenRefresh();
        logger.info('OAuth token refresh started (every hour)');
      } catch (err) {
        logger.error('Failed to start OAuth token refresh', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start subscription grace period job (daily at midnight)
      try {
        const { startGracePeriodJob } = await import('./jobs/subscription-grace-period');
        startGracePeriodJob();
        logger.info('Subscription grace period job started (daily at midnight)');
      } catch (err) {
        logger.error('Failed to start grace period job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start BSaaS feature renewal job (daily at midnight)
      try {
        const { startBsaasRenewalJob } = await import('./jobs/bsaas-renewal');
        startBsaasRenewalJob();
        logger.info('BSaaS feature renewal job started (daily at midnight)');
      } catch (err) {
        logger.error('Failed to start BSaaS renewal job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Custom-domain sweeper — re-checks pending/verified tenant domains,
      // promotes to active on HTTPS probe success (sprint plan B4/2.3)
      try {
        const { startCustomDomainSweeperJob } = await import('./jobs/custom-domain-sweeper');
        startCustomDomainSweeperJob();
        logger.info('Custom-domain sweeper started (every 15 minutes)');
      } catch (err) {
        logger.error('Failed to start custom-domain sweeper', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start monthly fee summary job (1st of each month at 00:05 UTC) — sends
      // Stripe Connect fee summaries to merchants
      try {
        const { startMonthlyFeeSummaryJob } = await import('./jobs/monthly-fee-summary');
        startMonthlyFeeSummaryJob();
        logger.info('Monthly fee summary job started (1st of each month)');
      } catch (err) {
        logger.error('Failed to start monthly fee summary job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start partner ledger accrual job (1st of each month at 00:10 UTC) —
      // wholesale + rev-share lines for agency partner orgs (§9.4)
      try {
        const { startPartnerLedgerAccrualJob } = await import('./jobs/partner-ledger-accrual');
        startPartnerLedgerAccrualJob();
        logger.info('Partner ledger accrual job started (1st of each month)');
      } catch (err) {
        logger.error('Failed to start partner ledger accrual job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start partner webhook delivery job (every 60s) — outbound §9.1 events
      try {
        const { startPartnerWebhookDeliveryJob } = await import('./jobs/partner-webhook-delivery');
        startPartnerWebhookDeliveryJob();
        logger.info('Partner webhook delivery job started (every 60s)');
      } catch (err) {
        logger.error('Failed to start partner webhook delivery job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start featured products expiry monitor (daily at midnight)
      try {
        const { startFeaturedExpiryMonitor } = await import('./jobs/featured-products-expiry-monitor');
        startFeaturedExpiryMonitor();
        logger.info('Featured products expiry monitor started (daily at midnight)');
      } catch (err) {
        logger.error('Failed to start featured products expiry monitor', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start flyer expiry enforcer (every 5 minutes) — scheduled→published→expired
      try {
        const { startFlyerExpiryEnforcer } = await import('./jobs/flyer-expiry-enforcer');
        startFlyerExpiryEnforcer();
        logger.info('Flyer expiry enforcer started (every 5 minutes)');
      } catch (err) {
        logger.error('Failed to start flyer expiry enforcer', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start featured expiration enforcer (every 5 minutes) — deactivates expired featured_products
      try {
        const { startFeaturedExpirationEnforcer } = await import('./jobs/featured-expiration-enforcer');
        startFeaturedExpirationEnforcer();
        logger.info('Featured expiration enforcer started (every 5 minutes)');
      } catch (err) {
        logger.error('Failed to start featured expiration enforcer', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start featured placement renewal job (daily) — auto-renew, grace period, trial support
      try {
        const { startPlacementRenewalJob } = await import('./jobs/featured-placement-renewal');
        startPlacementRenewalJob();
        logger.info('Featured placement renewal job started (daily)');
      } catch (err) {
        logger.error('Failed to start featured placement renewal job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start directory promotion renewal job (daily) — auto-renew, grace period, expiration
      try {
        const { startPromotionRenewalJob } = await import('./jobs/promotion-renewal');
        startPromotionRenewalJob();
        logger.info('Directory promotion renewal job started (daily)');
      } catch (err) {
        logger.error('Failed to start directory promotion renewal job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start bot product embedding sync (every 12 hours) — gated by platform settings
      try {
        const settings = await prisma.platform_settings_list.findFirst();
        const aiEnabled = (settings?.bot_ai_enabled ?? true) && (settings?.bot_embedding_sync_enabled ?? true);
        if (aiEnabled) {
          const { startBotProductEmbeddingSync } = await import('./jobs/bot-product-embedding-sync');
          await startBotProductEmbeddingSync();
          logger.info('Bot product embedding sync started');
        } else {
          logger.info('Bot product embedding sync skipped (disabled by platform admin)');
        }
      } catch (err) {
        logger.error('Failed to start bot product embedding sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start platform badge sync (every 6 hours) — syncs trending/bestseller/recommended to featured_products
      try {
        const { startPlatformBadgeSync } = await import('./jobs/platform-badge-sync');
        await startPlatformBadgeSync();
        logger.info('Platform badge sync started');
      } catch (err) {
        logger.error('Failed to start platform badge sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start badge rule auto-assign sync (every 4 hours) — evaluates sale/new_arrival/clearance rules
      try {
        const { startBadgeRuleSync } = await import('./jobs/badge-rule-sync');
        await startBadgeRuleSync();
        logger.info('Badge rule sync started');
      } catch (err) {
        logger.error('Failed to start badge rule sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start badge analytics aggregation (every 6 hours) — aggregates badge_events into badge_analytics
      try {
        const { startBadgeAnalyticsSync } = await import('./jobs/badge-analytics-sync');
        await startBadgeAnalyticsSync();
        logger.info('Badge analytics sync started');
      } catch (err) {
        logger.error('Failed to start badge analytics sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start QR analytics aggregation (every 6 hours) — aggregates qr_scan_events into qr_analytics
      try {
        const { startQrAnalyticsSync } = await import('./jobs/qr-analytics-sync');
        await startQrAnalyticsSync();
        logger.info('QR analytics sync started');
      } catch (err) {
        logger.error('Failed to start QR analytics sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start surface-policy audit sweep (nightly) — re-derives policy_flags
      // on un-overridden items so lexicon/retag drift can't reach feeds
      try {
        const { startPolicyAuditSweep } = await import('./jobs/policy-audit-sweep');
        await startPolicyAuditSweep();
        logger.info('Policy audit sweep started');
      } catch (err) {
        logger.error('Failed to start policy audit sweep', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start coupon analytics aggregation (every 6 hours) — aggregates coupon_events into coupon_analytics
      try {
        const { startCouponAnalyticsSync } = await import('./jobs/coupon-analytics-sync');
        await startCouponAnalyticsSync();
        logger.info('Coupon analytics sync started');
      } catch (err) {
        logger.error('Failed to start coupon analytics sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start growth engine daily aggregation (daily) — populates growth_engine_daily_metrics
      try {
        const { startGrowthEngineAggregation } = await import('./jobs/growth-engine-aggregation');
        await startGrowthEngineAggregation();
        logger.info('Growth engine aggregation job started (daily)');
      } catch (err) {
        logger.error('Failed to start growth engine aggregation job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start log purge job (daily at 2 AM UTC)
      try {
        const { startLogPurgeJob } = await import('./jobs/log-purge');
        startLogPurgeJob();
        logger.info('Log purge job started (daily at 2 AM UTC)');
      } catch (err) {
        logger.error('Failed to start log purge job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start gallery analytics aggregation job (daily at 2:00 AM UTC)
      try {
        const { startGalleryAnalyticsSync } = await import('./jobs/gallery-analytics-sync');
        startGalleryAnalyticsSync();
        logger.info('Gallery analytics sync started (daily at 2 AM UTC)');
      } catch (err) {
        logger.error('Failed to start gallery analytics sync', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start gallery events purge job (daily at 2:30 AM UTC — after aggregation)
      try {
        const { startGalleryEventsPurge } = await import('./jobs/gallery-events-purge');
        startGalleryEventsPurge();
        logger.info('Gallery events purge job started (daily, 90-day retention)');
      } catch (err) {
        logger.error('Failed to start gallery events purge job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start abandoned cart recovery job (every 30 minutes)
      try {
        const { startAbandonedCartRecovery } = await import('./jobs/abandoned-cart-recovery');
        startAbandonedCartRecovery();
        logger.info('Abandoned cart recovery job started (every 30 minutes)');
      } catch (err) {
        logger.error('Failed to start abandoned cart recovery job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start Meta catalog sync job (every 6 hours)
      try {
        const { startMetaCatalogSync } = await import('./jobs/meta-catalog-sync');
        startMetaCatalogSync();
        logger.info('Meta catalog sync job started (every 6 hours)');
      } catch (err) {
        logger.error('Failed to start Meta catalog sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start TikTok catalog sync job (every 6 hours)
      try {
        const { startTikTokCatalogSync } = await import('./jobs/tiktok-catalog-sync');
        startTikTokCatalogSync();
        logger.info('TikTok catalog sync job started (every 6 hours)');
      } catch (err) {
        logger.error('Failed to start TikTok catalog sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start supplier CSV sync job (every 6 hours)
      try {
        const { startSupplierCsvSync } = await import('./jobs/supplier-csv-sync');
        startSupplierCsvSync();
        logger.info('Supplier CSV sync job started (every 6 hours)');
      } catch (err) {
        logger.error('Failed to start supplier CSV sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start supplier open-source sync job (hourly incremental + nightly backfill)
      try {
        const { startSupplierOpenSourceSync } = await import('./jobs/supplier-opensource-sync');
        startSupplierOpenSourceSync();
        logger.info('Supplier open-source sync job started (hourly incremental + nightly backfill)');
      } catch (err) {
        logger.error('Failed to start supplier open-source sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start supplier commercial sync job (nightly backfill + Kroger token refresh)
      try {
        const { startSupplierCommercialSync } = await import('./jobs/supplier-commercial-sync');
        startSupplierCommercialSync();
        logger.info('Supplier commercial sync job started (nightly backfill)');
      } catch (err) {
        logger.error('Failed to start supplier commercial sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start supplier auto-sync job (every 1 hour)
      try {
        const { startSupplierAutoSync } = await import('./jobs/supplier-auto-sync');
        startSupplierAutoSync();
        logger.info('Supplier auto-sync job started (every 1 hour)');
      } catch (err) {
        logger.error('Failed to start supplier auto-sync job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start flag expiry cleanup job (daily) — removes stale tenant flag overrides
      try {
        const { startFlagExpiryCleanup } = await import('./jobs/flag-expiry-cleanup');
        startFlagExpiryCleanup();
        logger.info('Flag expiry cleanup job started (daily)');
      } catch (err) {
        logger.error('Failed to start flag expiry cleanup job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start capability MV refresh sweeper (every 1 min) — refreshes
      // mv_tenant_effective_capabilities only when its source tables change
      try {
        const { startCapabilityMvRefresh } = await import('./jobs/capability-mv-refresh');
        startCapabilityMvRefresh();
        logger.info('Capability MV refresh sweeper started (every 1 minute)');
      } catch (err) {
        logger.error('Failed to start capability MV refresh job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start demo tenant expiry job (hourly) — expires demo tenants past their demo_expires_at
      try {
        const { startDemoExpiryJob } = await import('./jobs/demo-tenant-expiry');
        startDemoExpiryJob();
        logger.info('Demo tenant expiry job started (every 1 hour)');
      } catch (err) {
        logger.error('Failed to start demo tenant expiry job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start affiliate click expiry job (daily) — marks pending clicks as expired after 30 days
      try {
        const { startAffiliateClickExpiryJob } = await import('./jobs/affiliate-click-expiry');
        startAffiliateClickExpiryJob();
        logger.info('Affiliate click expiry job started (daily)');
      } catch (err) {
        logger.error('Failed to start affiliate click expiry job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start marketing ops stage auto-advance job (daily) — advances stale 'shown' campaigns to 'lost'
      try {
        const { startMarketingOpsAutoAdvance } = await import('./jobs/marketing-ops-stage-autoadvance');
        startMarketingOpsAutoAdvance();
        logger.info('Marketing ops stage auto-advance job started (daily)');
      } catch (err) {
        logger.error('Failed to start marketing ops auto-advance job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start marketing ops auto-follow-up scheduler (every 6h) — schedules
      // follow-ups for hot prospects whose latest contact was a no-response
      try {
        const { startMarketingOpsAutoFollowUp } = await import('./jobs/marketing-ops-auto-followup');
        startMarketingOpsAutoFollowUp();
        logger.info('Marketing ops auto-follow-up scheduler started');
      } catch (err) {
        logger.error('Failed to start marketing ops auto-follow-up scheduler', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start GTM daily snapshot job (daily at 02:00 UTC) — stores the GTM
      // prospect funnel snapshot for trend charts (migration 425).
      try {
        const { startGtmDailySnapshot } = await import('./jobs/gtm-daily-snapshot');
        await startGtmDailySnapshot();
        logger.info('GTM daily snapshot job started (daily at 02:00 UTC)');
      } catch (err) {
        logger.error('Failed to start GTM daily snapshot job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start proving-ground hold-release job (hourly) — re-enters `hold`
      // prospects into the `queued` worklist once next_touch_at passes
      // (cadence spec §4.6: hold ──due date──▶ queued)
      try {
        const { startProvingGroundHoldRelease } = await import('./jobs/proving-ground-hold-release');
        await startProvingGroundHoldRelease();
        logger.info('Proving-ground hold-release job started (hourly)');
      } catch (err) {
        logger.error('Failed to start proving-ground hold-release job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start seed outreach no-response job (daily) — marks stale
      // outreach_scheduled seeds as no_response after the courtesy window
      try {
        const { startSeedOutreachNoResponseJob } = await import('./jobs/seed-outreach-no-response');
        startSeedOutreachNoResponseJob();
        logger.info('Seed outreach no-response job started');
      } catch (err) {
        logger.error('Failed to start seed outreach no-response job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start Search Console demand ingest job (daily) — feeds the
      // data-driven seeding report (seo_gsc_* / seo_query_signals)
      try {
        const { startGscSearchDemandIngestJob } = await import('./jobs/gsc-search-demand-ingest');
        startGscSearchDemandIngestJob();
        logger.info('Search Console demand ingest job started');
      } catch (err) {
        logger.error('Failed to start Search Console demand ingest job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start seed report backfill job (daily) — generates a first report
      // version for live seeds that have no published report, so the public
      // preview endpoint and report QR kit work without a manual refresh
      try {
        const { startSeedReportBackfillJob } = await import('./jobs/seed-report-backfill');
        startSeedReportBackfillJob();
        logger.info('Seed report backfill job started');
      } catch (err) {
        logger.error('Failed to start seed report backfill job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start review response scheduler (every 6h) — checks gates, auto-advances
      // stages, closes stale threads, promotes closed pipelines to monitoring
      try {
        const { startReviewResponseScheduler } = await import('./jobs/review-response-scheduler');
        startReviewResponseScheduler();
        logger.info('Review response scheduler started');
      } catch (err) {
        logger.error('Failed to start review response scheduler', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start recovery resolution scheduler (every 5min) — polls for pending
      // recovery_resolution prompt executions, runs the Recovery AI Agent,
      // and purges orphan attachments from expired unsubmitted intakes
      try {
        const { startRecoveryResolutionJob } = await import('./jobs/recovery-resolution');
        startRecoveryResolutionJob();
        logger.info('Recovery resolution scheduler started');
      } catch (err) {
        logger.error('Failed to start recovery resolution scheduler', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start recovery delivery retry scheduler (every 15min) — polls for
      // failed/retrying delivery entries and re-attempts delivery with
      // exponential backoff (max 3 attempts)
      try {
        const { startRecoveryDeliveryRetryJob } = await import('./jobs/recovery-delivery-retry');
        startRecoveryDeliveryRetryJob();
        logger.info('Recovery delivery retry scheduler started');
      } catch (err) {
        logger.error('Failed to start recovery delivery retry scheduler', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start GBP review ingestion job (hourly) — polls Google reviews.list,
      // upserts into gbp_reviews, refreshes cached aggregate rating, fires
      // gbp_new_review CRM alerts for new reviews
      try {
        const { startGbpReviewIngestion } = await import('./jobs/gbpReviewIngestion');
        startGbpReviewIngestion();
        logger.info('GBP review ingestion job started (hourly)');
      } catch (err) {
        logger.error('Failed to start GBP review ingestion job', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }

      // Start GBP post scheduler (every 5min) — publishes due SCHEDULED posts
      // to Google Business Profile. Only processes tenants with
      // gbp_posts_scheduler entitlement.
      try {
        const { startGbpPostScheduler } = await import('./jobs/gbpPostScheduler');
        startGbpPostScheduler();

        // Social post scheduler (every 5min) — publishes due SCHEDULED rows
        // to connected social surfaces via the adapter registry.
        const { startSocialPostScheduler } = await import('./jobs/socialPostScheduler');
        startSocialPostScheduler();

        // Meta token refresh (every 6h) — user token + Threads surface tokens
        const { startMetaTokenRefresh } = await import('./jobs/metaTokenRefresh');
        startMetaTokenRefresh();

        // LinkedIn token refresh (every 6h) — member OAuth tokens
        const { startLinkedInTokenRefresh } = await import('./jobs/linkedinTokenRefresh');
        startLinkedInTokenRefresh();

        // Model-B access drift — daily admins.list sweep on managed locations
        const { initializeGbpAdminDriftJob } = await import('./jobs/gbpAdminDrift');
        initializeGbpAdminDriftJob();
        logger.info('GBP post scheduler started (every 5min)');
      } catch (err) {
        logger.error('Failed to start GBP post scheduler', undefined, { error: { name: err instanceof Error ? err.name : 'Error', message: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined } });
      }
    });

    // Handle server errors
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`Port ${port} is already in use`);
      } else {
        logger.error('Server error', undefined, { error: { name: error.name, message: error.message, stack: error.stack } });
      }
      process.exit(1);
    });

    // Graceful shutdown
    process.on('SIGTERM', () => {
      logger.warn('SIGTERM received, shutting down gracefully...');
      server.close(() => {
        logger.info('Server closed');
        process.exit(0);
      });
    });

    // Capture uncaught exceptions — log to all transports (DB, Sentry, console) then exit
    process.on('uncaughtException', (error: Error) => {
      logger.error('uncaughtException', undefined, {
        error: { name: error.name, message: error.message, stack: error.stack },
      });
      // Give transports a moment to flush, then exit
      setImmediate(() => process.exit(1));
    });

    // Capture unhandled promise rejections — log but don't crash (Node 15+ defaults to exit)
    process.on('unhandledRejection', (reason: unknown) => {
      const err = reason instanceof Error ? reason : new Error(String(reason));
      logger.error('unhandledRejection', undefined, {
        error: { name: err.name, message: err.message, stack: err.stack },
      });
    });
  } catch (error) {
    logger.error('Fatal error during server startup', undefined, { error: { name: error instanceof Error ? error.name : 'Error', message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined } });
    process.exit(1);
  }
}

// Export the Express app for Vercel compatibility
export default app;
