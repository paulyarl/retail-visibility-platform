/**
 * Prospect Issue Summary output schema — the composer's "Summarize issues"
 * analyst output (Prospect Communications Hub §3.3).
 *
 * The analyst merges the operator's current message copy with the prospect's
 * existing analyst artifacts (engagement brief, business_analysis audit,
 * fragments) into one prioritized, deduplicated issue summary. Registered in
 * OUTPUT_SCHEMA_REGISTRY with auditPlatform=null — the result is inserted
 * into a composed message block, not persisted as an audit.
 *
 * Validation posture mirrors the other LLM output schemas: the prompt
 * contract asks for both blocks, while the validator tolerates a missing
 * `issues` array as long as the insertable `summary` text is present.
 */

import { z } from 'zod';

export const PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME = 'prospect_issue_summary' as const;

export const prospectIssueSummaryIssueSchema = z
  .object({
    issue: z.string().min(1),
    why_it_matters: z.string().nullable().optional(),
    priority: z.string().nullable().optional(),
  })
  .passthrough();

export const prospectIssueSummarySchema = z
  .object({
    summary: z.string().min(1),
    issues: z.array(prospectIssueSummaryIssueSchema).optional(),
  })
  .passthrough();

export type ProspectIssueSummary = z.infer<typeof prospectIssueSummarySchema>;

export const PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX = `

OUTPUT FORMAT — Return ONLY valid JSON matching this schema (no markdown fences, no commentary):

{
  "summary": "<the final plain-text issue summary to insert into the message; bullets start with '• '>",
  "issues": [
    {
      "issue": "<short issue name>",
      "why_it_matters": "<one sentence on the business consequence>",
      "priority": "high|medium|low"
    }
  ]
}

The "summary" field is the deliverable. It must be self-contained plain text
(no markdown headings, no emojis, no preamble) and merge the provided message
copy with the analyst evidence rather than repeating either verbatim.
`;
