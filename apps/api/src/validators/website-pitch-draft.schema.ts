/**
 * Website Pitch Draft Output Schema — the analyst-touch website-acquisition
 * email artifact (PB-08 / A7).
 *
 * Mirrors announce-draft.schema.ts (PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC
 * §5.4 pattern): converts WebsitePitchEmailService's compute-on-read
 * deterministic draft into the standard render→execute/import lane.
 * Imports land in mkt_audits_list with platform='website_pitch_draft'
 * (auditPlatform in OUTPUT_SCHEMA_REGISTRY); the draft/send read prefers
 * the latest artifact row and falls back to the spec'd deterministic copy
 * (docs/LocalBiz/WEBSITE_PITCH_EMAIL_SPEC.md).
 *
 * Lanes: bronze only (F3) — this draft is business-facing. Weakness keys
 * never reach it: the prompt renders prospect_origin with lanes:'bronze',
 * the leads block's weakness section is suppressed, and `provenance_refs`
 * is enum-validated against bronze catalog reason_keys only.
 */

import { z } from 'zod';
import { isBronzeReasonKey } from './announce-draft.schema';

export const WEBSITE_PITCH_DRAFT_SCHEMA_NAME = 'website_pitch_draft' as const;

export const websitePitchDraftSchema = z
  .object({
    subject: z.string().min(1),
    body: z.string().min(1),
    provenance_refs: z
      .array(z.string().refine(isBronzeReasonKey, {
        message:
          'provenance_refs entries must be bronze catalog reason_keys ' +
          '(mkt_bronze_reason_catalog) — weakness keys are not permitted on ' +
          'this business-facing artifact',
      }))
      .default([]),
  })
  .passthrough();

export type WebsitePitchDraftOutput = z.infer<typeof websitePitchDraftSchema>;

export const WEBSITE_PITCH_DRAFT_PROMPT_SUFFIX = `

OUTPUT FORMAT — Return ONLY valid JSON matching this schema (no markdown fences, no commentary):

{
  "subject": "<email subject line — merchant voice>",
  "body": "<full email body — merchant voice, the owner reads this verbatim>",
  "provenance_refs": ["<bronze catalog reason_key the copy leaned on>"]
}

subject and body are business-facing — plain words, second person, no internal or technical vocabulary, no weakness claims. provenance_refs may cite bronze catalog reason_keys only.
`;
