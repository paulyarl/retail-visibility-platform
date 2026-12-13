-- Migration 404: Intake legal acceptance + per-seed claim activity history
--
-- Two halves of the same consent-of-record story:
--
--   1) The public intake forms (Add Your Business + Suggest a Business) now
--      carry the same Terms/Privacy acceptance contract the claim page uses
--      (CLAIM_LEGAL_DOCUMENTS — shared via lib/legal-documents.ts). Acceptance
--      is validated server-side and persisted:
--        - directory_presence_submission_verifications.legal_acceptance —
--          consent captured at anonymous submit time, carried into the seed's
--          claim_activity when the email verification confirms
--        - directory_presence_suggestions.legal_acceptance — consent on the
--          suggestion row (a rejected suggestion never mints a seed, but the
--          record of what the submitter agreed to still matters)
--
--   2) directory_presence_seeds.claim_activity — append-only JSONB event log
--      of the seed's claim lifecycle: origin events ('owner_submission.created',
--      'public_suggestion.submitted', 'public_suggestion.approved') through the
--      claim funnel ('directory_claim.initiate_otp' → 'request_email_verification'
--      → 'verify_email' → 'submit_approval_request' → 'owner_verification' →
--      'approve_request'/'reject_request' → 'accept'). Entries:
--        { at, event, actor, actorType, ip, userAgent, details }
--      Written by DirectoryPresenceSeedService.appendClaimActivity. This mirrors
--      the audit_log 'directory_claim.*' actions into a durable per-seed record
--      the flag-gated, non-seed-scoped audit_log can't give — the seed detail
--      GET selects *, so the history surfaces to operators for free.
--
-- After running: cd apps/api && doppler run --config local -- npx prisma db pull && npx prisma generate

BEGIN;

ALTER TABLE directory_presence_seeds
  ADD COLUMN IF NOT EXISTS claim_activity JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE directory_presence_suggestions
  ADD COLUMN IF NOT EXISTS legal_acceptance JSONB;

ALTER TABLE directory_presence_submission_verifications
  ADD COLUMN IF NOT EXISTS legal_acceptance JSONB;

COMMIT;
