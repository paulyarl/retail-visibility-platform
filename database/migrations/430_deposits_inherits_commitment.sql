-- 430: Get Deposits inherits the Commitment lineage
--
-- A deposit IS a commitment: the $99 rung is the successor to the demoted
-- `commitment` tier ($79 deposit-commerce), not a plain storefront twin.
-- 428 seated deposits ⊃ storefront; this reparents it ⊃ commitment so the
-- resolved bag carries commitment's deposit-commerce keys (QR storefront,
-- PayPal gateway, social commerce) on top of the storefront chain.
--
-- Closure table: tier_inheritance_edges stores the transitive closure, so
-- deposits' existing storefront/discovery/google_only/directory_presence
-- rows stay (all still ancestors via commitment) — the only delta is the
-- new deposits→commitment edge. Tiers above deposits already list
-- commitment in their closures; nothing else changes.
--
-- Fixture first: shared/tier-contract.json inheritance.edges.deposits now
-- leads with 'commitment'; witness re-dump picks this up after apply.
-- Idempotent: NOT EXISTS guard.
BEGIN;

DO $$
BEGIN
  INSERT INTO tier_inheritance_edges (id, child_tier_key, parent_tier_key, created_at)
  SELECT gen_random_uuid(), 'deposits', 'commitment', NOW()
  WHERE NOT EXISTS (
    SELECT 1 FROM tier_inheritance_edges e
    WHERE e.child_tier_key = 'deposits' AND e.parent_tier_key = 'commitment'
  );
END $$;

COMMIT;
