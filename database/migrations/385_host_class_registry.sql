-- Migration 385: website host classification registry.
--
-- The builder-subdomain / social-platform host sets in
-- triage/website-host-classification.ts were code constants — a newly
-- discovered host (ueniweb.com, found in the wild 2026-12-10) required a
-- deploy to classify, and until then WC_BUILDER_SUBDOMAIN was only ever
-- model-emitted, never derivable. This table makes the host sets
-- operator-extensible without a deploy: active rows are merged into the
-- classification cache at runtime (constants remain the floor — registry
-- rows can extend, never remove).
--
-- host entries are suffix matches, lowercase, no scheme — same semantics as
-- the code constants: 'ueniweb.com' catches 'shop.ueniweb.com'.

CREATE TABLE IF NOT EXISTS mkt_host_class_registry (
  id          VARCHAR(255) PRIMARY KEY,
  host        VARCHAR(255) NOT NULL,
  host_class  VARCHAR(30)  NOT NULL,  -- 'builder_subdomain' | 'social_platform'
  active      BOOLEAN      NOT NULL DEFAULT true,
  notes       TEXT,
  first_seen_campaign_id VARCHAR(255),
  added_by    VARCHAR(255),
  created_at  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT uq_host_class_registry_host UNIQUE (host)
);

CREATE INDEX IF NOT EXISTS idx_host_class_registry_active ON mkt_host_class_registry(active, host_class);

COMMENT ON TABLE mkt_host_class_registry IS
  'Operator-extensible website host classification registry (migration 385). Active rows merge into the sync classifier cache; code constants are the floor.';

-- Seed the motivating case so every environment derives it even before the
-- code constant ships there.
INSERT INTO mkt_host_class_registry (id, host, host_class, notes)
VALUES ('hcr_ueniweb', 'ueniweb.com', 'builder_subdomain',
        'UENI free hosted-storefront subdomains — confirmed in the wild 2026-12-10 (his-grace-african-grocery-store.ueniweb.com)')
ON CONFLICT (host) DO NOTHING;
