# Curated Public Reviews — Selection, Provenance & Surface Projection Spec

**Status:** Draft · **Owner:** Marketing Ops / Platform Eng · **Date:** 2026-12-10

---

## 1. Summary & Objective

The platform already collects merchant public reviews across multiple Marketing Ops workflows (`review_intake`, `business_analysis` audits, discovery scans, and GBP OAuth sync), yet **unclaimed Place entries, non-GBP Directory entries, and new Storefront pages have no channel to display a merchant's best existing public reviews**.

This spec defines a **low-effort Marketing Ops feature** that:
1. **Surfaces candidate public reviews** already collected for a campaign/prospect (`review_intake` verbatim reviews/testimonials, audit review blocks, or quick analyst paste via the existing `mpt-review-intake` pipeline).
2. **Lets an analyst select & curate** which reviews to persist (choosing the best reviews, setting display order, and verifying attribution).
3. **Persists selected reviews with full provenance** (source platform, source URL, review date, `accessed_at`, campaign/audit/execution lineage, and analyst actor).
4. **Projects them one-way to public surfaces**:
   - **Place Entry** (`/place/[slug]`)
   - **Directory Entry** (`/directory/[slug]`)
   - **Storefront Page** (`/tenant/[id]`)

No new scraping infrastructure and no new LLM prompt contracts are required in v1.

---

## 2. What Already Exists (Reuse Inventory)

| Capability | Existing Implementation | Gap for This Feature |
|---|---|---|
| **Verbatim review collection** | `DeliverableSourceService.ingestReviewIntake()` + `reviewIntakeSchema` (`apps/api/src/validators/review-intake.schema.ts`) parses pasted reviews into `reviews[]` (`platform`, `rating`, `date`, `author`, `text`, `sentiment`, `owner_response`) and `testimonials[]` (`quote`, `author`, `platform`, `rating`, `date`), stored on `mkt_prompt_executions_list` (`mpt-review-intake`). | Output is trapped in `mkt_prompt_executions_list.raw_output` for deliverables only; never selectable for public projection. |
| **Audit & scan review signals** | `mkt_audits_list` (`business_analysis` schema) stores per-platform `rating`, `total_reviews`, `profile_url`, `positive_review_themes`, `sentiment_context`, and `platforms.{p}.reviews[]` (when present). `mkt_prospect_queue` stores scan `rating`, `review_count`, and `discovery_provenance` (`{source, url, accessed_at}`). | `business_analysis` rarely carries full verbatim positive reviews (themes/summaries only); scan `discovery_provenance` holds source URLs but not individual review text. |
| **Campaign → Seed projection + provenance** | `DirectorySeedCampaignLinkService` (`apps/api/src/services/DirectorySeedCampaignLinkService.ts`) projects fields one-way from `mkt_campaigns_list` → `directory_presence_seeds` / `directory_listings_list` and writes `directory_field_provenance` rows (`source_name`, `source_url`, `accessed_at`, `show_on_public`, `override_by`). | `ProjectionField` covers NAP, hours, categories, description, and `directoryProfile`, but has no review projection. |
| **Public review rendering** | `GbpReviewsSection` (`apps/web/src/components/gbp/GbpReviewsSection.tsx`) renders OAuth-synced `gbp_reviews` on `/place/[slug]` and `/directory/[slug]`. `ReviewsSection` (`apps/web/src/components/storefront/sections/ReviewsSection.tsx`) renders first-party `store_reviews` on `/tenant/[id]`. | `gbp_reviews` requires OAuth (unavailable for unclaimed seeds & non-GBP platforms). `store_reviews` starts empty for new/claimed merchants. |
| **Public-safe seed projection** | `DirectoryService.ts` projects sanitized seed fields (e.g., `shelfItems` from `seed_observed_assets`) onto `GET /api/directory/:slug`. | No curated public reviews payload is emitted. |

---

## 3. Core Design Principles & Guardrails

