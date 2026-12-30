/**
 * Seed script: Prospect-origin outreach artifact prompts — the analyst-touch
 * lane for the three compute-on-read services
 * (docs/LocalBiz/PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC.md §5).
 *
 *   - mpt-seed-callscript-001 → output_schema {"name":"call_script"} →
 *     mkt_audits_list platform='call_script' (§5.2)
 *   - mpt-seed-hooks-001 → output_schema {"name":"outreach_hooks"} →
 *     platform='outreach_hooks' (§5.3)
 *   - mpt-seed-announce-001 → output_schema {"name":"announce_draft"} →
 *     platform='announce_draft' (§5.4 — bronze lane only, F3)
 *   - mpt-seed-websitepitch-001 → output_schema {"name":"website_pitch_draft"}
 *     → platform='website_pitch_draft' (PB-08 / A7 pitch, same F3 bronze lane)
 *
 * All three are prompt_type 'seek' + business scope, so resolvePrompt's role
 * classification lands them on category_audit — the F1 leads block appends
 * free (dual-frame is the deliberate choice, §5.1). The announce draft's
 * leads block renders lanes:'bronze' — weakness keys never reach the
 * business-facing prompt.
 *
 * Mirrors the seed-engagement-brief pattern: canonical bodies live in
 * src/scripts/*-default-body.md and re-apply when the seed-version marker
 * drifts. output_schema is force-applied on every run (marker gates body
 * transforms, not column fixes).
 *
 * Idempotent: creates templates when absent, re-applies bodies on marker
 * drift, skips when current. Safe to re-run on any environment.
 *
 * Usage (from apps/api):
 *   doppler run --config local -- npx tsx src/scripts/seed-prospect-artifact-templates.ts
 *   doppler run --config prd -- npx tsx src/scripts/seed-prospect-artifact-templates.ts
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import { MarketingPromptService } from '../services/MarketingPromptService';
import { logger } from '../logger';
import { CALL_SCRIPT_SCHEMA_NAME } from '../validators/call-script.schema';
import { OUTREACH_HOOKS_SCHEMA_NAME } from '../validators/outreach-hooks.schema';
import { ANNOUNCE_DRAFT_SCHEMA_NAME } from '../validators/announce-draft.schema';
import { WEBSITE_PITCH_DRAFT_SCHEMA_NAME } from '../validators/website-pitch-draft.schema';

interface ArtifactTemplate {
  id: string;
  name: string;
  bodyFile: string;
  marker: string;
  outputSchema: { name: string; description: string };
  variables: string[];
}

const TEMPLATES: ArtifactTemplate[] = [
  {
    id: 'mpt-seed-callscript-001',
    name: 'Call Script (Analyst)',
    bodyFile: 'call-script-default-body.md',
    marker: '<!-- seed-version: call-script-default-2026-12-24-v1 -->',
    outputSchema: {
      name: CALL_SCRIPT_SCHEMA_NAME,
      description:
        'Analyst-touch call script — stages mirror CallScriptService ' +
        '(verify/hook/bridge/ask/close for campaigns; verify/report_hook/' +
        'verification/pain_probe/transition/claim_ask/close for seeds) plus ' +
        'stage_sources provenance. Supersedes deterministic assembly on ' +
        'presence only.',
    },
    variables: [
      'business_name', 'city', 'state', 'category',
      'audit_json', 'identity_packet', 'link_vars', 'prospect_origin',
    ],
  },
  {
    id: 'mpt-seed-hooks-001',
    name: 'Outreach Hooks (Analyst)',
    bodyFile: 'outreach-hooks-default-body.md',
    marker: '<!-- seed-version: outreach-hooks-default-2026-12-24-v1 -->',
    outputSchema: {
      name: OUTREACH_HOOKS_SCHEMA_NAME,
      description:
        'Analyst-touch hook suggestions — ranked {angle,label,body,subject?,' +
        'signal_refs[]} entries; angle constrained to the hook-library ' +
        'vocabulary or custom. Supersedes HookSuggestionService on presence only.',
    },
    variables: [
      'business_name', 'city', 'state', 'category',
      'audit_json', 'triggered_signals', 'platform_weights',
      'emerging_archetype', 'prospect_origin',
    ],
  },
  {
    id: 'mpt-seed-announce-001',
    name: 'Announce Draft (Analyst)',
    bodyFile: 'announce-draft-default-body.md',
    marker: '<!-- seed-version: announce-draft-default-2026-12-24-v1 -->',
    outputSchema: {
      name: ANNOUNCE_DRAFT_SCHEMA_NAME,
      description:
        'Analyst-touch announce email — {subject, body, provenance_refs[]}; ' +
        'business-facing F3, bronze provenance only (weakness keys are ' +
        'enum-rejected). Supersedes the deterministic announce draft on ' +
        'presence only.',
    },
    variables: [
      'business_name', 'city', 'state', 'category',
      'deterministic_draft', 'link_vars', 'place_url', 'claim_url',
      'prospect_origin',
    ],
  },
  {
    id: 'mpt-seed-websitepitch-001',
    name: 'Website Pitch Draft (Analyst)',
    bodyFile: 'website-pitch-draft-default-body.md',
    marker: '<!-- seed-version: website-pitch-draft-default-2026-12-24-v1 -->',
    outputSchema: {
      name: WEBSITE_PITCH_DRAFT_SCHEMA_NAME,
      description:
        'Analyst-touch website-acquisition pitch (PB-08 / A7) — ' +
        '{subject, body, provenance_refs[]}; business-facing F3, bronze ' +
        'provenance only (weakness keys are enum-rejected). Supersedes ' +
        'WebsitePitchEmailService’s deterministic spec copy on presence only.',
    },
    variables: [
      'business_name', 'city', 'state', 'category',
      'deterministic_draft', 'website_state', 'salutation',
      'prospect_origin',
    ],
  },
];

function loadBody(tpl: ArtifactTemplate): string {
  const body = readFileSync(join(__dirname, tpl.bodyFile), 'utf8');
  if (!body.includes(tpl.marker)) {
    throw new Error(
      `${tpl.bodyFile} is missing its seed-version marker — the asset is the canonical body and must carry the marker for the idempotency gate.`,
    );
  }
  return body;
}

async function main() {
  const service = MarketingPromptService.getInstance();
  const prisma = (service as any).prisma;

  for (const tpl of TEMPLATES) {
    const body = loadBody(tpl);
    const existing = await prisma.mkt_prompt_templates_list.findUnique({
      where: { id: tpl.id },
    });

    if (!existing) {
      await prisma.mkt_prompt_templates_list.create({
        data: {
          id: tpl.id,
          name: tpl.name,
          prompt_type: 'seek',
          scope: 'business',
          category: 'Outreach Artifacts',
          body,
          variables: tpl.variables,
          output_schema: tpl.outputSchema,
          is_active: true,
          is_default: true,
          created_by: 'system',
        },
      });
      logger.info('Created prospect artifact template', undefined, {
        templateId: tpl.id,
        outputSchema: tpl.outputSchema.name,
      });
      continue;
    }

    const needsOutputSchema =
      (existing.output_schema as { name?: string } | null)?.name !==
      tpl.outputSchema.name;
    const bodyStale = !(existing.body ?? '').includes(tpl.marker);

    if (!bodyStale && !needsOutputSchema) {
      logger.info('Already wired — skipping', undefined, {
        templateId: tpl.id,
      });
      continue;
    }

    await prisma.mkt_prompt_templates_list.update({
      where: { id: tpl.id },
      data: {
        ...(bodyStale ? { body, variables: tpl.variables } : {}),
        output_schema: tpl.outputSchema,
        is_active: true,
        updated_at: new Date(),
      },
    });
    logger.info('Updated prospect artifact template', undefined, {
      templateId: tpl.id,
      bodyReapplied: bodyStale,
    });
  }
  process.exit(0);
}

main().catch((err) => {
  logger.error('Seed script failed', undefined, {
    error: err instanceof Error ? { message: err.message, stack: err.stack } : String(err),
  });
  process.exit(1);
});
