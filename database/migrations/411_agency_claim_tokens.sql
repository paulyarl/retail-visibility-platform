-- Migration 411: agency annotations on directory_claim_tokens — the
-- agency-initiated claim half of §9.5.1 ("find existing tenant OR claim new
-- listing").
--
-- An agency picks an unclaimed published seed; the platform mints a standard
-- claim token (DirectoryPresenceSeedService.inviteSeed) and stamps these two
-- columns. The merchant then runs the normal claim flow — bound-email OTP +
-- owner verification — which IS the §8.2 explicit authorization for the
-- 'claim' scope (the invite email names the agency; the badge surfaces the
-- link afterwards). On acceptClaim success, DirectoryClaimService reads the
-- annotation and hands the tenant to PartnerLinkService.activateFromClaim:
-- org link + metadata stamp + partner_referrals row + the canonical
-- agency_client_authorizations row with consent_proof
-- { kind: 'claim_activity', ref: <token id> }.
--
--   agency_org_id  — the agency org that initiated the claim. NULL on
--                    operator/self-serve tokens (the overwhelming majority).
--   agency_scopes  — scopes the claim acceptance consents to. Always
--                    '{claim}' today: the claim page's consent covers
--                    claiming the listing only. Broader scopes (pos/billing/
--                    gbp) still require the §9.5.2 portal invitation — the
--                    claim page does not display a scope grant, so minting
--                    one would over-read the merchant's consent.

BEGIN;

ALTER TABLE directory_claim_tokens
  ADD COLUMN IF NOT EXISTS agency_org_id VARCHAR(60) NULL
    REFERENCES organizations_list(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS agency_scopes TEXT[] NULL;

-- Portal "pending claims" list: unconsumed agency tokens per org.
CREATE INDEX IF NOT EXISTS idx_dct_agency_org
  ON directory_claim_tokens (agency_org_id)
  WHERE agency_org_id IS NOT NULL;

COMMIT;
