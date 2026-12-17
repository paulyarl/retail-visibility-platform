# GTM Prospect Dashboard — Marketing Ops Module

**Status:** Decisions Resolved — Ready for Implementation
**Date:** 2026-12-17
**Owner:** Eng Lead + Marketing Ops
**Module:** Marketing Ops (read-only aggregator over `MarketingProspectQueueService`, `ProspectCommunicationService`, `SeedFunnelAnalyticsService`, `DirectoryPresenceTrafficService`, `DirectoryPresenceAnalyticsService` + manual inbound-touch capture)
**Decisions log:** §10 (resolved 2026-12-17)
**Implementation status (2026-12-17):** Phases 1–5 implemented.
- **API:** migrations 423 (`mkt_inbound_touches`), 424 (`partner_referral` CHECK), 425 (`mkt_gtm_daily_snapshots`) — all applied to stg + prd and verified; Prisma models regenerated; `GtmDashboardService` (`getDashboard`, `getSummary`, `exportCsv`, `snapshotDaily`, `getTrends`); `POST /prospects/:id/inbound-touches`; timeline extensions (`include`, inbound events, `direction`, `logged_at`); routes `/gtm/dashboard`, `/gtm/dashboard/export`, `/gtm/dashboard/trends`; `gtm-daily-snapshot` job (daily 02:00 UTC) wired into `index.ts` job registry + startup.
- **Web:** page at `/settings/admin/marketing-ops/gtm` + nav entry; 8 cards + secondary strip + 30-day trend sparklines + source attribution panel; filter bar (date/preset/source/status/claim/assigned/search) + saved views (localStorage) + column picker; server-sorted/paged table with row checkboxes + bulk "Log touch for selected" (outbound/inbound) modal; desktop table + mobile card stack; timeline drawer with detail block + claim-funnel visual; inbound toggle in `ProspectTouchLogModal` (queue list/board + GTM row/drawer); `partner_referral` badge/filter; 60s auto-refresh toggle; `/` search focus + `Esc` close overlays.
- **Shared:** `ProspectTimelineEvents` extracted and reused by the communications page and the GTM drawer.

---

## 1. Purpose

A single unified dashboard at `/settings/admin/marketing-ops/gtm` that merges **all prospect touchpoints** — from initial queue entry through claim, paid conversion, and ongoing engagement — so GTM leadership can answer:

- "Where is every prospect in the funnel right now?"
- "Which prospects need outreach *today*?"
- "What's our claim→converted rate by source?"
- "Are we losing prospects at a specific stage?"

**Positioning vs existing surfaces** (do not duplicate):

| Surface | Owns |
|---|---|
| `/settings/admin/marketing-ops` (`MarketingCampaignService.getDashboardStats`) | Campaign pipeline / revenue overview |
| `/settings/admin/directory/funnel` (`SeedFunnelAnalyticsService`) | Seed cohort funnel (invited → claimed → converted → retained) |
| `/settings/admin/marketing-ops/communications` (`ProspectCommunicationService`) | Per-prospect communication timeline |
| **`/settings/admin/marketing-ops/gtm` (this spec)** | Prospect-level operational worklist + windowed outreach/engagement + funnel rollups, joining the above |

The timeline drawer on this page **reuses** the existing prospect timeline (see §3.5) — no second timeline contract.

**Scope note (decided 2026-12-17):** the dashboard is read-only except for **manual inbound-touch logging** (`mkt_inbound_touches`, §2.3) and `source_kind = 'partner_referral'` attribution — both in MVP. External inbound ingestion (email/SMS webhooks) remains out of scope.

---

## 2. Data Sources (verified against `apps/api/prisma/schema.prisma`)

### 2.1 Tables and actual columns

