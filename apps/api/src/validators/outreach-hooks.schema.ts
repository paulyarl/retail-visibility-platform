/**
 * Outreach Hooks Output Schema — the analyst-touch hook suggestions artifact.
 *
 * Spec: docs/LocalBiz/PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC.md §5.3 —
 * converts HookSuggestionService's compute-on-read suggestions into the
 * standard render→execute/import lane. Imports land in mkt_audits_list with
 * platform='outreach_hooks' (auditPlatform in OUTPUT_SCHEMA_REGISTRY); the
 * compose read prefers the latest artifact row and falls back to
 * HookSuggestionService.suggestForCampaign.
 *
 * `angle` is constrained to the hook-library vocabulary plus 'custom' — the
 * composer renders the suggestion by angle/label, so invented angles would
 * be invisible. An unrecognized angle COERCES to 'custom' rather than
 * rejecting the artifact: a vocabulary near-miss on one suggestion must not
 * nuke the whole batch (the label/body still carry the hook; 'custom' is the
 * designed escape hatch). `signal_refs` cites the audit signals + attribution
 * keys the hook leans on (provenance for QC).
 */

import { z } from 'zod';
import { isValidHookAngle } from '../services/outreach-openers/hook-library';

export const OUTREACH_HOOKS_SCHEMA_NAME = 'outreach_hooks' as const;

const hookSuggestionSchema = z
  .object({
    angle: z
      .string()
      .transform((s) => (s === 'custom' || isValidHookAngle(s) ? s : 'custom')),
    label: z.string().min(1),
    body: z.string().min(1),
    subject: z.string().optional(),
    signal_refs: z
      .array(z.string().min(1))
      .describe('Audit signal codes / attribution keys this hook leans on')
      .default([]),
  })
  .passthrough();

export const outreachHooksSchema = z
  .object({
    suggestions: z.array(hookSuggestionSchema).min(1),
  })
  .passthrough();

export type OutreachHooksOutput = z.infer<typeof outreachHooksSchema>;

export const OUTREACH_HOOKS_PROMPT_SUFFIX = `

OUTPUT FORMAT — Return ONLY valid JSON matching this schema (no markdown fences, no commentary):

{
  "suggestions": [
    {
      "angle": "<hook-library angle or \\"custom\\">",
      "label": "<short operator-facing label>",
      "body": "<the hook copy — merchant voice, second person, owner reads it>",
      "subject": "<optional email subject line>",
      "signal_refs": ["<audit signal / attribution key the hook leans on>"]
    }
  ]
}

"body" and "subject" are merchant-facing — plain words, second person, no internal or technical vocabulary. "signal_refs" is internal QC and may cite codes/keys.
`;
