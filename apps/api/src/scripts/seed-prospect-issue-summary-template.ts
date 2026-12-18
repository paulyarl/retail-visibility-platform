/**
 * Seed script: Prospect Issue Summary — the composer's "Summarize issues"
 * analyst prompt (mpt-prospect-issue-summary-001).
 *
 * Spec: docs/LocalBiz/PROSPECT_COMMUNICATIONS_HUB_SPEC.md §3.3 — the
 * multi-archetype issue summary merges the operator's composed message copy
 * with the prospect's analyst artifacts (engagement brief, business_analysis
 * audit, fragments). The service falls back to the bundled body in
 * src/services/prospect-issue-summary-prompt.ts when this row is absent; the
 * seeded row lets operators tune the prompt in the Prompt Library.
 *
 * output_schema is {"name":"prospect_issue_summary"} so external-lane imports
 * resolve the validator through OUTPUT_SCHEMA_REGISTRY.
 *
 * Idempotent: creates the template when absent, updates when the canonical
 * body / output_schema drifted, skips when current. Safe to re-run on any
 * environment.
 *
 * Usage (from apps/api):
 *   doppler run --config local -- npx tsx src/scripts/seed-prospect-issue-summary-template.ts
 *   doppler run --config prd -- npx tsx src/scripts/seed-prospect-issue-summary-template.ts
 */

import { MarketingPromptService } from '../services/MarketingPromptService';
import { logger } from '../logger';
import {
  PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
  PROSPECT_ISSUE_SUMMARY_VARIABLES,
  PROSPECT_ISSUE_SUMMARY_DEFAULT_BODY,
} from '../services/prospect-issue-summary-prompt';
import { PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME } from '../validators/prospect-issue-summary.schema';

const PROSPECT_ISSUE_SUMMARY_OUTPUT_SCHEMA = {
  name: PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME,
  description:
    'Composer issue summary — prioritized plain-text summary merging the ' +
    'message copy with the engagement brief and business analysis evidence.',
};

async function main() {
  const service = MarketingPromptService.getInstance();
  const prisma = (service as any).prisma;

  const body = PROSPECT_ISSUE_SUMMARY_DEFAULT_BODY;
  const existing = await prisma.mkt_prompt_templates_list.findUnique({
    where: { id: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID },
  });

  if (!existing) {
    await prisma.mkt_prompt_templates_list.create({
      data: {
        id: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
        name: 'Prospect Issue Summary',
        prompt_type: 'fulfill',
        scope: 'business',
        category: 'Prospect Comms',
        body,
        variables: PROSPECT_ISSUE_SUMMARY_VARIABLES,
        output_schema: PROSPECT_ISSUE_SUMMARY_OUTPUT_SCHEMA,
        is_active: true,
        is_default: false,
        created_by: 'system',
      },
    });
    logger.info('Created prospect issue summary template', undefined, {
      templateId: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
    });
    process.exit(0);
  }

  const needsOutputSchema =
    (existing.output_schema as { name?: string } | null)?.name !==
    PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME;
  const bodyStale = existing.body !== body;

  if (!bodyStale && !needsOutputSchema) {
    logger.info('Already wired — skipping: Prospect Issue Summary', undefined, {
      templateId: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
    });
    process.exit(0);
  }

  await prisma.mkt_prompt_templates_list.update({
    where: { id: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID },
    data: {
      ...(bodyStale ? { body, variables: PROSPECT_ISSUE_SUMMARY_VARIABLES } : {}),
      output_schema: PROSPECT_ISSUE_SUMMARY_OUTPUT_SCHEMA,
      is_active: true,
      updated_at: new Date(),
    },
  });
  logger.info('Updated prospect issue summary template', undefined, {
    templateId: PROSPECT_ISSUE_SUMMARY_TEMPLATE_ID,
    bodyReapplied: bodyStale,
  });
  process.exit(0);
}

main().catch((err) => {
  logger.error('Seed script failed', undefined, {
    error: err instanceof Error ? { message: err.message, stack: err.stack } : String(err),
  });
  process.exit(1);
});