| Table | Columns used | Notes |
|---|---|---|
| `mkt_prospect_queue` | `id`, `business_name`, `title`, `category`, `city`, `state`, `source_kind`, `source_campaign_id`, `status`, `priority`, `assigned_to`, `assigned_at`, `processed_campaign_id`, `seed_id`, `proving_ground_id`, `business_snapshot` (JSONB), `verification` (JSONB), `next_touch_at`, `created_at`, `updated_at` | `business_name` is a top-level nullable column (not only inside the snapshot). `business_snapshot` carries `phone`, `email`, `website`, `address`, `hours`, `manually_contacted_at`, `campaign_verified_at`. **No** `contacted_at` / `contacted` / `contact_source` / `business_prospect_id` columns — see §2.4. `assigned_to` / `assigned_at` already exist. |
| `directory_seed_outreach_touches` | `id`, `seed_id`, `tenant_id`, `channel`, `outcome`, `notes`, `operator_id`, `occurred_at`, `recording_url`, `recording_duration_seconds`, `metadata` (JSONB) | Timestamp column is `occurred_at` (not `contacted_at`). Channel CHECK (migration 422): `call`, `email`, `sms`, `mail`, `form`, `referral`, `visit`, `messenger`, `whatsapp`, `other`. |
| `mkt_outreach_log` | `id`, `campaign_id`, `contact_channel`, `contact_date` (`@db.Date`), `created_at`, `outcome`, `notes`, `call_details` (JSONB), `delivery_status`, `contacted_by`, `message_subject`, `message_snapshot`, `stage_at_time`, `follow_up_date`, `follow_up_completed_at` | `contact_date` is a **date** (no time). Existing behavior: queue decoration uses `created_at` for `last_contact_at`, while `ProspectCommunicationService` uses `contact_date` for the timeline's `occurred_at` — keep both as-is and add `logged_at = created_at` (§3.5) rather than changing `occurred_at`. `contact_channel` vocabulary (`MarketingOutreachService.ContactChannel`): `phone`, `email`, `website`, `social`, `whatsapp`, `in_person`, `other`. `delivery_status='pending'` rows are unsent drafts and are **excluded** from contact counts (matching `ProspectCommunicationService`). No `direction` column — inbound lives in `mkt_inbound_touches` (§2.3). |
| `mkt_inbound_touches` (**new, migration 423**) | `id`, `prospect_id` (→ `mkt_prospect_queue.id`, NOT NULL, cascade), `seed_id`, `campaign_id`, `channel`, `outcome`, `contact_name`, `contact_email`, `contact_phone`, `message`, `occurred_at`, `logged_by`, `created_at`, `updated_at` | Manual inbound logging in MVP (§2.3). `mkt_outreach_log.campaign_id` is NOT NULL, so pre-campaign replies cannot live there; this table is queue-anchored and covers both pre- and post-campaign inbound. Channel CHECK: `phone`, `email`, `sms`, `form`, `website`, `social`, `whatsapp`, `messenger`, `other` (canonical inbound vocabulary). `outcome` CHECK: `interested`, `not_interested`, `question`, `callback_requested`, `opt_out`, `spam`, `other`. |
| `directory_claim_requests` | `id`, `seed_id`, `tenant_id`, `token_id`, `customer_id`, `customer_email`, `status`, `submitted_at`, `reviewed_at`, `reviewed_by`, `rejection_reason` | Status CHECK (migration 246): `pending`, `approved`, `rejected`, `withdrawn` — **no `converted`**. `reviewed_at` is stamped on both approve and reject (`DirectoryClaimService`), so `claim_approved_at = reviewed_at WHERE status='approved'`. `seed_id` is **not unique** — use the latest request per seed (`ORDER BY submitted_at DESC, id DESC LIMIT 1`). |
| `directory_claim_tokens` | `id`, `seed_id`, `tenant_id`, `created_at`, `consumed_at` | `claim_token_created_at` = `created_at` joined via `directory_claim_requests.token_id`. |
| `directory_presence_seeds` | `id`, `tenant_id` (**UNIQUE**), `listing_id`, `category`, `city`, `state`, `status`, `seed_fidelity`, `published_at`, `invited_at`, `claimed_at`, `created_at` | `tenant_id` is the engagement join key. Statuses (app-enforced allowlist, no DB CHECK): `draft`, `published`, `invited`, `claimed`, `suppressed`. `seed_fidelity` CHECK: `aligned`, `thin`, `misaligned`, `unknown`. **No `listing_origin` column** — that lives on `directory_listings_list`. |
| `directory_listings_list` | `id`, `slug`, `listing_origin`, `business_name`, `phone`, `email`, `website`, `is_published` | Joined via `directory_presence_seeds.listing_id` for `listing_slug` and `listing_origin` (values include `claimed`, `directory_seed`, `owner_submitted`). |
| `mkt_campaigns_list` | `id`, `title`, `business_name`, `category`, `city`, `state`, `stage`, `scope`, `campaign_category`, `repair_track`, `business_prospect_id`, `parent_campaign_id`, `date_entered`, `date_paid`, `date_tenant_onboarded`, `tenant_id`, `assigned_to`, `last_contacted_at`, `next_follow_up_at` | **No `pipeline` column** — derive `campaign_pipeline` (`review` \| `recovery`) with the existing rule in `pipelineForCampaign` (`apps/web/src/components/marketing-ops/prospectQueueStageMaps.ts`): `campaign_category === 'recovery_management'` → `recovery`; `campaign_category === 'profile_repair' && repair_track === 'escalated'` → `recovery`; else `review`. The helper exists **only in web today** — add an API-side copy or move it to a shared module so the two cannot drift. |
| `directory_seed_campaign_links` | `seed_id`, `campaign_id`, `link_role` | Business-scope campaigns spawned from a seed **do not set** `mkt_prospect_queue.processed_campaign_id`; they are linked here. The campaign set for a prospect = processed campaign ∪ seed-linked `scope='business'` campaigns ∪ siblings sharing `business_prospect_id` (`scope='business'`). |
| `user_behavior_simple` | `entity_type='store'`, `page_type='directory_detail'`, `entity_id` (= `seed.tenant_id`), `session_id`, `duration_seconds`, `timestamp`, `context->>'surface'`, `context->>'listing_origin'`, `context->>'entry_source'`, `context->>'referrer_shelf'` | Page views for the directory surfaces. |
| `directory_presence_events` | `id`, `tenant_id`, `listing_id`, `slug`, `session_id`, `event_type`, `surface`, `entity_ref`, `detail`, `dwell_ms`, `created_at` | Event types: `listing_viewed`, `shelf_viewed`, `listing_clicked`, `claim_clicked`, `storefront_clicked`, `call_clicked`, `directions_clicked`, `filter_applied`, `session_heartbeat`, `session_end`. `qr_scanned` is **reserved / never written** — do not use it. `detail` is `VarChar(255)`. |
| `qr_scan_events` | `id`, `tenant_id`, `source`, `surface`, `consumer`, `product_id`, `session_id`, `created_at` | Authoritative QR scans (replaces `directory_presence_events.qr_scanned`). Claim-invite scans use `surface IN ('claim_invite','claim_invite_walkin','claim_invite_social','claim_invite_email')`, `consumer='merchant'`, and `tenant_id` resolved from the claim token's seed (invalid tokens fall back to `tenant_id='platform'` and are excluded by the prospect-tenant join). Flyer/catalog/report QRs carry other surfaces/`product_id` — out of scope for the prospect metric. |
| `tenants` + `subscription_tiers_list` | `tenants.id`, `subscription_tier`, `subscription_status`, `is_demo`; `subscription_tiers_list.tier_key`, `price_monthly` | Claim approval sets `subscription_status='active'` even for the free gateway tier (`DirectoryClaimService`), so **paid = `subscription_status='active'` AND `is_demo IS NOT TRUE` (column is nullable) AND `price_monthly > 0`**, joined on `subscription_tiers_list.tier_key = tenants.subscription_tier`. The free gateway tier (`directory_presence`) has no `subscription_tiers_list` row, so the inner join excludes it. `price_monthly` is `Decimal(10,2)` → MRR cents = `price_monthly * 100`. |
| `SeedFunnelAnalyticsService` | cohort metrics: `claimed`, `claimed_30d`, `converted`, `paid` (alias of converted), `retention_90d` | Delegated source for the claim→converted rate — do not re-derive. |

### 2.2 Enums (verified)

- `mkt_prospect_queue.status` CHECK (migration 310): `intake`, `queued`, `verify_then_outreach`, `campaign_created`, `dismissed`, `hold`, `in_thread` (matches `MarketingProspectQueueService.ProspectStatus`).
- `mkt_prospect_queue.source_kind` CHECK: migration 310 set plus **`partner_referral`** added by **migration 424** (decision §10). Full set: `category_analysis`, `city_category_audit`, `scan_unmatched`, `manual`, `intelligence_seek`, `directory_lead_gen`, `category_identification`, `public_suggestion`, `gold_standard_candidate`, `owner_submission`, `partner_referral`. The app type `ProspectSourceKind` also declares `search_batch`, which is **not** in the DB CHECK (pre-existing drift — group by the DB set; see §12).
- `directory_claim_requests.status`: `pending`, `approved`, `rejected`, `withdrawn`.

### 2.3 New schema (migrations 423–424, Phase 1)

Migration numbering: Phase 1 lands `423_mkt_inbound_touches.sql` and `424_prospect_queue_partner_referral.sql`; the Phase 4 snapshot table takes the next free number at implementation time (see §6.1 — `425` if no other migration lands first). All migrations idempotent; regenerate Prisma after (`doppler run --config local -- pnpm prisma db pull` + `pnpm prisma generate`).

