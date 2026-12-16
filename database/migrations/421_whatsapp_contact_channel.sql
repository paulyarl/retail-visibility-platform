-- 421: WhatsApp as a first-class contact channel on campaigns + directory
-- presence seeds (listings), and on the identity evidence ledger.
--
-- WhatsApp is a primary contact channel for many retailers. The business
-- WhatsApp number is captured on the Verify record modal (queue / campaign /
-- seed), written to the campaign record + seed listing, and scored/shown as a
-- field-evidence row on the Identity Packet.

ALTER TABLE mkt_campaigns_list
  ADD COLUMN IF NOT EXISTS whatsapp_number varchar(40);

ALTER TABLE directory_listings_list
  ADD COLUMN IF NOT EXISTS whatsapp_number varchar(40);

-- IdentityFieldKey gains 'whatsapp'. Keep the CHECK in lockstep with
-- IDENTITY_FIELD_KEYS in services/directory/identityScoring.ts (parity test
-- IdentityEvidenceService.test.ts parses the newest definition).
ALTER TABLE mkt_identity_evidence
  DROP CONSTRAINT IF EXISTS chk_identity_evidence_corroborates;

ALTER TABLE mkt_identity_evidence
  ADD CONSTRAINT chk_identity_evidence_corroborates CHECK (
    corroborates <@ ARRAY[
      'name',
      'address',
      'phone',
      'whatsapp',
      'website',
      'hours',
      'primary_category',
      'snap_ebt',
      'attributes'
    ]::text[]
  );
