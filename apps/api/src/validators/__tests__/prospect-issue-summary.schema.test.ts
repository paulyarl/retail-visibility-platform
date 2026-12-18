import { describe, it, expect } from 'vitest';
import { resolveOutputSchema } from '../market-analysis.schema';
import {
  prospectIssueSummarySchema,
  PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME,
  PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX,
} from '../prospect-issue-summary.schema';

describe('prospect_issue_summary schema', () => {
  it('accepts a plain-text summary with structured issues', () => {
    const parsed = prospectIssueSummarySchema.safeParse({
      summary: '• Missing website\n• Unclaimed Google profile',
      issues: [
        { issue: 'Missing website', why_it_matters: 'No owned surface', priority: 'high' },
        { issue: 'Unclaimed Google profile', priority: 'medium' },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it('accepts a summary without the optional issues array', () => {
    const parsed = prospectIssueSummarySchema.safeParse({ summary: '• One issue' });
    expect(parsed.success).toBe(true);
  });

  it('rejects a payload with no summary text', () => {
    expect(prospectIssueSummarySchema.safeParse({ issues: [] }).success).toBe(false);
    expect(prospectIssueSummarySchema.safeParse({ summary: '' }).success).toBe(false);
  });
});

describe('prospect_issue_summary registry entry', () => {
  it('resolves with no audit platform and the prompt suffix', () => {
    const resolved = resolveOutputSchema(PROSPECT_ISSUE_SUMMARY_SCHEMA_NAME);
    expect(resolved).not.toBeNull();
    expect(resolved!.auditPlatform).toBeNull();
    expect(resolved!.promptSuffix).toBe(PROSPECT_ISSUE_SUMMARY_PROMPT_SUFFIX);
    expect(resolved!.validator.safeParse({ summary: '• One issue' }).success).toBe(true);
  });
});