```sql
-- 423_mkt_inbound_touches.sql
CREATE TABLE IF NOT EXISTS mkt_inbound_touches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prospect_id VARCHAR(255) NOT NULL REFERENCES mkt_prospect_queue(id) ON DELETE CASCADE,
  seed_id VARCHAR(60),
  campaign_id VARCHAR(255),
  channel VARCHAR(20) NOT NULL
    CHECK (channel IN ('phone','email','sms','form','website','social','whatsapp','messenger','other')),
  outcome VARCHAR(40) NOT NULL
    CHECK (outcome IN ('interested','not_interested','question','callback_requested','opt_out','spam','other')),
  contact_name VARCHAR(200),
  contact_email VARCHAR(255),
  contact_phone VARCHAR(40),
  message TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  logged_by VARCHAR(255) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mit_prospect_occurred ON mkt_inbound_touches (prospect_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_mit_occurred ON mkt_inbound_touches (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_mit_seed ON mkt_inbound_touches (seed_id);

-- 424_prospect_queue_partner_referral.sql
ALTER TABLE mkt_prospect_queue DROP CONSTRAINT IF EXISTS chk_prospect_queue_source_kind;
ALTER TABLE mkt_prospect_queue ADD CONSTRAINT chk_prospect_queue_source_kind
  CHECK (source_kind IN (
    'category_analysis','city_category_audit','scan_unmatched','manual','intelligence_seek',
    'directory_lead_gen','category_identification','public_suggestion','gold_standard_candidate',
    'owner_submission','partner_referral'
  ));
```

### 2.4 Derived fields (not columns)

`contacted`, `contact_source`, and `last_contact_at` are **computed at read time** by `MarketingProspectQueueService.list()`'s decoration: latest of campaign-log timestamp, seed-touch timestamp, `verification.resolved_at` / `business_snapshot.campaign_verified_at`, and `business_snapshot.manually_contacted_at`; `contact_source = 'log' | 'verify' | 'manual'`. The GTM service must use the **same semantics** — extract the decoration into a shared helper or replicate it exactly. Do **not** call `MarketingProspectQueueService.list()` for the paginated slice: it accepts only `limit` (no offset/sort/search/claim/views filters) and would load the whole queue. Do not invent a `'seed_touch'` value; seed touches fold into `'log'`.

---

## 3. API Specification

### 3.1 Endpoint

```
GET /api/admin/marketing-ops/gtm/dashboard
```

**Auth:** `authenticateToken` + `requirePlatformAdmin` — the router-level middleware already applied to `apps/api/src/routes/marketing-ops.ts` (lines 240–241). This is a platform-admin surface in MVP; the page also sits under `AdminGuard` (`PLATFORM_ADMIN_ONLY`). See §7.

