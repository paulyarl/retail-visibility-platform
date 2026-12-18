-- 429: Prospect Communications Hub — composition provenance on outreach log rows.
--
-- The Composer (docs/LocalBiz/PROSPECT_COMMUNICATIONS_HUB_SPEC.md §4.5) writes
-- composed drafts as mkt_outreach_log rows with delivery_status='pending'.
-- `composition_refs` records the fragments the message was built from so the
-- provenance survives send and renders on the communications timeline:
--
--   [{ "kind": "opener", "ref": "mkt_outreach_openers_list:abc123" }, …]
--
-- Seed-scope sends carry the same array in directory_seed_outreach_touches
-- metadata.composition_refs (no column needed there). Additive only.

BEGIN;

ALTER TABLE mkt_outreach_log
  ADD COLUMN IF NOT EXISTS composition_refs JSONB DEFAULT '[]'::jsonb;

COMMENT ON COLUMN mkt_outreach_log.composition_refs IS
  'Fragment provenance for composed messages: [{kind, ref}] — written by ProspectComposeService (§4.5)';

COMMIT;
