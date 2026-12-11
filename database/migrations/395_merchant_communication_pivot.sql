-- =============================================================
-- 395 — Merchant Communication Pivot: packaging truth alignment
-- (MERCHANT_COMMUNICATION_SPEC V2 →
--  docs/MERCHANT_COMMUNICATION_PIVOT_EXECUTION_PLAN.md, decisions D1–D10).
--
-- Aligns subscription_tiers_list + bsaas_catalog with the locked
-- 5-subscription ladder + add-ons:
--
--   Get Found      directory_presence  $0     (rename)
--   Get Established— NOT a tier: directory_presence + BSaaS design grant
--                    (established_storefront $249 once / _annual $99/yr, D5)
--   Get Nearby     discovery           $29    (rename)
--   Get Seen       storefront           $49    (reprice 59→49 + rename)
--   Get Sales      omnichannel         $149   (rename)
--   Get Scale      professional        $199   (rename, published)
--   Talk to us     organization/enterprise    (unpublished, unchanged)
--
-- Demoted to inactive-legacy (D2, census-resolved): presence, commitment,
-- ecommerce — prd census 2026-12-17: 0 / 0 / 1 active tenants. The single
-- ecommerce tenant is hand-moved to omnichannel (its capability superset).
-- Demotion uses the existing convention: is_active = false (same as
-- google_only / starter / chain_enterprise). Feature bags are untouched —
-- the witness baseline pins them and resolve paths proxy elsewhere anyway.
--
-- SKU ceiling: directory_presence.max_skus = 5 (D-decision, spec §19.1.1
-- wedge; prd already carries 5 — applied here for env parity). Trial tiers
-- need no rows — getTierSKULimit/getTierPosIngressLimit proxy trial_* to
-- base before reading max_skus.
--
-- Idempotent via WHERE NOT EXISTS / ON CONFLICT. Plain DDL, no DO blocks.
-- Apply: cd apps/api && doppler run --config <env> -- node scripts/apply-sql-file.cjs ../../database/migrations/395_merchant_communication_pivot.sql
-- =============================================================

BEGIN;

-- ---------------------------------------------------------------
-- 1. Reprice + publish the new display names (D1)
-- ---------------------------------------------------------------
UPDATE subscription_tiers_list SET name = 'Get Found',  display_name = 'Get Found',  updated_at = now() WHERE tier_key = 'directory_presence';
UPDATE subscription_tiers_list SET name = 'Get Nearby', display_name = 'Get Nearby', updated_at = now() WHERE tier_key = 'discovery';
UPDATE subscription_tiers_list SET name = 'Get Seen',   display_name = 'Get Seen',   price_monthly = 49.00, updated_at = now() WHERE tier_key = 'storefront';
UPDATE subscription_tiers_list SET name = 'Get Sales',  display_name = 'Get Sales',  updated_at = now() WHERE tier_key = 'omnichannel';
UPDATE subscription_tiers_list SET name = 'Get Scale',  display_name = 'Get Scale',  updated_at = now() WHERE tier_key = 'professional';

-- Trial wrapper display names follow their base tier (dead data on resolve
-- paths, but operator-facing surfaces read display_name directly).
UPDATE subscription_tiers_list SET name = 'Trial: Get Nearby', display_name = 'Trial: Get Nearby', updated_at = now() WHERE tier_key = 'trial_discovery';
UPDATE subscription_tiers_list SET name = 'Trial: Get Seen',   display_name = 'Trial: Get Seen',   updated_at = now() WHERE tier_key = 'trial_storefront';
UPDATE subscription_tiers_list SET name = 'Trial: Get Sales',  display_name = 'Trial: Get Sales',  updated_at = now() WHERE tier_key = 'trial_omnichannel';
UPDATE subscription_tiers_list SET name = 'Trial: Get Scale',  display_name = 'Trial: Get Scale',  updated_at = now() WHERE tier_key = 'trial_professional';

