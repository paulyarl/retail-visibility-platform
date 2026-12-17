-- 426: add 'social_dm' (Social Media DM) to the
-- directory_seed_outreach_touches channel CHECK so the Log touch modal can
-- record social-media DM touches (Instagram/Facebook DM, etc.).
--
-- Mirrors the app-layer channel enums (ProvingGroundCadenceService.TouchChannel,
-- DirectoryPresenceSeedService.addOutreachTouch, logTouchSchema,
-- directory-presence-admin touchSchema, web ProspectTouchLogModal).
--
-- Idempotent (DROP CONSTRAINT IF EXISTS before ADD).

BEGIN;

ALTER TABLE directory_seed_outreach_touches
  DROP CONSTRAINT IF EXISTS directory_seed_outreach_touches_channel_check;

ALTER TABLE directory_seed_outreach_touches
  ADD CONSTRAINT directory_seed_outreach_touches_channel_check
  CHECK (channel = ANY (ARRAY[
    'call','email','sms','mail','form','referral','visit','messenger','whatsapp','social_dm','other'
  ]));

COMMIT;
