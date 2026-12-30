/**
 * Unified Configuration
 *
 * Single source of truth for all environment-based configuration.
 * Route files must use this instead of `process.env` directly.
 *
 * Per docs/API_ROUTE_ARCHITECTURE_SPRINT_PLAN.md Sprint 4.3 and
 * .agents/skills/backend-dev-guidelines (§6 unifiedConfig is the only config source).
 */

class UnifiedConfig {
  private env: Record<string, string | undefined>;

  constructor() {
    this.env = { ...process.env };
  }

  // ─── Environment ──────────────────────────────────────────────────────

  get nodeEnv(): string {
    return this.env.NODE_ENV || 'development';
  }

  get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  get isDevelopment(): boolean {
    return this.nodeEnv === 'development';
  }

  // ─── URLs ─────────────────────────────────────────────────────────────

  get webUrl(): string {
    return this.env.WEB_URL || 'http://localhost:3000';
  }

  get apiUrl(): string {
    return this.env.API_URL || 'http://localhost:8080';
  }

  // ─── Stripe ───────────────────────────────────────────────────────────

  get stripeSecretKey(): string {
    return this.env.STRIPE_SECRET_KEY || '';
  }

  get stripePlatformSecretKey(): string {
    return this.env.STRIPE_PLATFORM_SECRET_KEY || '';
  }

  get stripeWebhookSecret(): string {
    return this.env.STRIPE_WEBHOOK_SECRET || '';
  }

  // ─── PayPal ───────────────────────────────────────────────────────────

  get paypalMode(): string {
    return this.env.PAYPAL_MODE || 'sandbox';
  }

  get paypalWebhookId(): string | undefined {
    return this.env.PAYPAL_WEBHOOK_ID;
  }

  // ─── Google Business ──────────────────────────────────────────────────

  get googleBusinessClientId(): string | undefined {
    return this.env.GOOGLE_BUSINESS_CLIENT_ID;
  }

  get googleBusinessClientSecret(): string | undefined {
    return this.env.GOOGLE_BUSINESS_CLIENT_SECRET;
  }

  get googleBusinessRedirectUri(): string | undefined {
    return this.env.GOOGLE_BUSINESS_REDIRECT_URI;
  }

  /**
   * Tenant id of the platform's own internal tenant (VisibleShelf dogfood
   * tenant) whose google_oauth_accounts_list row holds the PLATFORM's GBP
   * OAuth token — the identity used for model-B managed locations
   * (invitation / platform_claim). Required for the DFY ops surface.
   */
  get gbpPlatformTenantId(): string | undefined {
    return this.env.GBP_PLATFORM_TENANT_ID;
  }

  // ─── Google Maps ──────────────────────────────────────────────────────

  get googleMapsApiKey(): string | undefined {
    // The web geocodes client-side with the NEXT_PUBLIC key; server-side
    // callers (seed geocode-on-write, tenant geocode) reuse it when no
    // dedicated server key exists.
    return this.env.GOOGLE_MAPS_API_KEY ?? this.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
  }

  // ─── HasData (Google Maps ground truth — TOUCH LADDER §14) ────────────

  /**
   * HasData REST API key — powers the optional `google_maps_ground_truth`
   * audit directive (live Maps packet: rating, reviews, owner-response
   * rate, posts). Missing → the directive degrades to
   * `ground_truth: unavailable`; renders are never blocked. Never in
   * source — Doppler local/prd.
   */
  get hasdataApiKey(): string | undefined {
    return this.env.HASDATA_API_KEY;
  }

  // ─── TikTok ───────────────────────────────────────────────────────────

  get tiktokAppSecret(): string {
    return this.env.TIKTOK_APP_SECRET || '';
  }

  // ─── Faire ────────────────────────────────────────────────────────────

  get faireWebhookSecret(): string | undefined {
    return this.env.FAIRE_WEBHOOK_SECRET;
  }

  // ─── Supabase ─────────────────────────────────────────────────────────

  get supabaseUrl(): string {
    return this.env.SUPABASE_URL || '';
  }

  get supabaseServiceRoleKey(): string {
    return this.env.SUPABASE_SERVICE_ROLE_KEY || this.env.SUPABASE_ANON_KEY || '';
  }

  get supabaseAnonKey(): string {
    return this.env.SUPABASE_ANON_KEY || '';
  }

  // ─── Auth0 ────────────────────────────────────────────────────────────

  get auth0Domain(): string {
    return this.env.AUTH0_DOMAIN || '';
  }

  get auth0ClientId(): string {
    return this.env.AUTH0_CLIENT_ID || '';
  }