-- ---------------------------------------------------------------
-- 2. Get Found product slots — packaging truth (D-decision, §19.1.1)
--    prd already carries 5; applied for env parity. Census found no
--    directory_presence tenant with products, so no grandfathering.
-- ---------------------------------------------------------------
UPDATE subscription_tiers_list SET max_skus = 5, updated_at = now() WHERE tier_key = 'directory_presence';

-- ---------------------------------------------------------------
-- 3. Demotions (D2) — inactive-legacy convention is is_active=false.
--    trial_presence has no DB row (canonical map only); trial_commitment /
--    trial_ecommerce follow their demoted bases.
-- ---------------------------------------------------------------
UPDATE subscription_tiers_list SET is_active = false, updated_at = now()
WHERE tier_key IN ('presence', 'commitment', 'ecommerce', 'trial_commitment', 'trial_ecommerce');

-- ---------------------------------------------------------------
-- 4. Hand-move the single active ecommerce tenant → omnichannel (D2).
--    omnichannel is the capability superset of ecommerce (deposit + full
--    payment preserved). Census: tid-m8ijkrnk, Stripe-linked, active.
-- ---------------------------------------------------------------
UPDATE tenants SET subscription_tier = 'omnichannel'
WHERE subscription_tier = 'ecommerce';

-- ---------------------------------------------------------------
-- 5. BSaaS catalog — the marketed service SKUs (D3 / D5).
--    These are service packages, not module unlocks: purchase is fulfilled
--    by ops via grant tokens / tenant_feature_overrides. trial_eligible +
--    demo_eligible = false — nothing for a trial or demo to resolve.
-- ---------------------------------------------------------------
INSERT INTO bsaas_catalog
  (feature_key, marketing_name, description, price_cents, billing_cycle,
   is_active, sort_order, is_private, trial_eligible, demo_eligible)
VALUES
  ('launch_pack', 'Launch Pack',
   'Done-for-you setup: we claim your profiles, sync your catalog, configure your storefront — you approve, we execute.',
   29900, 'one_time', true, 118, false, false, false),
  ('managed_plus', 'Managed+',
   'Ongoing maintenance, done for you: review monitoring, hours updates, catalog refreshes.',
   9900, 'monthly', true, 119, false, false, false),
  ('established_storefront', 'Get Established — Storefront Design',
   'One-time storefront design grant on the free tier: editorial/immersive layouts, gallery, hours, platform subdomain. No catalog, no monthly bill.',
   24900, 'one_time', true, 120, false, false, false),
  ('established_storefront_annual', 'Get Established — Site Care',
   'Annual maintenance for an Established storefront: content updates, hours changes, layout refresh.',
   9900, 'annual', true, 121, false, false, false)
ON CONFLICT (feature_key) DO NOTHING;

-- ---------------------------------------------------------------
-- 6. D9 — publish the existing custom-domain SKU as the Get Seen add-on.
--    storefront_domains_custom_domain already exists at $10/mo
--    (is_private=true since its seeding); D9 makes it a purchasable add-on.
-- ---------------------------------------------------------------
UPDATE bsaas_catalog SET is_private = false, updated_at = now()
WHERE feature_key = 'storefront_domains_custom_domain';

COMMIT;

-- NOTE: mv_tenant_effective_capabilities refreshes via the dirty-flag sweep
-- (migration 391, ~60s). The tier-row + tenant-tier UPDATEs above are
-- column-guarded by trg_capmv_dirty_tenants (UPDATE OF subscription_tier,…)
-- so no manual refresh is needed.
--
-- Verification:
-- SELECT tier_key, display_name, price_monthly, is_active, max_skus
--   FROM subscription_tiers_list WHERE tier_key IN
--   ('directory_presence','discovery','storefront','omnichannel','professional',
--    'presence','commitment','ecommerce') ORDER BY sort_order;
-- SELECT id, subscription_tier FROM tenants WHERE id = 'tid-m8ijkrnk';
-- SELECT feature_key, price_cents, billing_cycle, is_private
--   FROM bsaas_catalog WHERE feature_key IN
--   ('launch_pack','managed_plus','established_storefront',
--    'established_storefront_annual','storefront_domains_custom_domain');
