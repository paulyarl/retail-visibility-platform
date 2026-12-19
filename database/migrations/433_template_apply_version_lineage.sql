-- 433: version-aware template-application lineage
--
-- 432 made lineage (tenant, package, variant) — variant mints coexist.
-- Version stayed outside the key, so a tenant minted at v1 could never
-- receive v2 ("already applied") and a restaurant→bakery transition was
-- permitted but produced only additive fills. The mint log now keys on
-- (tenant, package, variant, version): re-apply at a newer serving
-- version writes a second row instead of hitting the lineage guard —
-- copy-not-reference history keeps every mint truthful.
--
-- Rollback: re-create uq_tapp_tenant_package_variant on
-- (tenant_id, package_key, COALESCE(diff->>'variant','')) — fails while
-- duplicate (lineage, version-differing) rows exist.

DROP INDEX IF EXISTS uq_tapp_tenant_package_variant;

CREATE UNIQUE INDEX uq_tapp_tenant_package_variant_version
  ON tenant_template_applications
  (tenant_id, package_key, (COALESCE(diff->>'variant','')), version);