  get auth0ClientSecret(): string {
    return this.env.AUTH0_CLIENT_SECRET || '';
  }

  get auth0MfaClientId(): string | undefined {
    return this.env.AUTH0_MFA_CLIENT_ID;
  }

  get auth0MfaClientSecret(): string | undefined {
    return this.env.AUTH0_MFA_CLIENT_SECRET;
  }

  // ─── Marketing Ops ────────────────────────────────────────────────────

  get marketingOpsShownStaleDays(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_SHOWN_STALE_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 7;
  }

  // Diagnostic Gallery — IP hash salt for analytics privacy.
  // If unset, ip_hash is stored as null (graceful degradation).
  // Used by GalleryAnalyticsService: SHA-256(ip + salt) — never stores raw IP.
  get galleryIpHashSalt(): string | undefined {
    return this.env.GALLERY_IP_HASH_SALT;
  }

  // Multi-gallery project view (sprint 8.3) — when on, the multi-gallery
  // payload carries the owner-facing project-plan projection. Off = today's
  // gallery unchanged; the field is simply absent from the payload.
  get galleryProjectViewEnabled(): boolean {
    return (this.env.GALLERY_PROJECT_VIEW || '').toLowerCase() === 'true';
  }

  // Prospect (Business Visibility) Report — HMAC signing secret for signed
  // public-report tokens (spec: docs/LocalBiz/WEBSITE_GAP_OWNER_REPORT_SPEC.md
  // §5.1). REQUIRED in production — returns '' there when unset so
  // ProspectReportService can warn/refuse on first use; dev falls back to a
  // fixed value so local mint/verify round-trips without env setup.
  get prospectReportTokenSecret(): string {
    return this.env.PROSPECT_REPORT_TOKEN_SECRET || (this.isProduction ? '' : 'dev-prospect-report-secret');
  }

