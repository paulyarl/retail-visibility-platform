/**
 * Shared legal-document registry for public intake + claim surfaces.
 *
 * The claim page's consent contract (Terms of Service + Privacy Policy
 * acceptance) is the same contract the public intake forms — Add Your
 * Business, Suggest a Business — enforce. One registry keeps the versions
 * in lockstep: bump a version here when the underlying document changes and
 * every surface that renders the links re-validates against it. A stale
 * version submitted after a bump fails with
 * legal_acceptance_version_mismatch so the submitter re-reviews the current
 * text.
 */
import { z } from 'zod';

export const CLAIM_LEGAL_DOCUMENTS = {
  terms: {
    label: 'Terms of Service',
    path: '/terms',
    version: 'terms-2026-12',
  },
  privacy: {
    label: 'Privacy Policy',
    path: '/privacy',
    version: 'privacy-2026-11',
  },
} as const;

/**
 * Client-submitted acceptance payload. Versions ride with the acceptance so
 * the server can detect a stale form (document bumped between page load and
 * submit). Optional at the schema level — the service-layer validator turns
 * absence/staleness into the same errors the claim flow returns.
 */
export const legalAcceptanceSchema = z.object({
  accepted: z.boolean(),
  termsVersion: z.string().min(1).max(64).optional(),
  privacyVersion: z.string().min(1).max(64).optional(),
});

export type LegalAcceptanceInput = z.infer<typeof legalAcceptanceSchema>;

export interface LegalAcceptanceVerdict {
  error: 'legal_acceptance_required' | 'legal_acceptance_version_mismatch';
  legalAcceptanceRequired?: boolean;
}

/**
 * Validate a client-submitted acceptance against the current document
 * registry. Mirrors the claim gate in DirectoryClaimService.initiateClaim:
 * absent/false acceptance → required; stale/missing versions → mismatch.
 */
export function validateLegalAcceptance(
  legal?: LegalAcceptanceInput | { accepted?: boolean; termsVersion?: string; privacyVersion?: string } | null,
): LegalAcceptanceVerdict | null {
  if (!legal?.accepted) {
    return { error: 'legal_acceptance_required', legalAcceptanceRequired: true };
  }
  if (
    legal.termsVersion !== CLAIM_LEGAL_DOCUMENTS.terms.version ||
    legal.privacyVersion !== CLAIM_LEGAL_DOCUMENTS.privacy.version
  ) {
    return { error: 'legal_acceptance_version_mismatch' };
  }
  return null;
}

/**
 * The stored consent snapshot — same shape the claim flow mints into
 * owner_verification.legalAcceptance (migration 274).
 */
export function buildLegalAcceptanceRecord(
  legal: { termsVersion?: string | null; privacyVersion?: string | null },
  ctx?: { ip?: string | null; userAgent?: string | null },
) {
  return {
    acceptedAt: new Date().toISOString(),
    termsVersion: legal.termsVersion ?? null,
    privacyVersion: legal.privacyVersion ?? null,
    ip: ctx?.ip ?? null,
    userAgent: ctx?.userAgent ?? null,
  };
}
