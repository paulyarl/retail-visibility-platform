-- 422: add 'whatsapp' to the directory_seed_outreach_touches channel CHECK so
-- the Log touch modal / prospect cadence can log WhatsApp touches.

ALTER TABLE directory_seed_outreach_touches
  DROP CONSTRAINT IF EXISTS directory_seed_outreach_touches_channel_check;

ALTER TABLE directory_seed_outreach_touches
  ADD CONSTRAINT directory_seed_outreach_touches_channel_check
  CHECK (channel = ANY (ARRAY[
    'call','email','sms','mail','form','referral','visit','messenger','whatsapp','other'
  ]));
