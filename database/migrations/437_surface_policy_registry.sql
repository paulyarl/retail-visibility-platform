-- Regulated-category surface policy gating (docs/REGULATED_SURFACE_POLICY_GATING_SPEC.md)
-- Phase 1: policy registry tables + category/tenant/item flags + reservation-order
-- schema. All seeded policies start enforcement='report' — nothing gates until
-- Phase 2 flips enforcement.

CREATE TABLE IF NOT EXISTS surface_policies (
  id            text PRIMARY KEY,              -- 'google.tobacco'
  channels      text[] NOT NULL,               -- {google, meta, tiktok}
  display_name  text NOT NULL,                 -- 'Tobacco & smoking products'
  google_status text NOT NULL DEFAULT 'prohibited'
                CHECK (google_status IN ('prohibited','restricted','informational')),
  description   text,                          -- links the channel policy URL
  enforcement   text NOT NULL DEFAULT 'report'
                CHECK (enforcement IN ('enforce','report')),
  -- 'report' = flags write evidence + queue rows, but do NOT gate surfaces
  -- (rollout mode; lexicon-partial domains may stay here indefinitely)
  lexicon_version int NOT NULL DEFAULT 1,      -- bumped on term-set edits
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS surface_policy_terms (
  id          varchar(255) PRIMARY KEY,        -- spt-
  policy_id   text NOT NULL REFERENCES surface_policies(id),
  term        text NOT NULL,                   -- 'rolling papers', 'delta-8'
  kind        text NOT NULL DEFAULT 'positive'
              CHECK (kind IN ('positive','negative')),
  -- negative = suppression term ("pipe" alone never flags if the item
  -- also matches a negative — plumbing/hardware carve-outs)
  created_by  varchar(255),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_id, term, kind)
);

CREATE INDEX IF NOT EXISTS idx_surface_policy_terms_policy
  ON surface_policy_terms (policy_id);

ALTER TABLE platform_categories
  ADD COLUMN IF NOT EXISTS policy_tags text[] NOT NULL DEFAULT '{}';

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS surface_policy jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE inventory_items
  ADD COLUMN IF NOT EXISTS policy_flags jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS policy_flag_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS policy_flags_overridden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS policy_flags_evaluated_at timestamptz;

-- Flat policy-ID array queried with ?| — evidence lives in the parallel column
CREATE INDEX IF NOT EXISTS idx_inventory_items_policy_flags
  ON inventory_items USING gin (policy_flags);

-- Reservation orders (§2.7a/§2.7b): checkout_mode already exists as varchar
-- ('full_payment','deposit',...) — 'reserve_pickup' is a new value, not a column.
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS reservation_code varchar(20);

ALTER TABLE tenant_commerce_settings
  ADD COLUMN IF NOT EXISTS reservation_ttl_hours int NOT NULL DEFAULT 72;