1. **Verbatim honesty, no fabrication:** Only reviews with actual observed text (from `review_intake`, `platforms.{p}.reviews[]`, or `gbp_reviews`) are eligible for public projection. Audit summaries/themes (`positive_review_themes`, `complaint_summary`) must **not** be presented as customer quotes.
2. **Visible provenance on every rendered review:** Every public review card must display its origin platform (e.g., `"Reviewed on Google"`, `"Reviewed on Yelp"`), review date (if known), and an attribution link to `source_url` when present — matching the honesty pattern of `GoogleSourceBadge` and `SeedSeoComposer`.
3. **Strict separation from first-party & OAuth tables:**
   - Do **not** insert third-party curated reviews into `store_reviews` (which powers first-party checkout/shopper ratings) or `gbp_reviews` (which is owned by GBP OAuth sync).
   - Store curated reviews in their own tenant/seed-scoped table (`curated_public_reviews`) so they never corrupt `store_reviews` averages, never get wiped by GBP sync, and can be suppressed cleanly if a merchant later connects live GBP OAuth.
4. **One-way projection, reversible visibility:** Marketing Ops curates at the campaign/prospect level and projects to the linked seed/tenant (`tenant_id` + optional `seed_id` / `listing_id`). Analysts or claimed merchants can toggle `show_on_public` (or unpublish) without deleting provenance history.

---

## 4. Data Model

### 4.1 New Table: `curated_public_reviews` (Next Migration, e.g. `386_curated_public_reviews.sql`)

```sql
CREATE TABLE curated_public_reviews (
  id                VARCHAR(60) PRIMARY KEY,            -- 'cprev_<uuid24>'
  tenant_id         VARCHAR(255) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seed_id           VARCHAR(60) REFERENCES directory_presence_seeds(id) ON DELETE SET NULL,
  campaign_id       VARCHAR(255) REFERENCES mkt_campaigns_list(id) ON DELETE SET NULL,

  -- Review content (verbatim)
  platform          VARCHAR(40) NOT NULL,               -- 'google' | 'yelp' | 'facebook' | 'nextdoor' | 'other'
  author_name       VARCHAR(255),
  rating            SMALLINT CHECK (rating BETWEEN 1 AND 5),
  review_text       TEXT NOT NULL,
  review_date       DATE,
  owner_response    TEXT,

  -- Provenance
  source_kind       VARCHAR(40) NOT NULL,               -- 'review_intake' | 'audit_payload' | 'analyst_entry'
  source_url        TEXT,                               -- platform profile or direct review URL
  source_execution_id VARCHAR(255),                     -- mkt_prompt_executions_list.id (if from review_intake)
  source_audit_id   VARCHAR(255),                       -- mkt_audits_list.id (if from audit)
  accessed_at       DATE NOT NULL DEFAULT CURRENT_DATE,
  content_hash      VARCHAR(64) NOT NULL,               -- sha256(platform + normalized text) for dedupe

  -- Curation & projection controls
  display_order     INT NOT NULL DEFAULT 0,
  show_on_public    BOOLEAN NOT NULL DEFAULT TRUE,
  surfaces          TEXT[] NOT NULL DEFAULT ARRAY['place', 'directory', 'storefront'],
  curated_by        VARCHAR(255) NOT NULL,
  curated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT uq_cprev_tenant_hash UNIQUE (tenant_id, content_hash)
);

CREATE INDEX idx_cprev_tenant_public ON curated_public_reviews (tenant_id, show_on_public, display_order);
CREATE INDEX idx_cprev_campaign ON curated_public_reviews (campaign_id);
```

### 4.2 Provenance Ledger Integration (`directory_field_provenance`)

When curated reviews are projected to a seed (`seed_id` present), also upsert a summary provenance row in `directory_field_provenance`:
- `field_key = 'curated_reviews'`
- `value = '<count> curated review(s) (<platforms>)'`
- `source_name = 'linked_campaign'` (or `'review_intake'`)
- `source_url = '/settings/admin/marketing-ops/campaigns/<campaignId>'` (or primary platform URL)
- `show_on_public = true`
- `override_by = ctx.userId`, `override_at = now()`

This keeps `DirectoryPresenceSeedService.getSeedDetail()` and the seed provenance ledger 100% consistent with every other projected field.

---

## 5. Analyst Workflow & API Design

### 5.1 Candidate Discovery (Read-Only Aggregation)

