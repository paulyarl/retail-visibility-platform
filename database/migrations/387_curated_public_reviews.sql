-- Migration 387: curated public reviews.
--
-- Analyst-selected verbatim third-party reviews (Google/Yelp/Facebook/...)
-- projected one-way from a Marketing Ops campaign onto the linked seed/tenant
-- for public rendering on /place/[slug], /directory/[slug], and /tenant/[id].
--
-- Strictly separated from first-party tables: never writes to store_reviews
-- (checkout/shopper ratings) or gbp_reviews (GBP OAuth sync owns it), so a
-- later OAuth connect or a first-party review never collides with curated
-- content — it is suppressed, not corrupted.
--
-- Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md
--
-- VARCHAR + app-level constants throughout — no CHECK enums (drift hazard).

CREATE TABLE IF NOT EXISTS curated_public_reviews (
  id                  VARCHAR(60) PRIMARY KEY,            -- 'cprev-<nanoid24>'
  tenant_id           VARCHAR(255) NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  seed_id             VARCHAR(60) REFERENCES directory_presence_seeds(id) ON DELETE SET NULL,
  campaign_id         VARCHAR(255) REFERENCES mkt_campaigns_list(id) ON DELETE SET NULL,

  -- Review content (verbatim — no paraphrase, no fabrication)
  platform            VARCHAR(40) NOT NULL,               -- google | yelp | facebook | nextdoor | bbb | other
  author_name         VARCHAR(255),
  rating              SMALLINT CHECK (rating BETWEEN 1 AND 5),
  review_text         TEXT NOT NULL,
  review_date         DATE,
  owner_response      TEXT,

  -- Provenance
  source_kind         VARCHAR(40) NOT NULL,               -- review_intake | audit_payload | analyst_entry
  source_url          TEXT,                               -- platform profile or direct review URL
  source_execution_id VARCHAR(255),                       -- mkt_prompt_executions_list.id (review_intake)
  source_audit_id     VARCHAR(255),                       -- mkt_audits_list.id (audit_payload)
  accessed_at         DATE NOT NULL DEFAULT CURRENT_DATE,
  content_hash        VARCHAR(64) NOT NULL,               -- sha256(platform + normalized text) for dedupe

  -- Curation & projection controls
  display_order       INT NOT NULL DEFAULT 0,
  show_on_public      BOOLEAN NOT NULL DEFAULT TRUE,
  surfaces            TEXT[] NOT NULL DEFAULT ARRAY['place', 'directory', 'storefront'],
  curated_by          VARCHAR(255) NOT NULL,
  curated_at          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ(6) NOT NULL DEFAULT now(),

  CONSTRAINT uq_cprev_tenant_hash UNIQUE (tenant_id, content_hash)
);

CREATE INDEX IF NOT EXISTS idx_cprev_tenant_public ON curated_public_reviews (tenant_id, show_on_public, display_order);
CREATE INDEX IF NOT EXISTS idx_cprev_campaign      ON curated_public_reviews (campaign_id);
CREATE INDEX IF NOT EXISTS idx_cprev_seed          ON curated_public_reviews (seed_id);

COMMENT ON TABLE curated_public_reviews IS
  'Analyst-curated verbatim third-party reviews projected to public surfaces (place/directory/storefront). Separate from store_reviews (first-party) and gbp_reviews (OAuth sync). Spec: docs/LocalBiz/CURATED_PUBLIC_REVIEWS_PROJECTION_SPEC.md';
COMMENT ON COLUMN curated_public_reviews.content_hash IS
  'sha256(normalized platform + normalized review text) — dedupes the same review arriving via intake and audit';
COMMENT ON COLUMN curated_public_reviews.surfaces IS
  'Public surfaces this review may render on: place | directory | storefront';
COMMENT ON COLUMN curated_public_reviews.source_kind IS
  'review_intake = mpt-review-intake execution; audit_payload = business_analysis platforms.{p}.reviews[]; analyst_entry = hand-entered';
