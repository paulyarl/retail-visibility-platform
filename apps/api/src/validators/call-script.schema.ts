/**
 * Call Script Output Schema — the analyst-touch call script artifact.
 *
 * Spec: docs/LocalBiz/PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC.md §5.2 —
 * converts CallScriptService's compute-on-read assembly into the standard
 * render→execute/import lane. Imports land in mkt_audits_list with
 * platform='call_script' (auditPlatform in OUTPUT_SCHEMA_REGISTRY); the
 * compose read prefers the latest artifact row and falls back to
 * CallScriptService deterministic assembly.
 *
 * Stage shapes mirror CallScriptService exactly:
 *   - campaign scripts: verify → hook → bridge → ask → close
 *   - seed scripts: verify → report_hook → verification → pain_probe →
 *     transition → claim_ask → close
 * Each stage is `{line, basis?}`; `stage_sources` cites the audit signal /
 * attribution keys the analyst leaned on (provenance for QC, F2 lanes=both).
 */

import { z } from 'zod';

export const CALL_SCRIPT_SCHEMA_NAME = 'call_script' as const;

/** A spoken stage — `line` is the owner-facing copy, `basis` the internal
 *  reason this line exists (auditor note, never spoken). */
const stageSchema = z
  .object({
    line: z.string().min(1),
    basis: z.string().optional(),
  })
  .passthrough();

/** Seed-side optional stages (pain_probe / transition are null without an
 *  anchor in the deterministic assembler — the analyst may emit null too). */
const nullableStageSchema = stageSchema.nullable();

const campaignStagesSchema = z
  .object({
    verify: stageSchema,
    hook: stageSchema,
    bridge: stageSchema,
    ask: stageSchema,
    close: stageSchema,
  })
  .passthrough();

const seedStagesSchema = z
  .object({
    verify: stageSchema,
    report_hook: stageSchema,
    verification: stageSchema,
    pain_probe: nullableStageSchema,
    transition: nullableStageSchema,
    claim_ask: stageSchema,
    close: stageSchema,
  })
  .passthrough();

const stageSourcesField = z
  .array(z.string().min(1))
  .describe(
    'Audit signal codes / attribution keys (reason_key, weakness_key) the ' +
    'script leans on — QC diff, not copy input.',
  );

export const callScriptSchema = z.discriminatedUnion('script_kind', [
  z
    .object({
      script_kind: z.literal('campaign'),
      stages: campaignStagesSchema,
      stage_sources: stageSourcesField.default([]),
    })
    .passthrough(),
  z
    .object({
      script_kind: z.literal('seed'),
      stages: seedStagesSchema,
      stage_sources: stageSourcesField.default([]),
    })
    .passthrough(),
]);

export type CallScriptOutput = z.infer<typeof callScriptSchema>;

export const CALL_SCRIPT_PROMPT_SUFFIX = `

OUTPUT FORMAT — Return ONLY valid JSON matching this schema (no markdown fences, no commentary):

Campaign (pitch) script:
{
  "script_kind": "campaign",
  "stages": {
    "verify": { "line": "<spoken line>", "basis": "<internal note — optional>" },
    "hook": { "line": "...", "basis": "..." },
    "bridge": { "line": "...", "basis": "..." },
    "ask": { "line": "...", "basis": "..." },
    "close": { "line": "...", "basis": "..." }
  },
  "stage_sources": ["<audit signal / attribution key used>"]
}

Seed (verification) script:
{
  "script_kind": "seed",
  "stages": {
    "verify": { "line": "...", "basis": "..." },
    "report_hook": { "line": "...", "basis": "..." },
    "verification": { "line": "...", "basis": "..." },
    "pain_probe": { "line": "...", "basis": "..." } | null,
    "transition": { "line": "...", "basis": "..." } | null,
    "claim_ask": { "line": "...", "basis": "..." },
    "close": { "line": "...", "basis": "..." }
  },
  "stage_sources": ["<audit signal / attribution key used>"]
}

Every stage "line" is spoken to the owner — write in merchant voice (plain words, second person, no internal vocabulary). "basis" and "stage_sources" are internal QC fields and may cite codes/keys.
`;