### 3.2 Query Parameters

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `date_from` | ISO8601 | 30d ago | Window start for **activity** metrics (`outbound_touches`, channel counts, views, dwell, CTR, QR scans, recordings) |
| `date_to` | ISO8601 | now | Window end for activity metrics |
| `source_kind` | enum | all | One of the DB CHECK values in §2.2 |
| `status` | enum | all | `intake`, `queued`, `verify_then_outreach`, `in_thread`, `hold`, `campaign_created`, `dismissed` (comma-separated list allowed) |
| `claim_status` | enum | all | Status of the **latest** `directory_claim_requests` row per seed: `pending`, `approved`, `rejected`, `withdrawn` |
| `assigned_to` | string | all | `mkt_prospect_queue.assigned_to` filter: a user id, `me` (resolves to the caller's `req.user.id`), or `unassigned` (NULL). Decided in MVP (§10). |
| `preset` | enum | — | `needs_outreach` \| `stale_7d` \| `hot_claims` \| `no_campaign` \| `engaged_no_claim` — evaluated **server-side** (see §4.4) |
| `search` | string | — | Matches `business_name`, `title`, `city` (ILIKE) OR `business_snapshot->>'email'` OR `business_snapshot->>'phone'` (ILIKE). No GIN index exists on `business_snapshot` — this is a sequential scan (acceptable at current queue size; add an index if the table grows). |
| `page` | int | 1 | Pagination |
| `page_size` | int | 50 | Max 200 |
| `sort` | string | `next_touch_at` | Whitelist: `business_name`, `category`, `city`, `status`, `source_kind`, `next_touch_at`, `last_contact_at`, `created_at`, `claim_status`, `views_30d` |
| `order` | enum | `asc` | `asc`, `desc` |

**Sorting is server-side.** `last_contact_at`, `claim_status`, and `views_30d` are computed — sort on SQL expressions (latest of the touch/log timestamps; latest claim request status; 30d view count subquery), not in JS, because `page_size` pagination slices before enrichment. `contacted_at` is not a valid sort key (the column does not exist).

### 3.3 Response Shape

```typescript
interface GtmDashboardResponse {
  summary: GtmSummary;
  prospects: GtmProspectRow[];
  pagination: { page: number; page_size: number; total: number; total_pages: number };
}

type ChannelCounts = Record<
  'phone' | 'email' | 'sms' | 'mail' | 'form' | 'referral' | 'in_person'
  | 'website' | 'social' | 'whatsapp' | 'messenger' | 'other',
  number
>; // every key always present, zero-filled

interface GtmSummary {
  // Current state — respects status/source_kind/claim_status/search/preset filters,
  // ignores date_from/date_to.
  cohort: {
    total_prospects: number;
    by_status: Record<ProspectStatus, number>;
    by_source_kind: Record<ProspectSourceKind, number>;
    claims_pending: number;
    claims_approved: number;
    claims_rejected: number;
    claims_withdrawn: number;
  };

  // Windowed by date_from/date_to, scoped to the same prospect filter set.
  // Direction split (decided §10): inbound is first-class in MVP.
  activity: {
    outbound_touches: number;   // seed touches + campaign logs, delivery_status != 'pending'
    inbound_touches: number;    // mkt_inbound_touches rows in window
    outbound_channels: ChannelCounts;
    inbound_channels: ChannelCounts;
    recordings: number;         // outbound touches/logs with a non-null recording URL (inbound rows have no recording field)
    total_views: number;
    unique_sessions: number;    // COUNT(DISTINCT session_id) — may be < views when session_id is null
    avg_dwell_seconds: number | null;  // AVG(user_behavior_simple.duration_seconds)
    ctr_percent: number | null;        // see metric table
    qr_scans: number;           // qr_scan_events (claim-invite surfaces)
  };

  // Current state — global (not filter-scoped).
  pipeline: {
    active_campaigns: number;   // same active-stage definition as MarketingCampaignService.getDashboardStats
    paid_subscriptions: number; // active tenants, price_monthly > 0, is_demo IS NOT TRUE
    mrr_cents: number;          // Σ price_monthly * 100 over paid_subscriptions
  };

  // Cohort funnel — delegated to SeedFunnelAnalyticsService.getCohortFunnel({}).
  // GLOBAL: not scoped by the dashboard's status/source_kind/claim_status/search/date
  // filters (CohortFilters only supports campaignIds/category/city/state/focus).
  claim_cohort: {
    claimed: number;
    converted: number;
    claim_to_converted_rate: number | null; // converted / claimed
    retention_90d: number | null;
  };
}

interface GtmProspectRow {
  // Identity
  prospect_id: string;           // mkt_prospect_queue.id
  business_name: string | null;  // mkt_prospect_queue.business_name
  title: string | null;
  category: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;          // business_snapshot.phone
  email: string | null;          // business_snapshot.email
  website: string | null;        // business_snapshot.website

  // Source
  source_kind: ProspectSourceKind;
  source_campaign_id: string | null;
  source_campaign_name: string | null;

  // Status / claim (latest request per seed)
  status: ProspectStatus;
  latest_claim_request_id: string | null;
  claim_status: ClaimStatus | null;     // pending | approved | rejected | withdrawn
  claim_submitted_at: string | null;    // directory_claim_requests.submitted_at
  claim_approved_at: string | null;     // reviewed_at WHERE status='approved'
  claim_token_created_at: string | null;// directory_claim_tokens.created_at via token_id
  seed_claimed_at: string | null;       // directory_presence_seeds.claimed_at

  // Pipeline linkage
  processed_campaign_id: string | null;
  campaign_stage: string | null;
  campaign_pipeline: 'review' | 'recovery' | null; // derived from campaign_category + repair_track
  campaign_category: string | null;
  business_prospect_id: string | null;
  sibling_count: number;         // other business-scope campaigns sharing business_prospect_id (excludes self)

  // Seed linkage
  seed_id: string | null;
  seed_status: string | null;
  seed_fidelity: string | null;
  listing_id: string | null;
  listing_slug: string | null;   // directory_listings_list.slug via seed.listing_id
  listing_origin: string | null; // directory_listings_list.listing_origin

  // Outreach (decorated — same semantics as MarketingProspectQueueService.list,
  // extended to include inbound touches in last_contact_at / counts)
  last_contact_at: string | null;       // max(outbound contact timestamps, inbound occurred_at, verified/manual flags)
  last_contact_channel: string | null;  // normalized channel of latest contact (inbound included)
  last_contact_outcome: string | null;
  contact_source: 'log' | 'verify' | 'manual' | null; // inbound folds into 'log'
  next_touch_at: string | null;
  contacted: boolean;
  total_touches: number;         // outbound (excl. delivery_status='pending') + inbound
  inbound_touches_total: number;
  last_inbound_at: string | null;
  touches_last_7d: number;       // outbound + inbound
  touches_last_30d: number;      // outbound + inbound
  has_recording: boolean;        // outbound only

  // Engagement (fixed 30d window, independent of date_from/date_to)
  views_30d: number;
  unique_sessions_30d: number;
  avg_dwell_seconds_30d: number | null;
  ctr_30d: number | null;
  shelf_referrals_30d: number;   // user_behavior_simple where context->>'referrer_shelf' IS NOT NULL

  // Timestamps
  created_at: string;
  updated_at: string;
}
```

### 3.4 Metric definitions (normative)

| Metric | Source | Definition |
|---|---|---|
| `total_prospects`, `by_status`, `by_source_kind` | `mkt_prospect_queue` | Current state over the filtered prospect set (suppressed-seed rows **excluded** — matching `ProspectCommunicationService.listProspects`) |
| `claims_*` | `directory_claim_requests` | Count of latest request per seed, grouped by status, over the filtered prospect set |
| `outbound_touches` | both outbound touch tables | Count of rows in window with `delivery_status != 'pending'` (campaign logs) + all seed touches |
| `inbound_touches` | `mkt_inbound_touches` | Count of rows in window for the prospect set (`prospect_id IN (...)`) |
| `outbound_channels` / `inbound_channels` | respective tables | `ChannelCounts` (zero-filled, all keys present): normalized channel (see §5.3) counted over the window. `calls` = `phone`. Inbound rows are already canonical. No `meetings` bucket (no such channel). |
| `recordings` | both outbound touch tables | Non-null `recording_url` / `call_details->>'recording_url'` in window. Inbound rows have no recording field. |
| `total_views` | `user_behavior_simple` | `entity_type='store' AND page_type='directory_detail' AND entity_id = seed.tenant_id` in window |
| `unique_sessions` | `user_behavior_simple` | `COUNT(DISTINCT session_id)` in window |
| `avg_dwell_seconds` | `user_behavior_simple` | `AVG(duration_seconds)` over view rows in window; `null` when no rows |
| `ctr_percent` | `directory_presence_events` | `100 * (claim_clicked + storefront_clicked + call_clicked + directions_clicked) / listing_viewed` in window, over the prospect set's `tenant_id`s; `null` when `listing_viewed = 0`. Entry events (`/places/:slug/events`) stamp `tenant_id = listing.tenant_id` for both seed and claimed listings; shelf events with `tenant_id IS NULL` are excluded. |
| `qr_scans` | `qr_scan_events` | Count in window for the prospect set's `tenant_id`s with `surface LIKE 'claim_invite%'` and `consumer='merchant'` (never `directory_presence_events.qr_scanned`) |
| `active_campaigns` | `mkt_campaigns_list` | Same active-stage list as `MarketingCampaignService.getDashboardStats` |
| `paid_subscriptions` / `mrr_cents` | `tenants` + `subscription_tiers_list` | `subscription_status='active' AND is_demo IS NOT TRUE AND price_monthly > 0`, join `subscription_tiers_list.tier_key = tenants.subscription_tier`; MRR = Σ `price_monthly * 100` |
| `claim_cohort` | `SeedFunnelAnalyticsService` | Delegate to `getCohortFunnel({}).combined.metrics` (`claimed`, `converted`, `retention_90d`); `claim_to_converted_rate = converted / claimed`. **Global — not scoped by dashboard filters.** |

### 3.5 Drill-Down (reuses the existing timeline)

**No second timeline endpoint or event shape.** The row-click drawer calls the existing route, extended with an optional include flag:

```
GET /api/admin/marketing-ops/prospects/:id/timeline?include=claims,engagement
```

- Returns the existing `ProspectTimeline` (`prospect`, `summary`, `events`, `campaigns`) from `ProspectCommunicationService.getTimeline`.
- `ProspectCommunicationEvent.source` gains: `'claim_request' | 'analytics' | 'system' | 'inbound_touch'` (existing: `'campaign_outreach' | 'seed_touch'`).
- Add `direction: 'inbound' | 'outbound' | 'system'` to `ProspectCommunicationEvent`: `campaign_outreach` / `seed_touch` → `outbound`; `inbound_touch` → `inbound`; `claim_request` / `analytics` / `system` → `system`.
- **Inbound events are always included** (not gated by `include` — first-class in MVP): read from `mkt_inbound_touches` by `prospect_id`; `channel` is already canonical; `outcome` labels extended (`interested`, `not_interested`, `question`, `callback_requested`, `opt_out`, `spam`, `other`); `occurred_at = mkt_inbound_touches.occurred_at`; `contacted_by = logged_by`; `notes = message`.
- New events appended when requested: claim lifecycle (`claim_submitted`, `claim_approved`, `claim_rejected`, `claim_withdrawn`) from `directory_claim_requests`; optional engagement (`listing_viewed` rollup or per-day, `claim_clicked`, `call_clicked`, `directions_clicked`, `qr_scan` from `qr_scan_events`).
- Channel normalization stays `ProspectCommunicationService.normalizeChannel` (`call→phone`, `visit→in_person`).
- `include` defaults to empty → existing callers (communications page) are unaffected except for the new always-included inbound events.
- **`occurred_at` compatibility:** keep `occurred_at = contact_date` for campaign-log rows (existing behavior); add `logged_at = created_at` (timestamptz) and use `logged_at` only to order same-day events. Do not repurpose `occurred_at`.
- **Web type update required:** `apps/web/src/services/MarketingOpsService.ts` types `ProspectCommunicationEvent.source` as the strict union `'campaign_outreach' | 'seed_touch'` — widen it with the new sources, add `direction`, and give the communications client a default branch for unknown event types/channels (`messenger`, inbound outcomes).

### 3.6 Inbound Touch Logging (write endpoint — MVP)

```
POST /api/admin/marketing-ops/prospects/:id/inbound-touches
```

- `:id` = queue entry id (`mkt_prospect_queue.id`). Same router-level `authenticateToken` + `requirePlatformAdmin`.
- Body (Zod): `{ channel: InboundChannel, outcome: InboundOutcome, occurred_at?: ISO8601 (default now), contact_name?, contact_email?, contact_phone?, message? }` — enums from §2.3; `message` max 5,000 chars.
- Server stamps `prospect_id`, derives `seed_id` and `campaign_id` from the queue row (`seed_id`, `processed_campaign_id`), and sets `logged_by = req.user.id`.
- Response: `201 { success: true, data: InboundTouch }`; validation errors → 400 `validation_error` (same pattern as other marketing-ops routes).
- **Create only in MVP** — edit/delete deferred (§10).
- Service method: `ProspectCommunicationService.logInboundTouch(prospectId, input, ctx)` (write lives with the communications service; timeline already reads the table).
- Route declared in `marketing-ops.ts` above the catch-all `router.get('/:id', ...)` block (multi-segment `/prospects/:id/inbound-touches` is not shadowed, but follow the file's ordering convention).

---

## 4. Web UI Specification

### 4.1 Route

```
/settings/admin/marketing-ops/gtm
```

- Rendered inside `MarketingOpsPageShell` (breadcrumb: Settings → Admin → Marketing Ops → GTM Prospects).
- Add a `NAV_ITEMS` entry in `apps/web/src/components/marketing-ops/MarketingOpsNavPanel.tsx` (the dashboard Quick Actions grid reuses that list).

### 4.2 Layout

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  GTM Prospect Dashboard                                    [Preset ▼] [Export] │
├─────────────────────────────────────────────────────────────────────────────┤
│  SUMMARY CARDS (8 cards, 2 rows of 4)                                       │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐                        │
│  │Prospects │ │Needs     │ │Outbound  │ │Calls     │                        │
│  │  1,234   │ │Outreach 7│ │   45     │ │   38     │                        │
│  │          │ │          │ │ (30d)    │ │ (30d)    │                        │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘                        │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐                        │
│  │Claims    │ │Claim→Conv│ │Views     │ │CTR       │                        │
│  │Pending 7 │ │Rate 12%  │ │  5,672   │ │  3.2%    │                        │
│  │          │ │(global)  │ │ (30d)   │ │ (30d)    │                        │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘                        │
│  SECONDARY STRIP: Inbound · Emails · SMS · WhatsApp · Messenger · Avg Dwell │
│                   · QR Scans · Active Campaigns · Paid Subscriptions · MRR  │
├─────────────────────────────────────────────────────────────────────────────┤
│  FILTER BAR: [Date: Last 30d ▼] [Source ▼] [Status ▼] [Claim ▼] [Assigned ▼] [Search...] │
├─────────────────────────────────────────────────────────────────────────────┤
│  PROSPECT TABLE (server-sorted, server-paged, row-click → timeline drawer)  │
│  ┌──┬──────────────┬─────────┬────────┬──────────┬────────┬────────┬──────┐ │
│  │  │ Business     │ Source  │ Status │ Last     │ Next   │ Claim  │ 👁   │ │
│  │  │              │         │        │ Touch    │ Action │ Stage  │      │ │
│  ├──┴──────────────┴─────────┴────────┴──────────┴────────┴────────┴──────┤ │
│  │ 1│ Acme Grocery │IntelSeek│Thread  │Call 2d↑  │Call    │—       │ 42   │ │
│  │ 2│ Bob's Market │OwnerSub │Seeded  │Email 1h↑ │Verify  │Invited │ 12   │ │
│  │ 3│ City Mart    │Suggest  │Queued  │—        │Call    │—       │  0   │ │
│  └─────────────────────────────────────────────────────────────────────────┘ │
├─────────────────────────────────────────────────────────────────────────────┤
│  TIMELINE DRAWER (existing ProspectCommunications timeline, §3.5)            │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 4.3 Table Columns

| Column | Key | Sortable | Filter | Notes |
|--------|-----|----------|--------|-------|
| Business | `business_name` | ✓ | Search | Link to seed/campaign |
| Category | `category` | ✓ | Search | |
| City/State | `city`, `state` | ✓ | Search | |
| Source | `source_kind` | ✓ | Select | Badge colored |
| Status | `status` | ✓ | Select | Badge + icon |
| Last Touch | `last_contact_at` | ✓ | — | Relative time |
| Last Channel | `last_contact_channel` | — | — | Icon |
| Next Action | `next_touch_at` | ✓ | — | Overdue = red |
| Claim Stage | `claim_status` | ✓ | Select | Funnel visual |
| Engagement | `views_30d` | ✓ | — | Numeric (sparkline deferred) |
| Actions | — | — | — | 👁 Timeline, 📞 Call, ✉️ Email, 📥 Log inbound |

### 4.4 Filter Presets (server-side `preset` param)

| Preset | Condition (evaluated server-side over the filtered prospect set) |
|--------|---------|
| **Needs Outreach** | `status IN (queued, verify_then_outreach)` AND `next_touch_at IS NOT NULL AND next_touch_at <= now()` |
| **Stale (>7d)** | `last_contact_at < now() - 7d` AND `status NOT IN (dismissed, campaign_created)` |
| **Hot Claims** | latest claim request `status IN (pending, approved)` |
| **No Campaign** | `processed_campaign_id IS NULL` AND `status = 'campaign_created'` |
| **Engaged No Claim** | `views_30d > 10` AND latest claim request is NULL |

Presets cannot be evaluated client-side: with `page_size` pagination only the current page is loaded (unlike the picker's `apps/web/src/lib/prospect-filters.ts`, which filters a fully-loaded list).

### 4.5 Export

```
GET /api/admin/marketing-ops/gtm/dashboard/export
```

- Same query params as §3.2 (ignores `page`/`page_size`), capped at 10,000 rows.
- RFC 4180 CSV escaping (quote fields containing `,`, `"`, or newlines; double embedded quotes).
- `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename=gtm-prospects.csv`.
- Route declared before the catch-all `router.get('/:id', ...)` in `marketing-ops.ts` (multi-segment `/gtm/...` is not shadowed, but keep all `/gtm/*` routes grouped together above it per the file's existing convention).

### 4.6 Inbound Logging UI (MVP)

- Extend the shared **`ProspectTouchLogModal`** (not `LogContactModal`, which is campaign-scoped) with an **outbound / inbound toggle**. Inbound mode posts to §3.6 (`POST /prospects/:id/inbound-touches`); outbound mode keeps the existing prospect-touch behavior unchanged. The toggle is hidden in seed-scoped mode (`seedId` prop).
- Entry points: the GTM dashboard row actions (**Log inbound**) and the queue row (**Inbound** button on list rows; **Inbound** on board worklist cards) — all open the same modal with `initialDirection="inbound"`. Communications page gets the toggle automatically through its existing modal usage.
- Timeline rendering: `EventRow` + channel helpers extracted to `apps/web/src/components/marketing-ops/ProspectTimelineEvents.tsx` and shared by the communications page and the GTM timeline drawer (incl. `messenger`, `claim`, `analytics` channel chips and the Inbound / System badges).
- The dashboard **Inbound** secondary card shows `activity.inbound_touches` (window) and can be clicked to preset the table to rows with `inbound_touches_total > 0` (client-side quick filter over the loaded page only — no new server preset in MVP).
- New `partner_referral` source renders with its own badge in the Source column and select filter (shared `source_kind` badge map).

---

## 5. Service Layer

### 5.1 New Service: `GtmDashboardService`

Location: `apps/api/src/services/marketing/GtmDashboardService.ts` (singleton extending `BaseService`, mirroring `ProspectCommunicationService`).

```typescript
class GtmDashboardService {
  async getDashboard(params: DashboardParams, ctx?: RequestCtx): Promise<GtmDashboardResponse>
  async getSummary(params: DashboardParams, ctx?: RequestCtx): Promise<GtmSummary>
  async exportCsv(params: DashboardParams, ctx?: RequestCtx): Promise<string>
  // private set-based helpers (see §5.2)
}
```

Timeline is **not** in this service — it lives in `ProspectCommunicationService` (extended per §3.5).

Reuse, don't re-implement:
- **Contacted decoration**: same semantics as `MarketingProspectQueueService.list()` (`contacted`, `contact_source`, `last_contact_at`) — extended so inbound touches fold into `last_contact_at` and `contact_source = 'log'`. Extracted into a shared helper or replicated exactly; `list()` itself cannot serve the paginated slice (no offset/sort/search/claim/views filters, only `limit`).
- **Campaign set resolution**: processed campaign ∪ `directory_seed_campaign_links` (business-scope) ∪ siblings sharing `business_prospect_id` — same as `ProspectCommunicationService.getTimeline`.
- **Channel normalization**: `ProspectCommunicationService.normalizeChannel`.
- **Claim cohort**: `SeedFunnelAnalyticsService.getCohortFunnel({})` (`combined.metrics`) — global, not dashboard-filter-scoped.
- **Active campaigns**: `MarketingCampaignService.getDashboardStats` active-stage list.
- **Pipeline derivation:** API reuses the existing exported `pipelineFor()` from `apps/api/src/services/MarketingCampaignService.ts` (already the canonical backend rule). Implementation note (2026-12-17): a root `shared/prospect-pipeline.ts` cannot be imported by the API — `apps/api/tsconfig.json` sets `rootDir: "src"` and `tsc` rejects files outside it (TS6059). Web keeps its mirror `pipelineForCampaign` in `prospectQueueStageMaps.ts`; true TS sharing requires a `packages/*` workspace package (follow-up).
- **Inbound touches**: read `mkt_inbound_touches` in this service; writes go through `ProspectCommunicationService.logInboundTouch` (§3.6).

### 5.2 Data Merging Logic (set-based)

1. **Base:** filtered, sorted, paginated `mkt_prospect_queue` rows. Where possible push filters/sorts into SQL (including `claim_status`, `views_30d`, `preset`, JSONB `search`); at minimum the paginated slice must be determined before enrichment.
2. **Outreach:** grouped queries (`groupBy`) over `directory_seed_outreach_touches` (by `seed_id`) and `mkt_outreach_log` (by `campaign_id` in the resolved campaign-id set, excluding `delivery_status='pending'`). No per-prospect queries.
3. **Claims:** latest `directory_claim_requests` per `seed_id` (`DISTINCT ON (seed_id) ... ORDER BY seed_id, submitted_at DESC, id DESC`) + token `created_at`.
4. **Seeds + listings:** `directory_presence_seeds` by `seed_id` joined to `directory_listings_list` (`slug`, `listing_origin`).
5. **Campaigns:** `mkt_campaigns_list` for processed + seed-linked + siblings; derive `campaign_pipeline`.
6. **Engagement:** grouped aggregates over `user_behavior_simple` (`entity_id = seed.tenant_id`, fixed 30d window) and `directory_presence_events` / `qr_scan_events` (`tenant_id`).
7. **Suppressed seeds:** queue rows whose seed status is `suppressed` are excluded from the dashboard (same rule as `ProspectCommunicationService.listProspects`).
8. **Inbound:** grouped query over `mkt_inbound_touches` by `prospect_id` (counts, `last_inbound_at`, `touches_last_7d/30d` fold-in). Fold `last_inbound_at` into `last_contact_at` before deriving `contacted` / `contact_source`.

### 5.3 Channel Normalization (reuse existing)

Canonical vocabulary: `phone`, `email`, `sms`, `mail`, `form`, `referral`, `in_person`, `website`, `social`, `whatsapp`, `messenger`, `other`.

- Seed-touch raw channels (DB CHECK, migration 422): `call`, `email`, `sms`, `mail`, `form`, `referral`, `visit`, `messenger`, `whatsapp`, `other`.
- Campaign-log raw channels (`ContactChannel`): `phone`, `email`, `website`, `social`, `whatsapp`, `in_person`, `other`.
- Inbound raw channels (`mkt_inbound_touches.channel` CHECK): `phone`, `email`, `sms`, `form`, `website`, `social`, `whatsapp`, `messenger`, `other` — already canonical, no aliasing needed.
- Normalization is exactly `ProspectCommunicationService.normalizeChannel`: `call → phone`, `visit → in_person`; everything else passes through. **No per-service remapping table.**

---

## 6. Scheduled Job: Daily Snapshot (Phase 4)

### 6.1 Migration

- **Migration number:** Phase 1 already consumes `423` (`mkt_inbound_touches`) and `424` (`partner_referral` CHECK) — see §2.3. The snapshot migration takes the next free number at implementation time (`425` if nothing else lands first). Idempotent (`CREATE TABLE IF NOT EXISTS`), plus the Prisma model via `doppler run --config local -- pnpm prisma db pull` + `pnpm prisma generate`.
- `snapshot_date DATE NOT NULL UNIQUE` — **UTC date** (`(now() AT TIME ZONE 'UTC')::date`).

```sql
CREATE TABLE IF NOT EXISTS mkt_gtm_daily_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_date DATE NOT NULL UNIQUE,
  total_prospects INT NOT NULL,
  by_status JSONB NOT NULL,
  by_source_kind JSONB NOT NULL,
  outbound_touches INT NOT NULL,
  inbound_touches INT NOT NULL,
  claims_pending INT NOT NULL,
  claims_approved INT NOT NULL,
  claims_rejected INT NOT NULL,
  claims_withdrawn INT NOT NULL,
  claim_cohort JSONB,          -- { claimed, converted, claim_to_converted_rate, retention_90d }
  total_views BIGINT NOT NULL,
  unique_sessions INT NOT NULL,
  ctr_percent NUMERIC(5,2),
  qr_scans INT NOT NULL,
  active_campaigns INT NOT NULL,
  paid_subscriptions INT NOT NULL,
  mrr_cents BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### 6.2 Job Spec

Follow `apps/api/src/jobs/marketing-ops-stage-autoadvance.ts` exactly:

```typescript
// apps/api/src/jobs/gtm-daily-snapshot.ts
import { scheduleJob, stopJob } from './registry';

export async function startGtmDailySnapshot(): Promise<void> {
  scheduleJob({
    name: 'gtm-daily-snapshot',
    description: 'Stores daily GTM prospect funnel snapshot',
    scheduleLabel: 'daily at 02:00 UTC',
    envDisableVar: 'DISABLE_GTM_SNAPSHOT',
    computeNextDelay: () => msUntilNextUtc2am(),
    handler: async () => { await GtmDashboardService.snapshotDaily(); },
  });
}
export function stopGtmDailySnapshot(): void { stopJob('gtm-daily-snapshot'); }
```

**Required wiring (currently omitted in draft):**
- Add `{ name: 'gtm-daily-snapshot', scheduleLabel: 'daily at 02:00 UTC', description: '...' }` to the job registry array in `apps/api/src/index.ts`.
- Start it in the `index.ts` startup block (`const { startGtmDailySnapshot } = await import('./jobs/gtm-daily-snapshot'); startGtmDailySnapshot();`), following the `marketing-ops-stage-autoadvance` block.
- `msUntilNextUtc2am()` is a new helper (does not exist today); compute against UTC.

---

## 7. Permissions & Security

Actual platform roles (`apps/api/src/utils/platform-admin.ts`, `config/role-groups.ts`): `PLATFORM_ADMIN`, `PLATFORM_SUPPORT`, `PLATFORM_VIEWER`.

| Role | Access (MVP) |
|------|--------------|
| `PLATFORM_ADMIN` | Full read + export |
| `PLATFORM_SUPPORT` | No access in MVP (router-level `requirePlatformAdmin` + `AdminGuard` `PLATFORM_ADMIN_ONLY`) |
| `PLATFORM_VIEWER` | No access in MVP |
| Tenant roles | No access |

**Decided (2026-12-17): admin-only MVP.** Keep `requirePlatformAdmin` + `AdminGuard` `PLATFORM_ADMIN_ONLY`; no middleware changes. The inbound write endpoint (§3.6) inherits the same router-level admin gate. Revisit support/viewer read access as a separate decision — it requires changing the marketing-ops router from `requirePlatformAdmin` to `requirePlatformStaffOrAdmin` (affects **every** marketing-ops route) or adding per-route overrides, plus relaxing `AdminGuard` on the web side.

**Row-level security:** Future — the `assigned_to` filter (`assigned_to=<userId>|me|unassigned`, §3.2) is available in MVP; enforcing assignment-scoped visibility (not just filtering) is a later decision.

---

## 8. Implementation Phases

| Phase | Scope | Est. Effort | Dependencies |
|-------|-------|-------------|--------------|
| **1. API Core** | Migrations 423 (`mkt_inbound_touches`) + 424 (`partner_referral` CHECK); `GtmDashboardService` + `/gtm/dashboard` + `/gtm/dashboard/export` + `assigned_to` filter; `POST /prospects/:id/inbound-touches`; extend `ProspectCommunicationService` timeline (`include=claims,engagement`, inbound events, `direction`); shared `prospect-pipeline.ts` module | 16-20 hrs | Existing services |
| **2. Web Dashboard** | Page at `/settings/admin/marketing-ops/gtm` + nav entry + 8 summary cards + inbound secondary card + table + `assigned_to` filter + timeline drawer (reusing communications timeline components); `LogContactModal` inbound/outbound toggle + row/queue entry points; `partner_referral` badge; lightweight mobile pass (horizontal scroll + priority columns) | 16-20 hrs | Phase 1, `MarketingOpsService` |
| **3. Drill-Downs** | Prospect detail modal, claim funnel visual, source attribution, bulk actions ("Log call for selected") | 8-12 hrs | Phase 2 |
| **4. Automation** | Snapshot migration (next free number, `425` if free), snapshot job, `index.ts` wiring, trend charts | 8-12 hrs | Phase 1, `jobs/registry` |
| **5. Polish** | Real-time (optional 60s poll), full mobile card stack, saved filters, column picker, keyboard nav | 4-8 hrs | Phase 2 |

**Total MVP (Phases 1-2):** ~32-40 hrs

---

## 9. Testing Requirements

### 9.1 Unit Tests

- `apps/api/src/services/__tests__/GtmDashboardService.test.ts` — merge logic, grouped enrichment, metric definitions (§3.4), direction-split channel counts, preset predicates, `assigned_to` filter resolution (`me` / `unassigned`).
- Extend `apps/api/src/services/__tests__/ProspectCommunicationService.test.ts` — new event sources (`claim_request`, `analytics`, `inbound_touch`), `direction` mapping, `include` flag, `created_at` ordering, `logInboundTouch`.
- Shared pipeline helper test (`shared/prospect-pipeline.test.ts` or web/lib test) — `recovery_management` → recovery; `profile_repair` + `escalated` → recovery; else review.
- Edge cases: no seed, no campaign, no outreach, sibling campaigns, seed-linked campaigns (`directory_seed_campaign_links`), suppressed seeds (excluded), multiple claim requests per seed (latest wins), `withdrawn` status, `reviewed_at` on rejected request (must not populate `claim_approved_at`), pending campaign drafts excluded from counts, null `session_id`, `business_snapshot` missing email/phone, inbound row with no seed/campaign, `partner_referral` source_kind round-trip.

### 9.2 Integration Tests

- `apps/api/src/tests/gtm-dashboard-routes.test.ts` — auth (`requirePlatformAdmin`), query params (incl. `assigned_to`), pagination, server-side sorting (incl. computed sorts), preset params, JSONB search, CSV export escaping.
- Inbound logging route — create (201), validation (bad channel/outcome → 400), auth, seed/campaign derivation, timeline merge, counts.
- Timeline endpoint — event ordering, source merging, recording URLs, `include` flag backward compatibility, inbound events always present.

### 9.3 E2E (Manual)

- Dashboard loads with 1000+ prospects < 2s (set-based queries; no N+1).
- Timeline drawer opens < 300ms.
- Filters and presets apply correctly across pages (server-side).
- Export CSV matches table data.

---

## 10. Decisions Log (resolved 2026-12-17)

| # | Decision | Outcome | Notes |
|---|---|---|---|
| 1 | Auth scope (§7) | **Admin-only MVP** | Keep `requirePlatformAdmin` + `AdminGuard`; no middleware changes. Support/viewer read access is a separate future decision. |
| 2 | Assigned AE filter | **Include in Phase 1** | `assigned_to` query param (`userId` \| `me` \| `unassigned`) + filter bar. Column already exists on `mkt_prospect_queue`. |
| 3 | Claim→converted card scope | **Global card, labelled** | Delegate to `SeedFunnelAnalyticsService.getCohortFunnel({}).combined.metrics`; UI labels it "(global)". No funnel-service changes. |
| 4 | Daily snapshot job + migration | **Phase 4 as planned** | MVP ships without snapshot table; Phase 4 adds it at the next free migration number (`425` if free). |
| 5 | Real-time updates | **Defer to Phase 5** | Manual refresh in MVP; optional 60s poll in Phase 5 polish. No WebSocket/SSE. |
| 6 | Inbound touches | **In MVP — manual logging** | New `mkt_inbound_touches` table (migration 423), `POST /prospects/:id/inbound-touches`, shared `LogContactModal` inbound/outbound toggle, entry points on GTM row + queue row. External webhook ingestion remains out of scope. |
| 7 | Mobile responsive | **Lightweight pass in Phase 2** | Horizontal scroll + priority columns (Business, Status, Next Action, Claim); full card stack deferred to Phase 5. |
| 8 | Bulk actions | **Defer / keep Phase 3** | Dashboard stays read-only except inbound logging in MVP. |
| 9 | Partner attribution | **Add in MVP** | Migration 424 adds `partner_referral` to `chk_prospect_queue_source_kind`; app `ProspectSourceKind` + web type/badge/filter updated. |
| 10 | `pipelineForCampaign` helper | **Shared module — implemented via existing API `pipelineFor`** | API reuses `MarketingCampaignService.pipelineFor`; web mirror stays. Root `shared/*.ts` is blocked by API `rootDir: src` (TS6059) — promote to a workspace package if drift becomes a problem. |
| 11 | Search scope | **Include JSONB search** | `business_name`/`title`/`city` + `business_snapshot` email/phone ILIKE; no new index in MVP (seq scan acceptable at current size). |
| 12 | Inbound store shape | **New `mkt_inbound_touches`** | Queue-anchored (`prospect_id`), nullable `seed_id`/`campaign_id`; one table for pre- and post-campaign replies. |
| 13 | Inbound logging entry points | **Shared modal + queue row** | Implemented on `ProspectTouchLogModal` (prospect-scoped; `LogContactModal` is campaign-scoped) with an outbound/inbound toggle; "Log inbound" on GTM dashboard row/drawer and "Inbound" on queue list rows + board cards. |
| 14 | Inbound metrics shape | **Split by direction** | `activity.outbound_touches` + `activity.inbound_touches`, `outbound_channels` + `inbound_channels` (`ChannelCounts`, zero-filled); "Inbound" card in secondary strip. |

### Remaining open questions (not blocking MVP)

1. **Support/viewer read access** — revisit §7 auth; router-wide change.
2. **Inbound edit/delete** — MVP is create-only; add `PATCH`/`DELETE` (and audit) later.
3. **External inbound ingestion** — email/SMS webhook receivers remain out of scope until a provider is chosen.
4. **Row-level visibility by `assigned_to`** — filtering exists; assignment-scoped enforcement is later.
5. **JSONB search index** — add a GIN/expression index on `business_snapshot` if the queue grows.
6. **Snapshot trend charts** — Phase 4.

---

## 11. Related Specs & Services

- `docs/MERCHANT_COMMUNICATION_3MONTH_GTM_EXECUTION_PLAN.md` — GTM context
- `docs/LocalBiz/directory_presence_traffic_surface_sprint_plan.md` — engagement events (Layer 1/2 traffic + Layer 3 analytics)
- `docs/LocalBiz/AGENCY_ENGAGEMENT_SPEC.md`
- `apps/api/src/services/ProspectCommunicationService.ts` — timeline + channel normalization
- `apps/api/src/services/MarketingProspectQueueService.ts` — queue + contacted decoration
- `apps/api/src/services/SeedFunnelAnalyticsService.ts` — claim cohort funnel
- `apps/api/src/services/DirectoryPresenceTrafficService.ts` / `DirectoryPresenceAnalyticsService.ts` — engagement
- `apps/api/src/services/MarketingCampaignService.ts` — `getDashboardStats`, `getConversionStats`
- `apps/api/src/routes/marketing-ops.ts` — route host (prospect communications routes, catch-all ordering)
- `apps/api/src/services/MarketingCampaignService.ts` — `pipelineFor()` (canonical API pipeline rule; web mirror in `prospectQueueStageMaps.ts`)
- `apps/web/src/components/marketing-ops/LogContactModal.tsx` — shared modal extended with inbound/outbound toggle

---

## 12. Appendix: Source Kind Enum

DB CHECK after migration 424 — authoritative for stored rows:

```typescript
type ProspectSourceKind =
  | 'category_analysis'
  | 'city_category_audit'
  | 'scan_unmatched'
  | 'manual'
  | 'intelligence_seek'
  | 'directory_lead_gen'
  | 'category_identification'
  | 'public_suggestion'
  | 'gold_standard_candidate'
  | 'owner_submission'
  | 'partner_referral';   // added by migration 424 (decision §10 #9)
```

Known drift: `MarketingProspectQueueService.ProspectSourceKind` additionally declares `search_batch`, which is absent from the DB CHECK. `campaign_created` is a **status**, not a source kind. Group-by results use the DB set. `partner_referral` must be added to the app type + web type/badge/filter in the same change as migration 424.

---

*End of Spec — Ready for Engineering Review*