**Endpoint:** `GET /api/admin/marketing-ops/campaigns/:campaignId/review-candidates`

Aggregates candidate reviews from existing campaign artifacts (no LLM call):
1. **Latest `review_intake` execution** (`DeliverableSourceService.getReviewIntake(campaignId)`):
   - `reviews[]` (filtered to verbatim `text.length > 0`, defaulting sort to positive/highest-rated first)
   - `testimonials[]` (mapped as candidates with `quote` → `text`)
2. **Latest `business_analysis` audit** (`mkt_audits_list`):
   - `audit_data.platforms.{p}.reviews[]` (only entries with non-empty `text`, attaching `platforms.{p}.profile_url` as `source_url`)
   - Note: `unanswered_negative_review_examples` and `*_review_themes` are **excluded** from public review candidates (not verbatim positive proof).
3. **Linked seed / tenant status**:
   - Returns whether the campaign already has a linked seed (`directory_seed_campaign_links`), its `seedId` / `tenantId` / `slug`, and which candidates are already persisted in `curated_public_reviews` (matched by `content_hash`).

If no verbatim reviews exist yet, the UI offers the existing **"Paste & Parse Reviews"** action (`POST /api/admin/marketing-ops/deliverable/:campaignId/review-intake`), which already runs `mpt-review-intake` and immediately refreshes candidates.

### 5.2 Select, Persist & Project

**Endpoint:** `POST /api/admin/marketing-ops/campaigns/:campaignId/curated-reviews`

Payload:
```ts
{
  // Target resolution: uses primary linked seed/tenant, or explicit seedId/tenantId
  seedId?: string;
  tenantId?: string;
  surfaces?: Array<'place' | 'directory' | 'storefront'>; // default all three
  reviews: Array<{
    platform: string;
    authorName?: string | null;
    rating?: number | null;
    reviewText: string;
    reviewDate?: string | null;
    ownerResponse?: string | null;
    sourceKind: 'review_intake' | 'audit_payload' | 'analyst_entry';
    sourceUrl?: string | null;
    sourceExecutionId?: string | null;
    sourceAuditId?: string | null;
    accessedAt?: string | null;
    displayOrder?: number;
  }>;
}
```

Behavior:
- Resolves `tenantId` + `seedId` via `directory_seed_campaign_links` (returns `409` with actionable message if the campaign has no linked seed/tenant yet — operator can click "Add to place listing" first).
- Computes `content_hash` per review and upserts into `curated_public_reviews` (idempotent on re-selection).
- Writes/updates the `curated_reviews` provenance row in `directory_field_provenance` when `seedId` is present.

### 5.3 Manage / Toggle / Reorder / Remove

- `GET /api/admin/marketing-ops/campaigns/:campaignId/curated-reviews` — list persisted reviews for the campaign/tenant.
- `PATCH /api/admin/directory-presence/curated-reviews/:id` — toggle `show_on_public`, update `surfaces[]`, `display_order`, or `source_url`.
- `DELETE /api/admin/directory-presence/curated-reviews/:id` — remove a curated review.

*(Also add `'curatedReviews'` to `ProjectionField` in `DirectorySeedCampaignLinkService.ts` so seed sync diffs show curated review status alongside NAP/hours/description.)*

---

## 6. Public Projection & Surface Integration

### 6.1 Public Read Endpoint

Extend `GET /api/directory/:slug` (`DirectoryService.ts`) — or expose alongside `directory-gbp-public.ts` via `GET /api/directory/:slug/public-reviews`:

Returns only `show_on_public = true` rows matching the requested surface (`'place' | 'directory' | 'storefront'`), ordered by `display_order ASC, review_date DESC NULLS LAST`, capped (e.g., 10):
```ts
{
  reviews: Array<{
    id: string;
    platform: string;         // 'google' | 'yelp' | ...
    authorName: string | null;
    rating: number | null;
    reviewText: string;
    reviewDate: string | null;
    ownerResponse: string | null;
    sourceUrl: string | null;
    accessedAt: string;       // ISO date for provenance footer
  }>;
}
```

