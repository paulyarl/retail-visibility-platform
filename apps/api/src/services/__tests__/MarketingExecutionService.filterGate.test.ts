/**
 * Unit tests for the executeSingle quality gate (checkOutputAgainstSchema) —
 * the filter-flag lane that feeds mkt_filter_flags_list and the Filter Review
 * inbox. Pure function tests; no Prisma.
 */

import { describe, it, expect } from 'vitest';
import { checkOutputAgainstSchema } from '../MarketingExecutionService';
import { CURATED_REVIEW_SELECTION_SCHEMA_NAME } from '../../validators/curated-review-selection.schema';
import { RAW_JSON_SCHEMA_NAME } from '../../validators/market-analysis.schema';

const VALID_SELECTION = JSON.stringify({
  selected_reviews: [
    { platform: 'google', text: 'Great service, highly recommend', rating: 5 },
  ],
});

describe('checkOutputAgainstSchema', () => {
  it('skips when no schema is declared or the name is not registered', () => {
    expect(checkOutputAgainstSchema('anything', null).status).toBe('skipped');
    expect(checkOutputAgainstSchema('anything', undefined).status).toBe('skipped');
    expect(checkOutputAgainstSchema('anything', 'not_a_real_schema').status).toBe('skipped');
  });

  it('passes when the output contains schema-valid JSON', () => {
    const result = checkOutputAgainstSchema(VALID_SELECTION, CURATED_REVIEW_SELECTION_SCHEMA_NAME);
    expect(result.status).toBe('pass');
    expect(result.issues).toBeNull();
  });

  it('passes when valid JSON is embedded in markdown fences / prose', () => {
    const wrapped = `Here is the selection:\n\`\`\`json\n${VALID_SELECTION}\n\`\`\`\nDone.`;
    expect(checkOutputAgainstSchema(wrapped, CURATED_REVIEW_SELECTION_SCHEMA_NAME).status).toBe('pass');
  });

  it('fails with field-level issues when the JSON violates the schema', () => {
    const bad = JSON.stringify({ selected_reviews: [{ platform: 'google' }] }); // missing required `text`
    const result = checkOutputAgainstSchema(bad, CURATED_REVIEW_SELECTION_SCHEMA_NAME);
    expect(result.status).toBe('fail');
    expect(result.issues).not.toBeNull();
    expect(result.issues![0].path).toContain('selected_reviews');
  });

  it('fails with null issues when no JSON can be extracted at all', () => {
    const result = checkOutputAgainstSchema('Sorry, I cannot help with that.', CURATED_REVIEW_SELECTION_SCHEMA_NAME);
    expect(result.status).toBe('fail');
    expect(result.issues).toBeNull();
  });

  it('raw_json accepts any JSON object or array but still rejects non-JSON', () => {
    expect(checkOutputAgainstSchema('{"free": "form"}', RAW_JSON_SCHEMA_NAME).status).toBe('pass');
    expect(checkOutputAgainstSchema('[1,2,3]', RAW_JSON_SCHEMA_NAME).status).toBe('pass');
    expect(checkOutputAgainstSchema('plain prose, no json', RAW_JSON_SCHEMA_NAME).status).toBe('fail');
  });
});
