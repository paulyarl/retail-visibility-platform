-- 432: variant-aware template-application lineage (spec §7.3)
--
-- Idempotency was UNIQUE (tenant_id, package_key). A tenant who took the
-- base package before categorization (purchase flow with no
-- primary_category) could never be re-wrapped onto a category variant —
-- the operator "apply get_sales.asian_grocery" step hit "already applied".
-- Lineage is now (tenant, package, variant): the base wrap and each
-- category-variant wrap coexist as separate ledger rows — copy-not-
-- reference history stays truthful — while each lineage remains
-- once-per-tenant. Variant lives in diff->>'variant' (absent = base).

DROP INDEX IF EXISTS uq_tapp_tenant_package;

CREATE UNIQUE INDEX uq_tapp_tenant_package_variant
  ON tenant_template_applications
  (tenant_id, package_key, (COALESCE(diff->>'variant', '')));