**Deduplication / GBP OAuth Coexistence:**
- If `GbpReviewsSection` is active (`gates.reviewsEnabled === true` and `gbp_reviews.length > 0`) on `/place/[slug]` or `/directory/[slug]`, filter out `platform === 'google'` rows from `CuratedPublicReviewsSection` (or hide the Google subset) so the page never shows duplicate Google reviews. Non-Google curated reviews (Yelp, Facebook, etc.) still render with their platform badge.

### 6.2 Shared UI Component: `CuratedPublicReviewsSection`

Create `apps/web/src/components/public/CuratedPublicReviewsSection.tsx` (modeled on `GbpReviewsSection.tsx`):
- Renders a clean card list of curated reviews with star rating, author name/initial, verbatim quote, optional owner response, and a **provenance badge** at the bottom of each card:
  - e.g., `Reviewed on Google · Observed Dec 2026` (linked to `sourceUrl` with `rel="noopener noreferrer nofollow"` when present).
- Section header: `"Customer Reviews from Around the Web"` (or `"Highlighted Customer Reviews"`), with a subtle provenance note: `"Selected from publicly available reviews."`
- Returns `null` if `reviews.length === 0`.

### 6.3 Surface Wiring

| Surface | File | Placement & Behavior |
|---|---|---|
| **Place Entry** (`/place/[slug]`) | `apps/web/src/app/place/[slug]/PlacePageClient.tsx` | Render `<CuratedPublicReviewsSection slug={slug} surface="place" />` in the main column alongside `<GbpReviewsSection slug={slug} />`. |
| **Directory Entry** (`/directory/[slug]`) | `apps/web/src/app/directory/[slug]/StoreDetailClient.tsx` | Render `<CuratedPublicReviewsSection slug={identifier} surface="directory" />` below `<GbpReviewsSection slug={identifier} />` across all layout variants. |
| **Storefront Page** (`/tenant/[id]`) | `apps/web/src/app/tenant/[id]/StorefrontClientWrapper.tsx` | Render `<CuratedPublicReviewsSection tenantId={tenantId} surface="storefront" />` adjacent to `<ReviewsSection />` (respecting `showsReviews` / storefront status gates so merchants can still hide reviews globally if desired). |

---

## 7. Admin UI (Low-Effort Integration)

Add a **"Curate Public Reviews"** panel/drawer in the Marketing Ops campaign workspace (e.g., inside `BusinessAnalysisAuditCard.tsx` or the campaign's Audit / Seed tab):
1. **Candidates list** from `GET .../review-candidates`:
   - Checkbox per review, star rating badge, platform pill, date, verbatim text, and `source_url` preview.
   - If empty, inline **"Paste Reviews"** textarea wired to existing `POST .../deliverable/:campaignId/review-intake`.
2. **Surface toggles** (`Place Entry`, `Directory Entry`, `Storefront`) — all checked by default.
3. **"Persist & Project Selected"** button → calls `POST .../curated-reviews` and shows direct links to the live `/place/[slug]` (and `/directory/[slug]` / storefront if claimed).
4. **Seed Detail visibility** (`apps/web/src/app/(platform)/settings/admin/directory/presence-seeds/[id]/page.tsx`): show a compact list of projected reviews with `show_on_public` toggle and delete button.

---

## 8. Out of Scope (v1)

- Automated background scraping of Google/Yelp/Facebook reviews without analyst selection.
- Injecting individual `Review` objects into `LocalBusinessStructuredData` JSON-LD (third-party review snippets in `Review` schema carry Google rich-result policy risk; keep `aggregateRating` as-is).
- Merging curated third-party reviews into `store_reviews` rating averages.

---

## 9. Verification Plan

- **Unit tests (API):**
  - `content_hash` normalization & deduplication on re-persist.
  - Candidate aggregator excludes `unanswered_negative_review_examples` and theme summaries, includes `review_intake` verbatim `reviews[]`/`testimonials[]` and `platforms.{p}.reviews[]`.
  - Public endpoint filters by `show_on_public = true` and `surface` array, and strips internal IDs (`curated_by`, `campaign_id`, `source_execution_id`).
- **Typecheck & build:** `pnpm checkapi`, `pnpm checkweb`, `pnpm test`.