  // Hot-prospect + auto-follow-up config (Sprint 3)
  get marketingOpsHotProspectThreshold(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_HOT_PROSPECT_THRESHOLD || '', 10);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 10 ? parsed : 7;
  }
  get marketingOpsAutoFollowUpCadenceDays(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_AUTO_FOLLOWUP_CADENCE_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 3;
  }
  get marketingOpsMaxAutoFollowUps(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_MAX_AUTO_FOLLOWUPS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
  }
  get marketingOpsAutoFollowUpSchedulerIntervalHours(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_AUTO_FOLLOWUP_INTERVAL_HOURS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 6;
  }
  get marketingOpsHotProspectConfidenceThreshold(): 'high' | 'medium' | 'low' {
    const v = (this.env.MARKETING_OPS_HOT_PROSPECT_CONFIDENCE_THRESHOLD || '').toLowerCase();
    return v === 'high' || v === 'low' ? v : 'medium';
  }
  get marketingOpsHotProspectSkipNationalChains(): boolean {
    const v = (this.env.MARKETING_OPS_HOT_PROSPECT_SKIP_NATIONAL_CHAINS || '').toLowerCase();
    return v !== 'false' && v !== '0'; // default true
  }
  // Sprint 4 additions — seek audit sync
  get marketingOpsHotProspectSkipMismatchedIdentity(): boolean {
    const v = (this.env.MARKETING_OPS_HOT_PROSPECT_SKIP_MISMATCHED_IDENTITY || '').toLowerCase();
    return v !== 'false' && v !== '0'; // default true
  }
  get marketingOpsHotProspectAutoSyncOnImport(): boolean {
    const v = (this.env.MARKETING_OPS_HOT_PROSPECT_AUTO_SYNC_ON_IMPORT || '').toLowerCase();
    return v !== 'false' && v !== '0'; // default true
  }

  // Review-response pipeline config (Sprint 5 — Option B)
  // Gate: a platform advances to the next stage only when unanswered_count
  // <= threshold AND follow_ups_open = 0 AND response_rate >= target.
  get marketingOpsReviewResponseGateUnansweredThreshold(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_REVIEW_RESPONSE_GATE_UNANSWERED || '', 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 16; // ~10% of 158 Google backlog
  }
  get marketingOpsReviewResponseGateResponseRateTarget(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_REVIEW_RESPONSE_GATE_RATE_TARGET || '', 10);
    return Number.isFinite(parsed) && parsed > 0 && parsed <= 100 ? parsed : 90;
  }
  get marketingOpsReviewResponseFollowUpCadenceDays(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_REVIEW_RESPONSE_FOLLOWUP_CADENCE_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 7;
  }
  get marketingOpsReviewResponseStaleThreadCutoffDays(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_REVIEW_RESPONSE_STALE_CUTOFF_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 90;
  }
  get marketingOpsReviewResponseSchedulerIntervalHours(): number {
    const parsed = parseInt(this.env.MARKETING_OPS_REVIEW_RESPONSE_INTERVAL_HOURS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 6;
  }

  // ─── GBP Autopilot (Tier B review responses) ───────────────────────────
  // Phase 2.5 gate: autopilot is OFF unless explicitly switched on. Even with
  // the flag set, `runAutopilot` still requires the `gbp_ai_response`
  // entitlement AND the merchant's own opt-in (`gbp_autopilot_enabled`).
  get gbpAutopilotEnabled(): boolean {
    const v = (this.env.GBP_AUTOPILOT_ENABLED || '').toLowerCase();
    return v === 'true' || v === '1';
  }
  /** Max reviews autopilot will publish replies for in a single pass. */
  get gbpAutopilotBatchLimit(): number {
    const parsed = parseInt(this.env.GBP_AUTOPILOT_BATCH_LIMIT || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 50) : 5;
  }
  // Default platform priority order (lower = work first). Drives which
  // platform's backlog an operator should tackle first for a campaign.
  get marketingOpsReviewResponsePlatformPriority(): Record<string, number> {
    return {
      google: 1,
      yelp: 2,
      facebook: 3,
      other: 4,
    };
  }

  // ─── Proving Ground cadence (Migration 262) ───────────────────────────
  // Releases `hold` prospects whose nurture date has passed back into the
  // `queued` worklist (spec §4.6: hold ──due date──▶ queued).
  get provingGroundHoldReleaseIntervalHours(): number {
    const parsed = parseInt(this.env.PROVING_GROUND_HOLD_RELEASE_INTERVAL_HOURS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
  }
  get disableProvingGroundHoldReleaseJob(): boolean {
    const v = (this.env.DISABLE_PROVING_GROUND_HOLD_RELEASE_JOB || '').toLowerCase();
    return v === 'true' || v === '1';
  }

  // ─── Seed Outreach Courtesy Window ────────────────────────────────────
  // Config for the post-seed outreach trigger + no-response job.
  get seedOutreachNoResponseDays(): number {
    const parsed = parseInt(this.env.SEED_OUTREACH_NO_RESPONSE_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 14;
  }
  // ─── Search Console demand (data-driven seeding) ─────────────────────
  get gscServiceAccountJsonB64(): string | undefined {
    return this.env.GSC_SERVICE_ACCOUNT_JSON_B64 || undefined;
  }
  get gscSiteUrl(): string {
    return this.env.GSC_SITE_URL || 'sc-domain:visibleshelf.com';
  }
  get gscLookbackDays(): number {
    const parsed = parseInt(this.env.GSC_LOOKBACK_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
  }
  get gscBackfillDays(): number {
    const parsed = parseInt(this.env.GSC_BACKFILL_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 90;
  }
  get disableSeedOutreachTrigger(): boolean {
    const v = (this.env.DISABLE_SEED_OUTREACH_TRIGGER || '').toLowerCase();
    return v === 'true' || v === '1';
  }
  get disableSeedOutreachNoResponseJob(): boolean {
    const v = (this.env.DISABLE_SEED_OUTREACH_NO_RESPONSE_JOB || '').toLowerCase();
    return v === 'true' || v === '1';
  }

  // ─── Seed Report Backfill ─────────────────────────────────────────────
  get disableSeedReportBackfillJob(): boolean {
    const v = (this.env.DISABLE_SEED_REPORT_BACKFILL_JOB || '').toLowerCase();
    return v === 'true' || v === '1';
  }

  // ─── Recovery Management (Recovery Engine Sprint 1) ────────────────────
  // Flat getters matching the marketingOps* pattern. The dispute intake
  // portal is token-gated (no account auth); these config keys drive token
  // TTL, upload guards, and the Recovery AI Agent provider/model selection.

  get recoveryIntakeTokenTtlDays(): number {
    const parsed = parseInt(this.env.RECOVERY_INTAKE_TOKEN_TTL_DAYS || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 7;
  }
  get recoveryMaxAttachmentBytes(): number {
    const parsed = parseInt(this.env.RECOVERY_MAX_ATTACHMENT_BYTES || '', 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 10 * 1024 * 1024; // 10MB
  }
  get recoveryAllowedAttachmentMimes(): string[] {
    const raw = this.env.RECOVERY_ALLOWED_ATTACHMENT_MIMES || '';
    if (!raw) return ['application/pdf', 'image/png', 'image/jpeg'];
    return raw.split(',').map((m) => m.trim()).filter(Boolean);
  }
  get recoveryAiProvider(): string | undefined {
    return this.env.RECOVERY_AI_PROVIDER;
  }
  get recoveryAiModel(): string | undefined {
    return this.env.RECOVERY_AI_MODEL;
  }

  /**
   * Lane-scoped model override for marketing-ops prompt executions
   * (MarketingExecutionService.executeSingle). Same pattern as
   * RECOVERY_AI_MODEL — the resolved provider instance runs this model
   * instead of the platform's bot_chat_model, so analyst-grade prompts
   * (source material, fulfill) can target a stronger model without
   * changing the customer-facing bot. Accepts a universal gateway ID
   * (e.g. 'anthropic/claude-sonnet-4-5') when the gateway is enabled.
   */
  get marketingOpsAiModel(): string | undefined {
    return this.env.MARKETING_OPS_AI_MODEL;
  }

  // ─── Sentry ───────────────────────────────────────────────────────────

  get sentryDsn(): string | undefined {
    return this.env.SENTRY_DSN;
  }

  // ─── Meta/Facebook ────────────────────────────────────────────────────

  get metaAppId(): string | undefined {
    return this.env.META_APP_ID;
  }

  get metaAppSecret(): string | undefined {
    return this.env.META_APP_SECRET;
  }

  get metaWebhookVerifyToken(): string {
    return this.env.META_WEBHOOK_VERIFY_TOKEN || '';
  }

  // ─── Square ───────────────────────────────────────────────────────────

  get squareAccessToken(): string | undefined {
    return this.env.SQUARE_ACCESS_TOKEN;
  }

  get squareEnvironment(): string {
    return this.env.SQUARE_ENVIRONMENT || 'sandbox';
  }

  // ─── Clover ───────────────────────────────────────────────────────────

  get cloverAppId(): string | undefined {
    return this.env.CLOVER_APP_ID;
  }

  get cloverAppSecret(): string | undefined {
    return this.env.CLOVER_APP_SECRET;
  }

  // ─── Email ────────────────────────────────────────────────────────────

  get smtpHost(): string | undefined {
    return this.env.SMTP_HOST;
  }

  get smtpPort(): number {
    return parseInt(this.env.SMTP_PORT || '587');
  }

  get smtpUser(): string | undefined {
    return this.env.SMTP_USER;
  }

  get smtpPassword(): string | undefined {
    return this.env.SMTP_PASSWORD;
  }

  // ─── Google Merchant ──────────────────────────────────────────────────

  get googleMerchantId(): string | undefined {
    return this.env.GOOGLE_MERCHANT_ID;
  }

  // ─── Image Search ─────────────────────────────────────────────────────

  get googleCustomSearchApiKey(): string | undefined {
    return this.env.GOOGLE_CUSTOM_SEARCH_API_KEY;
  }

  get googleCustomSearchEngineId(): string | undefined {
    return this.env.GOOGLE_CUSTOM_SEARCH_ENGINE_ID;
  }

  // ─── AWS ──────────────────────────────────────────────────────────────

  get awsRegion(): string {
    return this.env.AWS_REGION || 'unknown';
  }

  // ─── Vercel ───────────────────────────────────────────────────────────

  get vercelAutomationBypassSecret(): string | undefined {
    return this.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  }

  // Vercel Domains API — tenant custom domains (CUSTOM_DOMAINS_SPRINT_PLAN §2.1).
  // All three are required for domain attachment/verification; absent values
  // must surface as a typed vercel_unconfigured failure, never a crash.
  get vercelApiToken(): string | undefined {
    return this.env.VERCEL_API_TOKEN;
  }

  get vercelProjectId(): string | undefined {
    return this.env.VERCEL_PROJECT_ID;
  }

  get vercelTeamId(): string | undefined {
    return this.env.VERCEL_TEAM_ID;
  }

  // ─── AI Gateway (Vercel) ────────────────────────────────────────────────

  get aiGatewayUrl(): string {
    return this.env.AI_GATEWAY_URL || 'https://ai-gateway.vercel.sh/v1';
  }

  get aiGatewayApiKey(): string | undefined {
    return this.env.AI_GATEWAY_API_KEY || this.env.VERCEL_AI_GATEWAY_TOKEN || this.env.AI_GATEWAY_SECRET;
  }

  get aiGatewayEnabled(): boolean {
    const v = (this.env.AI_GATEWAY_ENABLED || '').toLowerCase();
    return v === 'true' || v === '1';
  }

  get aiGatewayDefaultChatModel(): string {
    return this.env.AI_GATEWAY_DEFAULT_CHAT_MODEL || 'openai/gpt-4o-mini';
  }

  get aiGatewayDefaultEmbeddingModel(): string {
    return this.env.AI_GATEWAY_DEFAULT_EMBEDDING_MODEL || 'openai/text-embedding-3-small';
  }

  // ─── Platform URL ─────────────────────────────────────────────────────

  get platformUrl(): string {
    return this.env.PLATFORM_URL || 'http://localhost:3000';
  }

  // ─── Frontend URL (alias) ─────────────────────────────────────────────

  get frontendUrl(): string {
    return this.env.FRONTEND_URL || this.webUrl;
  }

  get webBaseUrl(): string {
    return this.env.WEB_BASE_URL || this.webUrl;
  }

  // ─── PayPal (extended) ────────────────────────────────────────────────

  get paypalClientId(): string | undefined {
    return this.env.PAYPAL_CLIENT_ID;
  }

  get paypalClientSecret(): string | undefined {
    return this.env.PAYPAL_CLIENT_SECRET;
  }

  // ─── Square (extended) ────────────────────────────────────────────────

  get squareLocationId(): string | undefined {
    return this.env.SQUARE_LOCATION_ID;
  }

  get squareWebhookSignatureKey(): string | undefined {
    return this.env.SQUARE_WEBHOOK_SIGNATURE_KEY;
  }

  // ─── Clover (extended) ────────────────────────────────────────────────

  get cloverUseRealApi(): boolean {
    return this.env.CLOVER_USE_REAL_API === 'true';
  }

  // ─── Sentry (extended) ────────────────────────────────────────────────

  get sentryApiToken(): string | undefined {
    return this.env.SENTRY_API_TOKEN;
  }

  get sentryOrgSlug(): string | undefined {
    return this.env.SENTRY_ORG_SLUG;
  }

  // ─── Email (extended) ─────────────────────────────────────────────────

  get emailProvider(): string {
    return this.env.EMAIL_PROVIDER || 'console';
  }

  get emailFrom(): string {
    return this.env.EMAIL_FROM || 'noreply@visibleshelf.com';
  }

  get emailReplyTo(): string {
    return this.env.EMAIL_REPLY_TO || 'claims@visibleshelf.com';
  }

  get emailBilling(): string {
    return this.env.EMAIL_BILLING || 'billing@visibleshelf.com';
  }

  get emailOrders(): string {
    return this.env.EMAIL_ORDERS || 'orders@visibleshelf.com';
  }

  get emailAdmin(): string {
    return this.env.EMAIL_ADMIN || 'admin@visibleshelf.com';
  }

  /**
   * Catch-all inbox that receives a copy of every platform intake ticket
   * (Requests Hub). Optional — when unset the intake notifier resolves the
   * address from email_configuration_list ('intake' then 'general').
   */
  get emailIntake(): string | undefined {
    return this.env.PLATFORM_INTAKE_EMAIL || this.env.EMAIL_INTAKE || undefined;
  }

  /** Catch-all support/lead address — from + replyTo for lead-intake acknowledgements. */
  get emailSupport(): string {
    return this.env.EMAIL_SUPPORT || 'support@visibleshelf.com';
  }

  get emailFromName(): string {
    return this.env.EMAIL_FROM_NAME || 'VisibleShelf';
  }

  // ─── Upload ───────────────────────────────────────────────────────────

  get uploadDir(): string {
    return this.env.UPLOAD_DIR || '';
  }

  // ─── Encryption ───────────────────────────────────────────────────────

  get encryptionKey(): string {
    return this.env.ENCRYPTION_KEY || 'your-32-character-secret-key-here!!';
  }

  // ─── Image Search APIs ────────────────────────────────────────────────

  get unsplashAccessKey(): string {
    return this.env.UNSPLASH_ACCESS_KEY || '';
  }

  get pexelsApiKey(): string {
    return this.env.PEXELS_API_KEY || '';
  }

  // ─── Quick Start ──────────────────────────────────────────────────────

  get quickStartProductLimit(): number {
    return parseInt(this.env.QUICK_START_PRODUCT_LIMIT || '500', 10);
  }

  // ─── Database ─────────────────────────────────────────────────────────

  get databaseUrl(): string {
    return this.env.DATABASE_URL || '';
  }

  // ─── App Version ──────────────────────────────────────────────────────

  get appVersion(): string {
    return this.env.npm_package_version || '1.0.0';
  }

  // ─── Generic getter for any env var not yet typed ─────────────────────

  get(key: string): string | undefined {
    return this.env[key];
  }

  getOrThrow(key: string): string {
    const value = this.env[key];
    if (!value) {
      throw new Error(`Configuration missing: ${key}`);
    }
    return value;
  }
}

export const unifiedConfig = new UnifiedConfig();
