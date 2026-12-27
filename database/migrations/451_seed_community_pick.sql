-- 451: directory_presence_seeds.community_pick — operator-curated "community
-- pick" flag for the rare case a seed is community-sourced even though it
-- didn't arrive through the suggestion mint. Canonical example: a
-- suggestion-minted seed loses a dedupe resolve to a campaign seed — the
-- community provenance belongs on the survivor, but the suggestion's
-- seed_id link only covers suggestions that exist. The switch on the seed
-- cockpit is the supported way to assert the pick without clobbering
-- seed_batch (campaign attribution) or fabricating a suggestion row.
--
-- Lives on the seed row so it survives the listing_origin → 'claimed'
-- flip; resolveDuplicates OR-merges it onto the keeper alongside the
-- suggestion-link migration. Public directory queries read it through the
-- community_suggested projection (OR'd with seed_batch='public_suggestion'
-- and a linked non-rejected suggestion row).
--
-- Idempotent — safe to re-run.

BEGIN;

ALTER TABLE directory_presence_seeds
  ADD COLUMN IF NOT EXISTS community_pick boolean NOT NULL DEFAULT false;

COMMIT;
