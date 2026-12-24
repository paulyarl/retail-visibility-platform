/**
 * MarketingPromptService — Prompt template CRUD + AI execution
 *
 * Manages versioned prompt templates and executes them via AIProviderService.
 * Quality filter flags are created for responses that fail validation checks.
 *
 * Pattern: singleton extends BaseService
 * Design doc: docs/LocalBiz/local_marketing_ops_gap_analysis_and_optimized_plan.md
 */

import { BaseService } from './BaseService';
import { logger } from '../logger';
import type { RequestCtx } from '../context';
import { createHash } from 'crypto';
import { generatePromptTemplateId, generatePromptExecutionId, generateFilterFlagId, generateMarketingAuditId } from '../lib/id-generator';
import { isStubBusinessAnalysisAudit } from '../lib/marketing-audits';
import { resolveOutputSchema } from '../validators/market-analysis.schema';
import { applyRenderControlCoverageGate, BUSINESS_ANALYSIS_SCHEMA_NAME, normalizeBusinessAnalysisPayload } from '../validators/business-analysis.schema';
import { ENGAGEMENT_BRIEF_SCHEMA_NAME } from '../validators/engagement-brief.schema';
import { normalizeIntelligenceDiscoveryPayload, applyDiscoveryScanContractGate, INTELLIGENCE_DISCOVERY_SCHEMA_NAME } from '../validators/intelligence-discovery.schema';
import { collectProfileSubstrateViolations } from '../validators/intelligence-profile.schema';
import { CATEGORY_ENRICHMENT_SCHEMA_NAME, LOCATION_ENRICHMENT_SCHEMA_NAME, CATEGORY_SET_ENRICHMENT_SCHEMA_NAME } from '../validators/directory-enrichment.schema';
import { assertScopeCompatible, ScopeMismatchError } from './scope-utils';
import { isNationalSentinel } from './intelligence/geography-grid';
import MarketingCampaignService from './MarketingCampaignService';
import { unifiedConfig } from '../config/unifiedConfig';

/**
 * Compute a SHA-256 hash of a prompt template body for provenance stamping
 * (GAP-P4). Stored on mkt_prompt_executions_list.template_body_hash so
 * historical runs can be attributed to the exact prompt text that produced
 * them, even if the template is later updated (mutated in place).
 */
function computeBodyHash(body: string): string {
  return createHash('sha256').update(body).digest('hex');
}

export type PromptType = 'seek' | 'fulfill' | 'filter' | 'retainer' | 'category_analysis' | 'city_analysis' | 'enrichment' | 'fragment';

export type PromptScope = 'business' | 'category' | 'city' | 'intelligence';

export type IntelligenceFocus = 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
export type IntelligenceCampaignKind = 'discovery' | 'establishment';

export interface PromptTemplateInput {
  name: string;
  promptType: PromptType;
  scope?: PromptScope;
  category?: string;
  tone?: string;
  body: string;
  variables?: any;
  outputSchema?: any;
  isDefault?: boolean;
  createdBy?: string;
  fragmentKind?: string;
  intelligenceFocus?: IntelligenceFocus | null;
  intelligenceCampaignKind?: IntelligenceCampaignKind | null;
  /** Optional deterministic ID (used by seed scripts for idempotent upsert). */
  id?: string;
}

export interface PromptExecutionInput {
  campaignId: string;
  templateId?: string;
  variablesUsed?: any;
  executedBy?: string;
  /** Resolution metadata from resolvePrompt() — profile amplification provenance (§1B). */
  resolution?: {
    profile_id: string | null;
    profile_version: number | null;
    intelligence_mode: 'profile' | 'none';
  };
}

/**
 * Strip common LLM JSON-generation artifacts that produce invalid JSON but are
 * semantically recoverable. Applied before JSON.parse in the external-import
 * flow as a defensive fallback when prompt guardrails don't fully hold.
 *
 * Currently handles:
 *   - Labeled array elements: e.g. `decline_3: { "rank": 3, ... }` inside a
 *     JSON array. LLMs sometimes emit JS-object-key syntax for subsequent
 *     array elements when the schema example only shows one element. The label
 *     (identifier followed by a colon) is stripped, leaving a bare `{ ... }`.
 *   - Trailing commas: e.g. `"rationale": "...",\n}`. A comma whose next
 *     non-whitespace character is `}` or `]` is dropped. The scan is
 *     string-aware so commas inside string literals are preserved.
 *
 * Does NOT mutate the original string; returns a cleaned copy. If cleaning
 * fails or the input is unchanged, the original is returned so JSON.parse can
 * surface the original parse error.
 */
export function normalizeExternalJsonText(raw: string): string {
  let text = raw.trim();

  // Some callers JSON.stringify the model output before JSON.stringify-ing the
  // request body, leaving raw_output as a JSON string containing JSON. Unwrap
  // that representation so schema validation sees the scan object itself.
  for (let depth = 0; depth < 2 && text.startsWith('"'); depth++) {
    try {
      const decoded = JSON.parse(text);
      if (typeof decoded !== 'string') break;
      text = decoded.trim();
    } catch {
      break;
    }
  }

  return text;
}

export function stripLlmJsonArtifacts(raw: string): string {
  try {
    let text = raw;

    // 1. Extract from ```json ... ``` or ``` ... ``` code fences.
    //    LLMs often wrap JSON output in markdown code blocks.
    const fenceMatch = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/i);
    if (fenceMatch) {
      text = fenceMatch[1].trim();
    }

    // 2. If the text is not pure JSON (starts with `{` or `[`), try to extract
    //    the outermost JSON object or array by finding the first `{` or `[`
    //    and matching to the corresponding closing `}` or `]`.
    const firstBrace = text.search(/[{[]/);
    if (firstBrace > 0) {
      const openChar = text[firstBrace];
      const closeChar = openChar === '{' ? '}' : ']';
      // Find the matching closing brace by counting depth
      let depth = 0;
      let inString = false;
      let escape = false;
      let endIdx = -1;
      for (let i = firstBrace; i < text.length; i++) {
        const ch = text[i];
        if (escape) { escape = false; continue; }
        if (ch === '\\' && inString) { escape = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (inString) continue;
        if (ch === openChar) depth++;
        else if (ch === closeChar) {
          depth--;
          if (depth === 0) { endIdx = i; break; }
        }
      }
      if (endIdx > firstBrace) {
        text = text.substring(firstBrace, endIdx + 1);
      }
    }

    // 3. Strip a leading identifier label immediately preceding a `{` that itself
    //    follows a `,` or `[` (i.e. an array context). Matches patterns like:
    //    `, decline_3: {`  →  `, {`
    //    `[ city_1: {`     →  `[ {`
    //    The label is a bare word (letters, digits, underscore) followed by `:`.
    //    We require whitespace or nothing between the comma/bracket and the label.
    text = text.replace(/([\[,])\s*[A-Za-z_][A-Za-z0-9_]*\s*:\s*\{/g, '$1 {');

    // 4. Strip trailing commas before a closing `}` or `]` — a common LLM
    //    artifact (`"key": "value",\n}`). String-aware: commas inside string
    //    literals are left untouched.
    let repaired = '';
    let inString = false;
    let escape = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (escape) { repaired += ch; escape = false; continue; }
      if (ch === '\\' && inString) { repaired += ch; escape = true; continue; }
      if (ch === '"') { inString = !inString; repaired += ch; continue; }
      if (inString) { repaired += ch; continue; }
      if (ch === ',') {
        let j = i + 1;
        while (j < text.length && /\s/.test(text[j])) j++;
        if (text[j] === '}' || text[j] === ']') continue;
      }
      repaired += ch;
    }
    text = repaired;

    return text;
  } catch {
    return raw;
  }
}

/**
 * Extract all top-level JSON objects/arrays from a raw text string as
 * separate substrings (not yet parsed). Used when an external agent's
 * raw_output contains multiple JSON payloads — e.g. a chained prompt that
 * emits a competitive audit followed by a category intelligence profile —
 * and we need to find the one matching the expected output schema.
 *
 * Handles markdown code fences (```json ... ```): fenced block contents are
 * collected and scanned alongside any unfenced JSON. Returns candidates in
 * order of appearance.
 */
export function extractJsonCandidates(raw: string): string[] {
  const candidates: string[] = [];
  let text = raw;

  // Collect all ```json ... ``` fenced blocks; use their contents as the
  // search text. If no fences are present, scan the raw text directly.
  const fenceGlobal = /```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/gi;
  const fenceMatches = [...text.matchAll(fenceGlobal)];
  if (fenceMatches.length > 0) {
    text = fenceMatches.map((m) => m[1]).join('\n');
  }

  // Scan for top-level { or [ and extract each balanced block.
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '{' || ch === '[') {
      const openChar = ch;
      const closeChar = openChar === '{' ? '}' : ']';
      let depth = 0;
      let inString = false;
      let escape = false;
      let endIdx = -1;
      for (let j = i; j < text.length; j++) {
        const c = text[j];
        if (escape) { escape = false; continue; }
        if (c === '\\' && inString) { escape = true; continue; }
        if (c === '"') { inString = !inString; continue; }
        if (inString) continue;
        if (c === openChar) depth++;
        else if (c === closeChar) {
          depth--;
          if (depth === 0) { endIdx = j; break; }
        }
      }
      if (endIdx > i) {
        candidates.push(text.substring(i, endIdx + 1));
        i = endIdx + 1;
      } else {
        i++; // unbalanced opener; skip
      }
    } else {
      i++;
    }
  }
  return candidates;
}

/**
 * Build a user-actionable error message from a JSON.parse failure, surfacing
 * the parse error position and a snippet of the surrounding content so the
 * operator can locate and fix the syntax error in pasted LLM output.
 *
 * V8's SyntaxError for JSON.parse includes a `message` like
 *   "Unexpected non-whitespace character after JSON at position 2732 (line 1 column 2733)"
 * We extract the position, show ~60 chars of context on either side, and mark
 * the exact offset with `<HERE>`.
 */
function formatJsonParseError(e: unknown, raw: string): string {
  const msg = (e as Error).message || 'Unknown parse error';
  const posMatch = msg.match(/position (\d+)/);
  if (!posMatch) {
    return `raw_output is not valid JSON: ${msg}`;
  }
  const pos = parseInt(posMatch[1], 10);
  const start = Math.max(0, pos - 60);
  const end = Math.min(raw.length, pos + 60);
  const before = raw.substring(start, pos);
  const after = raw.substring(pos, end);
  return (
    `raw_output is not valid JSON: ${msg}\n` +
    `Context near offset ${pos}:\n` +
    `${JSON.stringify(before)}<HERE>${JSON.stringify(after)}`
  );
}

export class MarketingPromptService extends BaseService {
  private static instance: MarketingPromptService;

  private constructor() {
    super();
  }

  static getInstance(): MarketingPromptService {
    if (!MarketingPromptService.instance) {
      MarketingPromptService.instance = new MarketingPromptService();
    }
    return MarketingPromptService.instance;
  }

  // ====================
  // PROMPT TEMPLATES
  // ====================

  async createTemplate(input: PromptTemplateInput, ctx?: RequestCtx): Promise<any> {
    const id = input.id || generatePromptTemplateId();
    const scope = input.scope ?? (input.promptType === 'category_analysis' ? 'category' : input.promptType === 'city_analysis' ? 'city' : 'business');
    try {
      if (input.isDefault) {
        await this.clearDefaultForType(input.promptType, scope, input.category, input.tone, input.intelligenceFocus, input.intelligenceCampaignKind);
      }
      const template = await this.prisma.mkt_prompt_templates_list.create({
        data: {
          id,
          name: input.name,
          prompt_type: input.promptType,
          scope,
          category: input.category || null,
          tone: input.tone || null,
          version: 1,
          body: input.body,
          variables: input.variables || null,
          output_schema: input.outputSchema ?? null,
          is_active: true,
          is_default: input.isDefault || false,
          created_by: input.createdBy || null,
          fragment_kind: input.fragmentKind || null,
          intelligence_focus: input.intelligenceFocus ?? null,
          intelligence_campaign_kind: input.intelligenceCampaignKind ?? null,
        },
      });
      logger.info('Prompt template created', ctx, { templateId: id, name: input.name, type: input.promptType });
      return template;
    } catch (error) {
      logger.error('Failed to create prompt template', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async getTemplate(id: string, ctx?: RequestCtx): Promise<any | null> {
    try {
      return await this.prisma.mkt_prompt_templates_list.findUnique({ where: { id } });
    } catch (error) {
      logger.error('Failed to get prompt template', ctx, { error: (error as Error).message, templateId: id });
      throw this.handleError(error, ctx);
    }
  }

  async listTemplates(filters: {
    promptType?: PromptType;
    scope?: PromptScope;
    category?: string;
    tone?: string;
    isActive?: boolean;
    fragmentKind?: string;
    intelligenceFocus?: IntelligenceFocus;
    intelligenceCampaignKind?: IntelligenceCampaignKind;
    /**
     * When set, returns templates whose intelligence_focus /
     * intelligence_campaign_kind match the provided values OR are NULL
     * (legacy/untyped templates). Used by the campaign Prompts tab so a
     * focus+kind campaign sees its matching templates plus any untyped
     * ones, without hiding legacy rows.
     */
    includeNullFocusKind?: boolean;
  } = {}, ctx?: RequestCtx): Promise<any[]> {
    const where: any = {};
    if (filters.promptType) where.prompt_type = filters.promptType;
    if (filters.scope) where.scope = filters.scope;
    if (filters.category) where.category = filters.category;
    if (filters.tone) where.tone = filters.tone;
    if (filters.isActive !== undefined) where.is_active = filters.isActive;
    if (filters.fragmentKind) where.fragment_kind = filters.fragmentKind;

    const hasFocusFilter = filters.intelligenceFocus || filters.intelligenceCampaignKind;
    if (hasFocusFilter) {
      // Per-field wildcard matching: each filtered field matches if the
      // template's value equals the filter value OR (when includeNullFocusKind
      // is set) the template's value is NULL. Fields are combined with AND.
      //
      // This lets focus-agnostic templates (e.g. the Intelligence Profile
      // Establishment template, which has intelligence_campaign_kind=
      // 'establishment' but intelligence_focus=NULL) match campaigns that
      // carry a focus. The previous all-or-nothing logic required BOTH fields
      // to match exactly or BOTH to be NULL, which hid the establishment
      // template from establishment campaigns (the campaign always has a
      // focus since the form requires it).
      const andClauses: any[] = [];
      if (filters.intelligenceFocus) {
        const focusOptions: any[] = [{ intelligence_focus: filters.intelligenceFocus }];
        if (filters.includeNullFocusKind) focusOptions.push({ intelligence_focus: null });
        andClauses.push({ OR: focusOptions });
      }
      if (filters.intelligenceCampaignKind) {
        const kindOptions: any[] = [{ intelligence_campaign_kind: filters.intelligenceCampaignKind }];
        if (filters.includeNullFocusKind) kindOptions.push({ intelligence_campaign_kind: null });
        andClauses.push({ OR: kindOptions });
      }
      where.AND = [...(where.AND ?? []), ...andClauses];
    }

    try {
      return await this.prisma.mkt_prompt_templates_list.findMany({
        where,
        orderBy: [{ is_default: 'desc' }, { created_at: 'desc' }],
      });
    } catch (error) {
      logger.error('Failed to list prompt templates', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async updateTemplate(id: string, input: Partial<PromptTemplateInput>, ctx?: RequestCtx): Promise<any> {
    const data: any = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.promptType !== undefined) data.prompt_type = input.promptType;
    if (input.scope !== undefined) data.scope = input.scope;
    if (input.category !== undefined) data.category = input.category;
    if (input.tone !== undefined) data.tone = input.tone;
    if (input.body !== undefined) data.body = input.body;
    if (input.variables !== undefined) data.variables = input.variables;
    if (input.outputSchema !== undefined) data.output_schema = input.outputSchema;
    if (input.fragmentKind !== undefined) data.fragment_kind = input.fragmentKind;
    if (input.intelligenceFocus !== undefined) data.intelligence_focus = input.intelligenceFocus;
    if (input.intelligenceCampaignKind !== undefined) data.intelligence_campaign_kind = input.intelligenceCampaignKind;
    if (input.isDefault !== undefined) {
      if (input.isDefault) {
        const current = await this.prisma.mkt_prompt_templates_list.findUnique({ where: { id } });
        if (current) {
          const targetScope = (input.scope ?? current.scope) as PromptScope;
          const targetPromptType = (input.promptType ?? current.prompt_type) as PromptType;
          const targetFocus = (input.intelligenceFocus ?? current.intelligence_focus) as IntelligenceFocus | null;
          const targetKind = (input.intelligenceCampaignKind ?? current.intelligence_campaign_kind) as IntelligenceCampaignKind | null;
          await this.clearDefaultForType(
            targetPromptType,
            targetScope,
            input.category ?? current.category,
            input.tone ?? current.tone,
            targetFocus ?? undefined,
            targetKind ?? undefined,
          );
        }
      }
      data.is_default = input.isDefault;
    }

    try {
      return await this.prisma.mkt_prompt_templates_list.update({ where: { id }, data });
    } catch (error) {
      logger.error('Failed to update prompt template', ctx, { error: (error as Error).message, templateId: id });
      throw this.handleError(error, ctx);
    }
  }

  async deleteTemplate(id: string, ctx?: RequestCtx): Promise<void> {
    try {
      await this.prisma.mkt_prompt_templates_list.delete({ where: { id } });
      logger.info('Prompt template deleted', ctx, { templateId: id });
    } catch (error) {
      logger.error('Failed to delete prompt template', ctx, { error: (error as Error).message, templateId: id });
      throw this.handleError(error, ctx);
    }
  }

  async cloneTemplate(id: string, overrides: { name?: string; createdBy?: string } = {}, ctx?: RequestCtx): Promise<any> {
    const original = await this.getTemplate(id, ctx);
    if (!original) {
      throw new Error('Prompt template not found');
    }
    const cloneName = (overrides.name || `Copy of ${original.name}`).slice(0, 100);
    return this.createTemplate({
      name: cloneName,
      promptType: original.prompt_type as PromptType,
      scope: original.scope as PromptScope,
      category: original.category,
      tone: original.tone,
      body: original.body,
      variables: original.variables,
      outputSchema: original.output_schema,
      isDefault: false,
      createdBy: overrides.createdBy,
      fragmentKind: original.fragment_kind ?? undefined,
      intelligenceFocus: (original.intelligence_focus as IntelligenceFocus | null) ?? undefined,
      intelligenceCampaignKind: (original.intelligence_campaign_kind as IntelligenceCampaignKind | null) ?? undefined,
    }, ctx);
  }

  private async clearDefaultForType(
    promptType: string,
    scope: PromptScope,
    category: string | null | undefined,
    tone: string | null | undefined,
    intelligenceFocus?: IntelligenceFocus | null,
    intelligenceCampaignKind?: IntelligenceCampaignKind | null,
  ): Promise<void> {
    await this.prisma.mkt_prompt_templates_list.updateMany({
      where: {
        prompt_type: promptType,
        scope,
        is_default: true,
        ...(category ? { category } : {}),
        ...(tone ? { tone } : {}),
        ...(intelligenceFocus ? { intelligence_focus: intelligenceFocus } : {}),
        ...(intelligenceCampaignKind ? { intelligence_campaign_kind: intelligenceCampaignKind } : {}),
      },
      data: { is_default: false },
    });
  }

  // ====================
  // PROMPT EXECUTIONS
  // ====================

  async createExecution(input: PromptExecutionInput, ctx?: RequestCtx): Promise<any> {
    const id = generatePromptExecutionId();
    try {
      // Snapshot template provenance (GAP-P4) — stamp template_version +
      // template_body_hash (+ optional full body) so historical runs can be
      // attributed to the prompt text that produced them. Also stamp resolution
      // metadata (GAP-P7 §1B) if provided by resolvePrompt().
      let templateVersion: number | null = null;
      let templateBodyHash: string | null = null;
      let templateBodySnapshot: string | null = null;
      if (input.templateId) {
        const tpl = await this.prisma.mkt_prompt_templates_list.findUnique({
          where: { id: input.templateId },
          select: { version: true, body: true },
        });
        if (tpl) {
          templateVersion = tpl.version;
          templateBodyHash = computeBodyHash(tpl.body);
          templateBodySnapshot = tpl.body;
        }
      }

      const execution = await this.prisma.mkt_prompt_executions_list.create({
        data: {
          id,
          campaign_id: input.campaignId,
          template_id: input.templateId || null,
          variables_used: input.variablesUsed || null,
          executed_by: input.executedBy || null,
          status: 'pending',
          template_version: templateVersion,
          template_body_hash: templateBodyHash,
          template_body_snapshot: templateBodySnapshot,
        },
      });
      logger.info('Prompt execution created', ctx, {
        executionId: id,
        campaignId: input.campaignId,
        templateVersion,
        templateBodyHash: templateBodyHash?.slice(0, 12),
        resolution: input.resolution ?? null,
      });
      return execution;
    } catch (error) {
      logger.error('Failed to create prompt execution', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async updateExecution(id: string, input: {
    rawOutput?: string;
    filteredOutput?: string;
    passRate?: number;
    flaggedCount?: number;
    status?: string;
    aiProvider?: string;
    aiModel?: string;
    tokensUsed?: number;
    costCents?: number;
    errorMessage?: string;
  }, ctx?: RequestCtx): Promise<any> {
    const data: any = {};
    if (input.rawOutput !== undefined) data.raw_output = input.rawOutput;
    if (input.filteredOutput !== undefined) data.filtered_output = input.filteredOutput;
    if (input.passRate !== undefined) data.pass_rate = input.passRate;
    if (input.flaggedCount !== undefined) data.flagged_count = input.flaggedCount;
    if (input.status !== undefined) data.status = input.status;
    if (input.aiProvider !== undefined) data.ai_provider = input.aiProvider;
    if (input.aiModel !== undefined) data.ai_model = input.aiModel;
    if (input.tokensUsed !== undefined) data.tokens_used = input.tokensUsed;
    if (input.costCents !== undefined) data.cost_cents = input.costCents;
    if (input.errorMessage !== undefined) data.error_message = input.errorMessage;

    try {
      return await this.prisma.mkt_prompt_executions_list.update({ where: { id }, data });
    } catch (error) {
      logger.error('Failed to update prompt execution', ctx, { error: (error as Error).message, executionId: id });
      throw this.handleError(error, ctx);
    }
  }

  async getExecution(id: string, ctx?: RequestCtx): Promise<any | null> {
    try {
      return await this.prisma.mkt_prompt_executions_list.findUnique({
        where: { id },
        include: {
          mkt_filter_flags_list: true,
          mkt_prompt_templates_list: true,
        },
      });
    } catch (error) {
      logger.error('Failed to get prompt execution', ctx, { error: (error as Error).message, executionId: id });
      throw this.handleError(error, ctx);
    }
  }

  async listExecutions(
    options: { campaignId?: string; templateId?: string; status?: string; limit?: number; offset?: number } = {},
    ctx?: RequestCtx,
  ): Promise<any[]> {
    const { campaignId, templateId, status, limit, offset } = options;
    const where: any = {};
    if (campaignId) where.campaign_id = campaignId;
    if (templateId) where.template_id = templateId;
    if (status) where.status = status;

    // Bound the result set — default 50, hard cap 200.
    const take = Math.min(Math.max(limit ?? 50, 1), 200);
    const skip = Math.max(offset ?? 0, 0);

    try {
      const executions = await this.prisma.mkt_prompt_executions_list.findMany({
        where,
        orderBy: { executed_at: 'desc' },
        take,
        skip,
        // Lightweight projection — exclude payload-heavy fields that are only
        // needed when viewing a single execution via getExecution(:id).
        // variables_used, raw_output, filtered_output, template_body_snapshot
        // can each be very large and are not consumed by list views.
        select: {
          id: true,
          campaign_id: true,
          template_id: true,
          pass_rate: true,
          flagged_count: true,
          status: true,
          executed_by: true,
          executed_at: true,
          ai_provider: true,
          ai_model: true,
          tokens_used: true,
          cost_cents: true,
          created_at: true,
          updated_at: true,
          sync_report: true,
          template_version: true,
          template_body_hash: true,
          error_message: true,
          // Include the template relation so the frontend can filter by
          // output_schema.name (e.g. profile_repair_audit detection in
          // CampaignDetailClient). Without this, RepairBriefingCard would
          // never surface because output_schema would be undefined.
          mkt_prompt_templates_list: {
            select: {
              id: true,
              name: true,
              prompt_type: true,
              output_schema: true,
            },
          },
        },
      });

      // Flatten the template relation fields to the top level so the frontend
      // PromptExecution type (which expects output_schema and prompt_type at
      // the top level) can consume them without knowing the Prisma relation
      // name. Mirrors how getExecution exposes the template via include.
      return executions.map((exec: any) => {
        const tpl = exec.mkt_prompt_templates_list;
        if (tpl) {
          exec.output_schema = tpl.output_schema;
          exec.prompt_type = tpl.prompt_type;
          delete exec.mkt_prompt_templates_list;
        }
        return exec;
      });
    } catch (error) {
      logger.error('Failed to list prompt executions', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  // ====================
  // EXTERNAL RESULT IMPORT
  // ====================

  /**
   * Import an external agent's JSON result as a prompt execution + optional audit.
   *
   * Flow:
   *   1. Load template + campaign; assert scope compatibility (S0b).
   *   2. Parse raw_output as JSON; validate against the template's declared
   *      output_schema (via OUTPUT_SCHEMA_REGISTRY). Throws on invalid JSON
   *      or schema mismatch with field-level Zod issues.
   *   3. Transactionally create:
   *      a. mkt_prompt_executions_list record (status='completed', source='external')
   *      b. mkt_audits_list record IF the output_schema's auditPlatform is set
   *         (keyed off output_schema->>'name', NOT prompt_type — fixes G18).
   *
   * Returns { execution, audit }.
   */
  async importExternalResult(input: {
    campaignId: string;
    templateId: string;
    rawOutput: string;
    source?: string;
    costCents?: number;
    /** Free-form metadata stored on the audit (model, provider, run_id, notes). */
    metadata?: Record<string, any>;
    executedBy?: string;
    /** Resolution metadata from resolvePrompt() — profile amplification provenance (§1B, GAP-P7).
     *  Accepted on the external-import path so imported results carry the same
     *  provenance an internal run stamps automatically. */
    resolution?: {
      profile_id: string | null;
      profile_version: number | null;
      intelligence_mode: 'profile' | 'none';
    };
    /** Intelligence focus for intelligence-scope imports (§41 run record). */
    focus?: 'emerging' | 'competitive' | 'gold_standards' | 'bronze_standards';
    /** Discovery Scan Contract (v1.3, INV-7): operator-supplied category members
     *  diffed against the candidate set at import — the §1.1 mechanism. The
     *  gate injects them into scan_contract.reconciliation and stamps unmatched
     *  members as violations. Report-mode: never rejects the import. */
    operatorSuppliedMembers?: string[];
  }, ctx?: RequestCtx): Promise<{
    execution: any;
    audit: any | null;
    enrichmentApplied: boolean;
    /** Draft profile persisted by a schema hook (null when the schema produces none or the best-effort write failed). */
    draftProfile: { id: string; version: number } | null;
    /** Error message when a schema hook's draft write failed — the hook is best-effort so this is the only place the failure surfaces. */
    draftProfileError: string | null;
  }> {
    try {
      // 1. Load template + campaign
      const template = await this.getTemplate(input.templateId, ctx);
      if (!template) {
        throw new Error(`Template ${input.templateId} not found`);
      }
      const campaign = await MarketingCampaignService.getCampaign(input.campaignId, ctx);
      if (!campaign) {
        throw new Error(`Campaign ${input.campaignId} not found`);
      }

      // 2. Scope check (S0b)
      assertScopeCompatible(template, campaign);

      // 3. Parse + validate JSON against the template's output_schema.
      //    The raw_output may contain multiple JSON objects when an external
      //    agent runs a chained prompt (e.g. a competitive audit followed by
      //    a category intelligence profile). Extract all top-level JSON
      //    candidates and use the first one that validates against the
      //    expected schema, so the operator doesn't have to manually isolate
      //    the schema-matching payload from a multi-step agent transcript.
      const schemaName = template.output_schema?.name ?? null;
      const resolved = resolveOutputSchema(schemaName);
      if (!resolved) {
        throw new Error(
          `Template "${template.name}" does not declare a recognized output_schema (got "${schemaName ?? 'none'}"). ` +
          `Cannot validate external result. Add an output_schema to the template first.`,
        );
      }

      const normalizedRawOutput = normalizeExternalJsonText(input.rawOutput);
      const candidates = extractJsonCandidates(normalizedRawOutput);
      let parsedJson: any | null = null;
      let firstValidationIssues: string | null = null;

      for (const candidate of candidates) {
        let candidateJson: any;
        try {
          candidateJson = JSON.parse(stripLlmJsonArtifacts(candidate));
        } catch {
          continue; // skip unparseable candidates
        }

        // Normalize intelligence_discovery payloads before validation: some
        // models emit `qualifying_businesses` as reference-style entries
        // ({business_name, note}) pointing back at discovered_businesses rather
        // than full duplicate records. Resolve those references into full records
        // so the schema accepts the payload without forcing operators to re-run.
        if (schemaName === INTELLIGENCE_DISCOVERY_SCHEMA_NAME) {
          candidateJson = normalizeIntelligenceDiscoveryPayload(candidateJson);
        }

        // Normalize business_analysis payloads before validation: agents
        // sometimes emit structured objects in website.issues even though the
        // contract is a string array. Flatten them so the import succeeds and
        // the persisted audit keeps the shape downstream consumers expect.
        if (schemaName === BUSINESS_ANALYSIS_SCHEMA_NAME) {
          candidateJson = normalizeBusinessAnalysisPayload(candidateJson);
        }

        const candidateResult = resolved.validator.safeParse(candidateJson);
        if (candidateResult.success) {
          // §6.4 coverage gate — suppress recommended_tier / fee when the
          // render-control coverage is too low for the assessment to mean
          // anything. Applied here rather than in the validator because this
          // path persists the RAW parsed JSON (not the Zod output).
          // Phase 6: weighted by the category's resolved platform signal
          // weights when a profile supplies them (undefined → uniform gate).
          let platformSignalWeights: Record<string, number> | undefined;
          if (schemaName === BUSINESS_ANALYSIS_SCHEMA_NAME) {
            const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
            platformSignalWeights = await IntelligenceProfileService.getInstance()
              .resolveSignalWeightMapForCampaign(campaign, candidateJson, ctx);
          }
          parsedJson = schemaName === BUSINESS_ANALYSIS_SCHEMA_NAME
            ? applyRenderControlCoverageGate(candidateJson, platformSignalWeights)
            : candidateJson;

          // Pass 2 engagement brief — the provenance fields are
          // code-authoritative (spec: "prompt emits inputs, code stamps").
          // source_audit_id cites the campaign's latest business_analysis
          // audit row; side comes from classifyFootprintSide over that
          // audit's evidence — the model may echo the injected value but
          // never sets it. Same seam as the render-control gate: the import
          // persists raw parsed JSON, so stamping happens here, not in the
          // validator.
          if (schemaName === ENGAGEMENT_BRIEF_SCHEMA_NAME) {
            const { applyEngagementBriefStamp } = await import('./engagement-brief/engagement-brief-stamp');
            parsedJson = await applyEngagementBriefStamp(parsedJson, {
              prisma: this.prisma,
              campaignId: input.campaignId,
            });
          }

          // Discovery Scan Contract (v1.3) — report-mode coverage gate on the
          // raw JSON (same seam as the render-control gate above): inject
          // import-time operator members, compute the reconciliation diff,
          // collect INV-1…INV-8 violations against the authoritative grid, and
          // overwrite an over-claimed completeness_claim with the derived
          // value. Violations stamp into audit_data; the import never fails.
          if (schemaName === INTELLIGENCE_DISCOVERY_SCHEMA_NAME) {
            let expectedZips: string[] = [];
            let expectedMunicipalities: string[] = [];
            try {
              const [{ GeographyGridService }, { parseZipCodes }] = await Promise.all([
                import('./intelligence/GeographyGridService.js'),
                import('./intelligence/geography-grid.js'),
              ]);
              const campaignRow = await this.prisma.mkt_campaigns_list.findUnique({
                where: { id: input.campaignId },
                select: { city: true, state: true, intelligence_zip_codes: true },
              });
              const campaignZips = parseZipCodes(campaignRow?.intelligence_zip_codes);
              const grid = await GeographyGridService.getInstance().getGrid(
                campaignRow?.city, campaignRow?.state, campaignZips, ctx,
              );
              expectedZips = grid?.zips?.length ? grid.zips : campaignZips;
              expectedMunicipalities = grid?.adjacent_municipalities ?? [];
            } catch (gridErr) {
              logger.warn('Discovery contract gate: grid lookup failed (non-fatal)', ctx, {
                campaignId: input.campaignId,
                error: (gridErr as Error).message,
              });
            }
            parsedJson = applyDiscoveryScanContractGate(parsedJson, {
              expectedZips,
              expectedMunicipalities,
              operatorSuppliedMembers: input.operatorSuppliedMembers,
            });
          }
          break;
        }
        // Preserve the first candidate's validation issues for error reporting
        // if no candidate matches (keeps the original error behavior for the
        // common single-JSON case).
        if (!firstValidationIssues) {
          firstValidationIssues = candidateResult.error.issues
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
        }
      }

      if (!parsedJson) {
        // No candidate validated. If we found at least one JSON object, report
        // the first candidate's schema issues. If no JSON was found at all,
        // fall back to the legacy single-parse path to surface a parse error.
        if (firstValidationIssues) {
          throw new Error(`External result does not match the "${schemaName}" output schema: ${firstValidationIssues}`);
        }
        try {
          JSON.parse(stripLlmJsonArtifacts(normalizedRawOutput));
        } catch (e) {
          throw new Error(formatJsonParseError(e, normalizedRawOutput));
        }
        throw new Error(
          `External result does not match the "${schemaName}" output schema: no valid JSON found in raw_output`,
        );
      }

      // 4. Transactionally create execution + audit
      //    Snapshot template provenance (GAP-P4) — same as createExecution.
      const executionId = generatePromptExecutionId();
      const templateVersion = template.version;
      const templateBodyHash = computeBodyHash(template.body);
      const templateBodySnapshot = template.body;
      const result = await this.prisma.$transaction(async (tx) => {
        const execution = await tx.mkt_prompt_executions_list.create({
          data: {
            id: executionId,
            campaign_id: input.campaignId,
            template_id: input.templateId,
            executed_by: input.executedBy || undefined,
            status: 'completed',
            raw_output: input.rawOutput,
            filtered_output: input.rawOutput,
            ai_provider: input.source || 'external',
            cost_cents: input.costCents ?? undefined,
            template_version: templateVersion,
            template_body_hash: templateBodyHash,
            template_body_snapshot: templateBodySnapshot,
          },
        });

        let audit: any = null;
        if (resolved.auditPlatform) {
          const auditId = generateMarketingAuditId();
          // Extract audit-relevant fields from the validated JSON.
          // market_analysis exposes GBP metrics at parsedJson.market_analysis;
          // regional_city_opportunity is a regional scan with no single
          // business-level rating, so we store the full payload in audit_data
          // and leave the scalar audit columns at their defaults.
          const ma = parsedJson.market_analysis;
          const hasMarketAnalysis = !!ma;
          // Build import metadata: merge explicit operator-provided metadata
          // with the execution's source/ai_provider so the audit always
          // records which model produced it even when metadata is omitted.
          const importMetadata: Record<string, any> = { ...(input.metadata ?? {}) };
          if (input.source && !importMetadata.provider) {
            importMetadata.provider = input.source;
          }
          audit = await tx.mkt_audits_list.create({
            data: {
              id: auditId,
              campaign_id: input.campaignId,
              platform: resolved.auditPlatform,
              review_count: hasMarketAnalysis ? (ma?.average_gbp_metrics?.average_review_count ?? 0) : 0,
              average_rating: hasMarketAnalysis ? (ma?.average_gbp_metrics?.average_rating ?? undefined) : undefined,
              unaddressed_reviews: 0,
              owner_response_rate: 0,
              photo_count: 0,
              mobile_friendly: undefined,
              audit_data: parsedJson,
              import_metadata: Object.keys(importMetadata).length > 0 ? importMetadata : undefined,
            },
          });
        }

        return { execution, audit };
      });

      logger.info('External result imported', ctx, {
        executionId,
        campaignId: input.campaignId,
        templateId: input.templateId,
        schemaName,
        auditCreated: !!result.audit,
      });

      // Post-audit sharpen — a narrative-bearing audit (business_analysis
      // or category_identification) recomposes every live primary-linked
      // seed on this campaign (and derived children): a seed born on
      // Tier-A picks up the cat-id partial packet, then the BA full packet
      // when it lands. Best-effort — must not fail the import.
      if (
        result.audit &&
        (resolved.auditPlatform === 'business_analysis' ||
          resolved.auditPlatform === 'category_identification') &&
        !isStubBusinessAnalysisAudit(result.audit)
      ) {
        try {
          const { default: DirectoryPresenceSeedService } =
            await import('./DirectoryPresenceSeedService.js');
          await DirectoryPresenceSeedService.resharpenSeedsForCampaign(input.campaignId, {
            actorType: 'user',
            actorId: ctx?.userId,
            ip: ctx?.ip,
            userAgent: ctx?.userAgent,
          });
        } catch (sharpenErr) {
          logger.error('Post-audit seed sharpen failed (best-effort)', ctx, {
            error: (sharpenErr as Error).message,
            auditId: result.audit.id,
            campaignId: input.campaignId,
          });
        }

        // OQ1/OQ5 — project the audit's fulfillment facts + verified
        // observed_assets onto live primary-linked seeds (covers seeds that
        // predate the audit; createFromCampaign covers seed birth). Same
        // best-effort contract as the sharpen — never fails the import.
        if (resolved.auditPlatform === 'business_analysis') {
          try {
            const { default: DirectoryPresenceSeedService } =
              await import('./DirectoryPresenceSeedService.js');
            await DirectoryPresenceSeedService.syncFulfillmentForCampaign(
              input.campaignId,
              {
                actorType: 'user',
                actorId: ctx?.userId,
                ip: ctx?.ip,
                userAgent: ctx?.userAgent,
              },
            );
          } catch (fulfillErr) {
            logger.error('Post-audit fulfillment sync failed (best-effort)', ctx, {
              error: (fulfillErr as Error).message,
              auditId: result.audit.id,
              campaignId: input.campaignId,
            });
          }
        }
      }

      // Sprint 4: best-effort auto-sync of business_analysis audits onto
      // the campaign (data_quality-gated field sync + hotness derivation).
      // Catches + logs errors so a sync failure never fails the import.
      if (result.audit && resolved.auditPlatform === 'business_analysis' && unifiedConfig.marketingOpsHotProspectAutoSyncOnImport) {
        try {
          const { MarketingHotProspectService } = await import('./MarketingHotProspectService.js');
          await MarketingHotProspectService.getInstance().syncFromAudit(result.audit.id, ctx);
          logger.info('Auto-sync of business_analysis audit complete', ctx, {
            auditId: result.audit.id,
            campaignId: input.campaignId,
          });
        } catch (syncErr) {
          logger.error('Auto-sync of business_analysis audit failed (best-effort)', ctx, {
            error: (syncErr as Error).message,
            auditId: result.audit.id,
            campaignId: input.campaignId,
          });
        }
      }

      // Deliverable Source Material (G-7) — best-effort warm-up after a
      // business_analysis audit lands, so the first "Generate Deliverable" in
      // the modal reads cached source material instead of paying the
      // analyst-prompt cost synchronously. Fire-and-forget: the modal already
      // renders a "not generated — will run on Generate" state, so a slow or
      // failed warm-up degrades gracefully. Idempotent by audit+signal hash.
      if (result.audit && resolved.auditPlatform === 'business_analysis') {
        void (async () => {
          try {
            const { default: sourceService } = await import('./deliverable/DeliverableSourceService.js');
            await sourceService.generateSourceMaterial(input.campaignId, ctx);
            logger.info('Deliverable source material warmed from business_analysis import', ctx, {
              campaignId: input.campaignId,
              auditId: result.audit.id,
            });
          } catch (warmErr: any) {
            logger.warn('Deliverable source material warm-up failed (non-blocking)', ctx, {
              campaignId: input.campaignId,
              error: warmErr?.message,
            });
          }
        })();

        // Bronze Standard System — audit-lane write-back (spec §7.3). A
        // business-scope audit on a bronze-ATTRIBUTED prospect (campaign
        // discovery_context.bronze_attribution) is the ground-truth
        // verification a discovery fill lacks: when the audit fails a
        // non_negotiable quality gate, the business is a verified bronze
        // exemplar and each attributed reason gets a business_audit slot
        // (survives re-scans via the §7.3 merge). Best-effort.
        try {
          await this.recordBronzeAuditFill(input.campaignId, parsedJson, ctx);
        } catch (fillErr) {
          logger.error('Bronze audit fill write-back failed (best-effort)', ctx, {
            error: (fillErr as Error).message,
            campaignId: input.campaignId,
          });
        }

        // Two-lane triage — "first partial, next full". A real
        // business_analysis audit landing on a business-scope campaign
        // refreshes an undecided verdict (e.g. a discovery partial) into a
        // full verdict, or produces one when none existed. A decided verdict
        // (accepted/overridden) is left untouched — the operator made a call.
        // Best-effort: a refresh failure never fails the import.
        try {
          const { default: CampaignTriageService } = await import('./CampaignTriageService.js');
          await CampaignTriageService.refreshUndecidedVerdict(input.campaignId, ctx);
        } catch (triageErr) {
          logger.warn('Triage verdict refresh after audit import failed (non-fatal)', ctx, {
            error: (triageErr as Error).message,
            campaignId: input.campaignId,
          });
        }
      }

      // Category-identification audit → best-effort NAP enrichment of the
      // campaign. Syncs contact fields (business_name, phone, website_url,
      // address) from the audit's structured `nap` block using a
      // confidence-gated overwrite policy. No hotness derivation (the
      // category-identification prompt doesn't produce scores/tiers).
      if (result.audit && resolved.auditPlatform === 'category_identification' && unifiedConfig.marketingOpsHotProspectAutoSyncOnImport) {
        try {
          const { MarketingHotProspectService } = await import('./MarketingHotProspectService.js');
          await MarketingHotProspectService.getInstance().syncFromCategoryIdentificationAudit(result.audit.id, ctx);
          logger.info('Auto-sync of category_identification audit complete', ctx, {
            auditId: result.audit.id,
            campaignId: input.campaignId,
          });
        } catch (syncErr) {
          logger.error('Auto-sync of category_identification audit failed (best-effort)', ctx, {
            error: (syncErr as Error).message,
            auditId: result.audit.id,
            campaignId: input.campaignId,
          });
        }
      }

      // Draft-profile outcome for the response — the three schema hooks
      // below (intelligence_profile, gold_standard_scan establishment,
      // bronze_standard_scan) persist drafts best-effort: failures are
      // logged, not thrown, so without this the import response cannot
      // distinguish "draft created" from "hook failed".
      let draftProfile: { id: string; version: number } | null = null;
      let draftProfileError: string | null = null;

      // GAP-P8: best-effort post-import hook for intelligence_profile schema.
      // When an operator imports an externally-generated profile via
      // /executions/external, the validated JSON is persisted as a DRAFT
      // profile by IntelligenceProfileService.importAsDraft(). The draft is
      // inert — the resolver only returns active profiles, so the operator
      // must explicitly activate it before it affects any prompts.
      // Catches + logs errors so a persistence failure never fails the import.
      if (schemaName === 'intelligence_profile' && resolved.auditPlatform === null) {
        const outcome = await this.persistIntelligenceProfileDraft(input.campaignId, parsedJson, ctx);
        draftProfile = outcome.profile;
        draftProfileError = outcome.error;
      }

      // Gold Standard System — Sprint 0: post-import hook for
      // gold_standard_scan schema. When an operator imports an externally-
      // generated gold-standard scan via /executions/external, the validated
      // JSON is persisted as a DRAFT gold-standard profile by
      // IntelligenceProfileService.importAsDraft() — but only when the
      // campaign's intelligence_campaign_kind is 'establishment'. Discovery
      // imports create an audit (via auditPlatform) so the campaign's Audits
      // tab can render the discovered candidates; they do NOT create a
      // profile draft. Best-effort — failure does not fail the import.
      if (schemaName === 'gold_standard_scan') {
        let campaignKind: string = 'discovery';
        try {
          const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
          // Read the establishment campaign's intelligence_focus and
          // intelligence_campaign_kind so we only persist a draft for
          // establishment campaigns. Discovery campaigns skip this hook
          // (they create an audit instead, handled by auditPlatform above).
          const campaign = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: input.campaignId },
            select: {
              intelligence_focus: true,
              intelligence_campaign_kind: true,
              intelligence_platform: true,
              city: true,
              state: true,
            },
          });
          campaignKind = campaign?.intelligence_campaign_kind || 'discovery';
          if (campaignKind !== 'establishment') {
            // Discovery import — skip draft creation. The audit was already
            // created by the auditPlatform path above (if applicable).
            logger.info('Gold standard scan import skipped draft (discovery campaign)', ctx, {
              campaignId: input.campaignId,
              campaignKind,
            });
          } else {
            const focus = (campaign?.intelligence_focus || 'gold_standards') as 'emerging' | 'competitive' | 'gold_standards';
            // Region scoping: if the establishment campaign carries a city
            // and/or state, persist them as reference_city/reference_state so
            // the profile is region-scoped. resolveGoldStandard walks
            // city → state → nationwide, so a region-scoped profile resolves
            // first for regional discovery campaigns (Layer 1/2) instead of
            // falling back to the nationwide profile (Layer 3). A nationwide
            // establishment campaign (no city/state) produces a nationwide
            // profile as before. A literal '__all__' (the national checkbox
            // marker) maps to the same NULL slot — normalizeReferenceCity
            // would otherwise title-case it into an orphan '__All__' row no
            // resolver reads.
            const isNational = isNationalSentinel(campaign?.city);
            const referenceCity = isNational ? null : (campaign?.city || null);
            const referenceState = isNational ? null : (campaign?.state || null);
            // Platform scoping (Migration 236): if the scan's platform_focus
            // is a specific platform (not 'all'), persist it as
            // reference_platform so a platform-specific profile coexists
            // with a cross-platform profile for the same category.
            const scanPlatform = parsedJson.platform_focus && parsedJson.platform_focus !== 'all'
              ? parsedJson.platform_focus
              : null;
            const profile = await IntelligenceProfileService.getInstance().importAsDraft({
              categoryKey: parsedJson.category_key,
              categoryName: parsedJson.category_name,
              configurationJson: parsedJson,
              intelligenceFocus: focus,
              referenceCity,
              referenceState,
              referencePlatform: scanPlatform,
            }, ctx);
            draftProfile = { id: profile.id, version: profile.version };
            logger.info('Gold standard profile imported as draft', ctx, {
              profileId: profile.id,
              version: profile.version,
              categoryKey: profile.category_key,
              intelligenceFocus: focus,
              referenceCity,
              referenceState,
              referencePlatform: scanPlatform,
              campaignId: input.campaignId,
            });
          }
        } catch (profileErr) {
          draftProfileError = (profileErr as Error).message;
          logger.error('Gold standard profile draft persistence failed (best-effort)', ctx, {
            error: (profileErr as Error).message,
            campaignId: input.campaignId,
          });
        }

        // Note: we do NOT auto-mark the campaign as establishment here
        // (unlike the intelligence_profile hook). The campaign kind is set
        // at creation time by the campaign form. Discovery campaigns stay
        // as discovery; establishment campaigns stay as establishment.
      }

      // Bronze Standard System — post-import hook for bronze_standard_scan
      // schema (BRONZE_STANDARD_SPEC §6.1). Deliberately keyed on the SCHEMA
      // NAME, not the campaign kind: the stage-2 city scan is a
      // discovery-kind campaign but still produces a bronze profile, so BOTH
      // establishment and discovery imports persist a DRAFT profile. Bronze
      // imports never create an audit row (auditPlatform is null in
      // OUTPUT_SCHEMA_REGISTRY) — a bronze scan is a calibration artifact,
      // not a candidate audit. Best-effort — failure does not fail the
      // import (the execution row is already persisted).
      if (schemaName === 'bronze_standard_scan') {
        try {
          const {
            IntelligenceProfileService,
            normalizeCategoryKey,
            normalizeReferenceCity,
            normalizeReferenceState,
            normalizePlatformScope,
          } = await import('./intelligence/IntelligenceProfileService.js');
          const profileService = IntelligenceProfileService.getInstance();
          const campaign = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: input.campaignId },
            select: {
              intelligence_focus: true,
              intelligence_campaign_kind: true,
              city: true,
              state: true,
            },
          });
          // '__all__' (the national checkbox marker) maps to the national
          // NULL slot — same convention as the e/c + gold seams. Without the
          // map, the sentinel would poison the profile slot ('__All__' after
          // title-casing) AND the catalog scope query below.
          const isNational = isNationalSentinel(campaign?.city);
          const referenceCity = isNational ? null : (campaign?.city || null);
          const referenceState = isNational ? null : (campaign?.state || null);
          // Platform scoping mirrors gold's platform_focus handling
          // (spec §10.3): a specific reference_platform produces a
          // platform-scoped profile; null stays cross-platform.
          const scanPlatform = parsedJson.reference_platform
            ? normalizePlatformScope(parsedJson.reference_platform)
            : null;

          // §7.3 merge rule: when a prior ACTIVE bronze profile exists at
          // the exact same scope, external-provenance slots
          // (operator_self_discovery, business_audit) carry forward into the
          // new draft's reason_coverage. Scan-provenance slots are not
          // carried — the scan found them again or they drop.
          const priorActive = await this.prisma.mkt_intelligence_profiles.findFirst({
            where: {
              category_key: normalizeCategoryKey(parsedJson.category_key),
              intelligence_focus: 'bronze_standards',
              reference_city: normalizeReferenceCity(referenceCity, referenceState),
              reference_state: normalizeReferenceState(referenceState),
              reference_platform: scanPlatform,
              status: 'active',
            },
            orderBy: { version: 'desc' },
          });
          let configurationJson = parsedJson;
          if (priorActive?.configuration_json) {
            const priorCoverage = (priorActive.configuration_json as any)?.reason_coverage;
            const mergedCoverage = profileService.mergeBronzeCoverage(
              Array.isArray(priorCoverage) ? priorCoverage : [],
              Array.isArray(parsedJson.reason_coverage) ? parsedJson.reason_coverage : [],
            );
            configurationJson = { ...parsedJson, reason_coverage: mergedCoverage };
            logger.info('Bronze external fills carried into new draft', ctx, {
              campaignId: input.campaignId,
              priorProfileId: priorActive.id,
              priorVersion: priorActive.version,
            });
          }

          // §4 — the catalog_snapshot is a verbatim embedding of the DB
          // catalog rows at scan scope, and scope_mix is the portable/locale
          // ratio derived from them. Both are rebuilt here from the catalog
          // table rather than trusted from the payload: the model echoes 17
          // rows by hand, and until the injected block carried scope it could
          // only fill scope_* with nulls (every category-scoped reason came
          // back reading as universal). Only rebuilt when the scan produced a
          // snapshot — the city template's contract is reason coverage.
          const payloadSnapshot = (parsedJson as any).catalog_snapshot;
          if (Array.isArray(payloadSnapshot) && payloadSnapshot.length > 0) {
            const { BronzeReasonCatalogService, buildBronzeCatalogSnapshot } =
              await import('./intelligence/BronzeReasonCatalogService.js');
            const catalogService = BronzeReasonCatalogService.getInstance();
            const [catalogRows, catalogRevision] = await Promise.all([
              catalogService.applicableReasons({
                categoryKey: parsedJson.category_key,
                city: referenceCity,
                state: referenceState,
                platform: scanPlatform,
              }, ctx),
              catalogService.currentRevision(),
            ]);
            if (catalogRows.length > 0) {
              const { catalog_snapshot, scope_mix } = buildBronzeCatalogSnapshot(catalogRows);
              configurationJson = {
                ...configurationJson,
                catalog_snapshot,
                scope_mix,
                catalog_revision: catalogRevision,
              };
              logger.info('Bronze catalog snapshot rebuilt from the catalog table', ctx, {
                campaignId: input.campaignId,
                catalogRevision,
                snapshotRows: catalog_snapshot.length,
                payloadRows: payloadSnapshot.length,
                scopeMix: scope_mix,
              });
            } else {
              // Catalog table empty (migration not applied?) — keep the
              // payload's snapshot rather than overwriting it with nothing.
              logger.warn('Bronze catalog empty — keeping the payload catalog_snapshot', ctx, {
                campaignId: input.campaignId,
              });
            }
          }

          const profile = await profileService.importAsDraft({
            categoryKey: parsedJson.category_key,
            categoryName: parsedJson.category_name,
            configurationJson,
            intelligenceFocus: 'bronze_standards',
            referenceCity,
            referenceState,
            referencePlatform: scanPlatform,
          }, ctx);
          draftProfile = { id: profile.id, version: profile.version };
          logger.info('Bronze standard profile imported as draft', ctx, {
            profileId: profile.id,
            version: profile.version,
            categoryKey: profile.category_key,
            campaignKind: campaign?.intelligence_campaign_kind ?? 'unknown',
            referenceCity,
            referenceState,
            referencePlatform: scanPlatform,
            campaignId: input.campaignId,
          });
        } catch (profileErr) {
          draftProfileError = (profileErr as Error).message;
          logger.error('Bronze standard profile draft persistence failed (best-effort)', ctx, {
            error: (profileErr as Error).message,
            campaignId: input.campaignId,
          });
        }
      }

      // Bronze Standard System — consumer write-back (spec §7.2/§7.4).
      // The bronze establishment scan may miss a business its consumers
      // reach: when an emerging/competitive discovery candidate carries
      // causal bronze_attribution (the reason's vector or signal vocabulary
      // produced the find — never mere resemblance), each attributed
      // reason gets a CONFIRMATORY slot on the market's active bronze
      // profile as one new DRAFT version. Operator activation remains the
      // review gate; scan-provenance slots drop on re-scan unless re-found
      // (§7.3 merge), which is the self-confirmation guard. Best-effort —
      // a fill failure never fails the import.
      if (schemaName === INTELLIGENCE_DISCOVERY_SCHEMA_NAME) {
        try {
          await this.recordBronzeDiscoveryFills(input.campaignId, parsedJson, ctx);
        } catch (fillErr) {
          logger.error('Bronze consumer fill write-back failed (best-effort)', ctx, {
            error: (fillErr as Error).message,
            campaignId: input.campaignId,
          });
        }
        // Migration 317 — late-attribution propagation: candidates carrying
        // attribution are matched to already-known prospects (queue entries
        // and derived business campaigns, by name+city) and appended as
        // mkt_discovery_attributions child rows. Repairs the case where the
        // prospect was queued/promoted before this scan's attribution
        // existed (e.g. a competitive scan arriving after the emerging
        // promotion). Best-effort — a failure never fails the import.
        try {
          const { ProspectAttributionService } = await import('./ProspectAttributionService.js');
          await ProspectAttributionService.getInstance().propagateFromScanAudit({
            scanCampaignId: input.campaignId,
            auditId: result.audit?.id ?? null,
            executionId: result.execution?.id ?? null,
            parsedJson,
          }, ctx);
        } catch (propErr) {
          logger.error('Discovery attribution propagation failed (best-effort)', ctx, {
            error: (propErr as Error).message,
            campaignId: input.campaignId,
          });
        }
      }

      // Post-import hook for profile_repair_triage schema: persist the
      // validated briefing to repair_triage_briefing on the campaign row so
      // RepairTrackPanel can render it. Without this, imports via the generic
      // /prompts/executions/external endpoint (Prompt Workspace copy-paste
      // bridge) create the execution row but never surface the briefing on
      // the campaign detail page. Mirrors the profile-repair-specific import
      // path (ProfileRepairPromptService.importExternalResult): track floor
      // enforcement + provenance metadata. Best-effort — failure does not
      // fail the import (the execution row is already persisted).
      if (schemaName === 'profile_repair_triage' && parsedJson?.profile_repair_triage) {
        try {
          const { ProfileRepairPromptService, PROFILE_REPAIR_TRIAGE_TEMPLATE_ID } =
            await import('./ProfileRepairPromptService.js');
          const { extractSignals } = await import('./triage/signal-extractor.js');
          const repairService = ProfileRepairPromptService.getInstance();

          const recommendation = parsedJson.profile_repair_triage;

          // Apply the code-side track floor (AI may escalate above, never below)
          const campaignRow = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: input.campaignId },
            include: {
              mkt_audits_list: { take: 1, orderBy: { created_at: 'desc' } },
            },
          });
          if (campaignRow) {
            const latestAudit = campaignRow.mkt_audits_list?.[0] ?? null;
            // Phase 6 — signal-aligned gap gate (undefined → legacy set).
            const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
            const platformSignalWeights = await IntelligenceProfileService.getInstance()
              .resolveSignalWeightMapForCampaign(campaignRow, latestAudit?.audit_data, ctx);
            const signalCodes = extractSignals({
              campaign: campaignRow,
              auditData: latestAudit?.audit_data as any,
              platformSignalWeights,
            });
            const floorTrack = repairService.resolveTrackFromSignals(signalCodes);
            if (floorTrack === 'escalated' && recommendation.recommended_track === 'standard') {
              logger.warn('Generic import de-escalated below signal floor; forcing escalated', ctx, {
                campaignId: input.campaignId,
                aiTrack: recommendation.recommended_track,
                floorTrack,
              });
              recommendation.recommended_track = 'escalated';
            }

            await this.prisma.mkt_campaigns_list.update({
              where: { id: input.campaignId },
              data: {
                repair_triage_briefing: {
                  ...recommendation,
                  _execution_id: executionId,
                  _validated: true,
                } as any,
              },
            });
            logger.info('Profile repair triage briefing persisted from generic import', ctx, {
              campaignId: input.campaignId,
              executionId,
              templateId: input.templateId,
            });
          }
        } catch (briefingErr) {
          logger.error('Failed to persist triage briefing from generic import (best-effort)', ctx, {
            error: (briefingErr as Error).message,
            campaignId: input.campaignId,
            executionId,
          });
        }
      }

      // Directory Enrichment lane — post-import hook for the two enrichment
      // output schemas (Sprint Plan B). A validated category_enrichment or
      // location_enrichment payload auto-applies to
      // directory_category_enrichment with trigger_source='campaign_run' and
      // campaign/execution lineage. The campaign's category/city/state are
      // authoritative for the upsert key — payload echoes are ignored, which
      // preserves the '__all__'/'__location__' sentinels. Best-effort — a
      // failed apply does not fail the import; the response surfaces
      // enrichmentApplied so the operator can see and retry.
      let enrichmentApplied = false;
      if (
        schemaName === CATEGORY_ENRICHMENT_SCHEMA_NAME ||
        schemaName === LOCATION_ENRICHMENT_SCHEMA_NAME ||
        schemaName === CATEGORY_SET_ENRICHMENT_SCHEMA_NAME
      ) {
        try {
          const enrichmentCampaign = await this.prisma.mkt_campaigns_list.findUnique({
            where: { id: input.campaignId },
            select: { id: true, category: true, city: true, state: true },
          });
          if (schemaName === CATEGORY_SET_ENRICHMENT_SCHEMA_NAME) {
            // PG shelf sweep — one packet per market; each entry routes on
            // its own category_name/city/state (the campaign row only names
            // the anchor market). Partial success counts as applied.
            const { default: CategoryMarketEnrichmentService, categoryMarketCoverageKey } = await import('./CategoryMarketEnrichmentService.js');
            const enrichmentService = CategoryMarketEnrichmentService.getInstance();
            const packetMarkets = (parsedJson as any).markets ?? [];
            // Covered-guard: an imported packet can be stale relative to the
            // render — markets enriched by another run since are skipped so
            // a rerun can't overwrite fresher AI copy.
            const coveredKeys = await enrichmentService.coveredCategoryMarketKeys(
              packetMarkets.map((m: any) => ({
                category: m.category_name ?? m.category_key ?? null,
                city: m.city ?? null,
                state: m.state ?? null,
              })),
              ctx,
            );
            let appliedCount = 0;
            let skippedCovered = 0;
            for (const market of packetMarkets) {
              const coverageKey = categoryMarketCoverageKey(
                market.category_name ?? market.category_key,
                market.city,
                market.state,
              );
              if (coverageKey && coveredKeys.has(coverageKey)) {
                skippedCovered += 1;
                continue;
              }
              const applied = await enrichmentService.applyEnrichmentPacket({
                campaign: {
                  id: input.campaignId,
                  category: market.category_name ?? market.category_key ?? null,
                  city: market.city ?? null,
                  state: market.state ?? null,
                },
                packet: market,
                executionId,
                enrichedBy: input.executedBy ?? null,
              }, ctx);
              if (applied?.categoryEnrichmentId) appliedCount += 1;
            }
            enrichmentApplied = appliedCount > 0;
            if (skippedCovered > 0) {
              logger.info('Set enrichment skipped already-covered markets on import', ctx, {
                campaignId: input.campaignId,
                executionId,
                skippedCovered,
              });
            }
            if (appliedCount + skippedCovered < packetMarkets.length) {
              logger.warn('Set enrichment partially applied on import', ctx, {
                campaignId: input.campaignId,
                executionId,
                applied: appliedCount,
                skippedCovered,
                total: packetMarkets.length,
              });
            }
          } else if (schemaName === CATEGORY_ENRICHMENT_SCHEMA_NAME) {
            const { default: CategoryMarketEnrichmentService } = await import('./CategoryMarketEnrichmentService.js');
            const applied = await CategoryMarketEnrichmentService.getInstance().applyEnrichmentPacket({
              campaign: enrichmentCampaign ?? { id: input.campaignId },
              packet: parsedJson,
              executionId,
              enrichedBy: input.executedBy ?? null,
            }, ctx);
            enrichmentApplied = !!applied?.categoryEnrichmentId;
          } else {
            const { default: LocationMarketEnrichmentService } = await import('./LocationMarketEnrichmentService.js');
            const applied = await LocationMarketEnrichmentService.applyEnrichmentPacket({
              campaign: enrichmentCampaign ?? { id: input.campaignId },
              packet: parsedJson,
              executionId,
              enrichedBy: input.executedBy ?? null,
            }, ctx);
            enrichmentApplied = !!applied;
          }
          logger.info('Enrichment packet applied from external import', ctx, {
            campaignId: input.campaignId,
            executionId,
            schemaName,
            enrichmentApplied,
          });
        } catch (enrichErr) {
          logger.error('Enrichment apply failed (best-effort)', ctx, {
            error: (enrichErr as Error).message,
            campaignId: input.campaignId,
            executionId,
            schemaName,
          });
        }
      }

      // Curated Public Reviews — post-import hook for the
      // curated_review_selection schema (CURATED_PUBLIC_REVIEWS_PROJECTION
      // spec). A validated selection import persists selected_reviews to
      // curated_public_reviews with execution + campaign provenance; the
      // same selection output drives the projection whether it arrives via
      // an internal run (executeSingle hook) or the copy-paste bridge here.
      // Best-effort — a persist failure never fails the import.
      if (schemaName === 'curated_review_selection') {
        try {
          const { default: curatedReviewsService } =
            await import('./CuratedPublicReviewsService.js');
          const persistResult = await curatedReviewsService
            .persistFromSelection(input.campaignId, parsedJson, executionId, ctx);
          logger.info('Curated review selection persisted from import', ctx, {
            campaignId: input.campaignId,
            executionId,
            ...persistResult,
          });
        } catch (curateErr) {
          logger.error('Curated review selection persist failed (best-effort)', ctx, {
            error: (curateErr as Error).message,
            campaignId: input.campaignId,
            executionId,
          });
        }
      }

      return { ...result, enrichmentApplied, draftProfile, draftProfileError };
    } catch (error) {
      if (error instanceof ScopeMismatchError) {
        logger.warn('External import scope mismatch', ctx, { error: error.message });
      } else {
        logger.error('Failed to import external result', ctx, { error: (error as Error).message });
      }
      throw this.handleError(error, ctx);
    }
  }

  /**
   * GAP-P8: best-effort post-import hook for the intelligence_profile schema.
   * When an operator imports an externally-generated profile via
   * /executions/external, the validated JSON is persisted as a DRAFT profile
   * by IntelligenceProfileService.importAsDraft(). The draft is inert — the
   * resolver only returns active profiles, so the operator must explicitly
   * activate it before it affects any prompts. Also caches the profile's
   * geography_grid into mkt_geography_grids and marks the campaign as
   * 'establishment'. National ('__all__') establishment campaigns persist to
   * the national slot (reference_city = NULL) and skip the grid cache — the
   * sentinel is a campaign-layer marker, never a literal profile slot. Never
   * throws — every failure is caught + logged so it cannot fail the import.
   */
  private async persistIntelligenceProfileDraft(campaignId: string, parsedJson: any, ctx?: RequestCtx): Promise<{
    profile: { id: string; version: number } | null;
    error: string | null;
  }> {
    let outcome: { profile: { id: string; version: number } | null; error: string | null } = {
      profile: null,
      error: null,
    };
    try {
      const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
      // Migration 202 — Profile Type Alignment: read the establishment
      // campaign's intelligence_focus so the imported draft is born with
      // the correct type lineage. This is the key ghost-bug fix: the
      // operator's campaign focus choice flows end-to-end into the profile.
      // Migration 205 — Profile City Scoping: also read the establishment
      // campaign's city so the draft is scoped to the correct reference
      // market. Without this, a Zionsville establishment campaign would
      // produce a profile that later resolves for an Indianapolis
      // discovery campaign (cross-city contamination).
      // Platform scoping: also read the campaign's intelligence_platform
      // so the draft is scoped to the correct platform. Without this, a
      // Google-specific establishment campaign would produce a profile
      // that resolves for a Yelp discovery campaign (cross-platform
      // contamination). Mirrors the gold standard import path which
      // already reads intelligence_platform.
      const campaign = await this.prisma.mkt_campaigns_list.findUnique({
        where: { id: campaignId },
        select: { intelligence_focus: true, city: true, state: true, intelligence_platform: true, intelligence_zip_codes: true },
      });
      const focus = (campaign?.intelligence_focus || 'emerging') as 'emerging' | 'competitive' | 'gold_standards';
      // National establishment sentinel: '__all__' is the campaign-layer
      // marker (non-empty so the schema's required-city refines pass). The
      // profile's national slot is reference_city = NULL — the resolver's
      // city-agnostic fallback reads NULL, never a literal '__All__' row
      // (normalizeReferenceCity would title-case the sentinel into an
      // orphan slot no lookup touches).
      const isNational = isNationalSentinel(campaign?.city);
      const referenceCity = isNational ? null : (campaign?.city || null);
      const referencePlatform = campaign?.intelligence_platform || null;
      // Discovery Scan Contract Spec §6 — substrate consistency check,
      // report-mode (v1.3): stamps violations into the persisted
      // configuration_json so the substrate's own coverage holes travel with
      // the draft. National profiles carry no geography_grid — the collector
      // returns [] and this is a no-op.
      const substrateViolations = collectProfileSubstrateViolations(parsedJson);
      if (substrateViolations.length > 0) {
        parsedJson.substrate_violations = substrateViolations;
        logger.warn('Intelligence profile substrate violations detected (report-mode)', ctx, {
          campaignId,
          violations: substrateViolations,
        });
      }
      const profile = await IntelligenceProfileService.getInstance().importAsDraft({
        categoryKey: parsedJson.category_key,
        categoryName: parsedJson.category_name,
        configurationJson: parsedJson,
        intelligenceFocus: focus,
        referenceCity,
        referencePlatform,
      }, ctx);
      outcome = { profile: { id: profile.id, version: profile.version }, error: null };
      logger.info('Intelligence profile imported as draft (GAP-P8)', ctx, {
        profileId: profile.id,
        version: profile.version,
        categoryKey: profile.category_key,
        intelligenceFocus: focus,
        referenceCity,
        referencePlatform,
        campaignId,
      });

      // Geography grid cache (migration 295): the profile's geography_grid is
      // CATEGORY-INDEPENDENT — it describes the market's retail catchment, not
      // the category. Cache it once per (city, state) so every other category
      // in the market reuses the same sweep units instead of re-deriving them.
      // Best-effort: a cache failure never fails the import. National profiles
      // carry no single catchment — skipped entirely so the sentinel never
      // lands as a '__all__|__ALL__|' cache row.
      if (!isNational) {
        try {
          const { GeographyGridService } = await import('./intelligence/GeographyGridService.js');
          const { parseZipCodes } = await import('./intelligence/geography-grid.js');
          const grid = (parsedJson as any)?.geography_grid ?? null;
          const campaignZips = parseZipCodes((campaign as any)?.intelligence_zip_codes);
          const state = (campaign as any)?.state ?? (grid as any)?.state ?? null;
          await GeographyGridService.getInstance().upsertGrid({
            city: referenceCity,
            state,
            zips: campaignZips,
            grid: grid ?? (campaignZips.length > 0 ? { zips: campaignZips } : null),
            derivation: grid ? 'profile_import' : campaignZips.length > 0 ? 'campaign_zip_codes' : 'ai_derived',
            sourceProfileId: profile.id,
          }, ctx);
        } catch (gridErr) {
          logger.warn('Geography grid cache upsert failed (best-effort)', ctx, {
            error: (gridErr as Error).message,
            campaignId,
          });
        }
      }
    } catch (profileErr) {
      outcome = { profile: null, error: (profileErr as Error).message };
      logger.error('Intelligence profile draft persistence failed (best-effort, GAP-P8)', ctx, {
        error: (profileErr as Error).message,
        campaignId,
      });
    }

    // Migration 201: mark the campaign that received the profile import
    // as an 'establishment' campaign so it is excluded from discovery-
    // workspace campaign pickers. Best-effort — a failure here does not
    // fail the import (the profile is already persisted as a draft).
    try {
      await this.prisma.mkt_campaigns_list.update({
        where: { id: campaignId },
        data: { intelligence_campaign_kind: 'establishment' },
      });
      logger.info('Campaign marked as establishment (intelligence_profile import)', ctx, {
        campaignId,
      });
    } catch (markErr) {
      logger.error('Failed to mark campaign as establishment (best-effort)', ctx, {
        error: (markErr as Error).message,
        campaignId,
      });
    }
    return outcome;
  }

  /**
   * Bronze consumer write-back — discovery lane (spec §7.2/§7.4). An
   * intelligence_discovery import's candidates carrying bronze_attribution
   * are confirmatory fills for the market's bronze profile: attribution is
   * only emitted when a catalog reason's expected vector or signal
   * vocabulary produced the find, so each attributed reason gains a slot
   * stamped emerging_scan/competitive_scan. Only in-market, non-benchmark
   * candidates write; the fills land as ONE new draft version on the
   * resolved active profile (city → state → nationwide cascade). No active
   * profile → noted, not written.
   *
   * Vocabulary proposals ride the same draft: the scan's explicit
   * suggested_reasons/suggested_signals arrays merge into the profile
   * config, and non-registry INT_* codes observed in discovery_signals are
   * swept into suggested_signals so an invented code surfaces for review
   * instead of silently passing through. Invented bronze_attribution keys
   * likewise become suggested_reasons inside recordBronzeExternalFills.
   */
  private async recordBronzeDiscoveryFills(campaignId: string, parsedJson: any, ctx?: RequestCtx): Promise<void> {
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: { category: true, intelligence_platform: true, city: true, state: true },
    });
    if (!campaign?.category) return;

    const provenance = parsedJson.focus === 'competitive' ? 'competitive_scan' as const : 'emerging_scan' as const;
    const seen = new Set<string>();
    const fills: Array<{ reason_key: string; slot: any }> = [];
    const candidates = [
      ...(Array.isArray(parsedJson.qualifying_businesses) ? parsedJson.qualifying_businesses : []),
      ...(Array.isArray(parsedJson.discovered_businesses) ? parsedJson.discovered_businesses : []),
    ];
    for (const c of candidates) {
      if (!Array.isArray(c?.bronze_attribution) || c.bronze_attribution.length === 0) continue;
      // Out-of-market and benchmark-only candidates are context, not fills —
      // the fill boundary is the campaign's market.
      if (c.location_status === 'outside_market' || c.benchmark_only === true) continue;
      const businessKey = `${(c.business_name || '').trim().toLowerCase()}|${(c.address || '').trim().toLowerCase()}`;
      if (seen.has(businessKey)) continue;
      seen.add(businessKey);
      const evidenceUrls = [...new Set<string>([
        c.website,
        c.gbp_url,
        ...(Array.isArray(c.discovery_provenance) ? c.discovery_provenance.map((p: any) => p?.url) : []),
      ].filter((u): u is string => !!u))].slice(0, 5);
      for (const att of c.bronze_attribution) {
        if (!att?.reason_key) continue;
        fills.push({
          reason_key: att.reason_key,
          slot: {
            business_name: c.business_name,
            address: c.address ?? null,
            observed_city: c.city ?? null,
            observed_state: c.state ?? null,
            discovered_by: provenance,
            discovered_via: att.basis ?? null,
            category_fit_evidence: `discovery category_fit=${c.category_fit}, identity_confidence=${c.identity_confidence}`,
            operational_evidence: Array.isArray(c.discovery_signals) && c.discovery_signals.length
              ? c.discovery_signals.join('; ')
              : undefined,
            evidence_urls: evidenceUrls.length ? evidenceUrls : undefined,
          },
        });
      }
    }

    // Vocabulary proposals — explicit arrays plus a sweep for INT_* codes
    // the scan emitted that aren't in mkt_signal_registry. An invented code
    // becomes a suggested_signals entry for operator review, not a silent
    // pass-through.
    const suggestedReasons: any[] = Array.isArray(parsedJson.suggested_reasons)
      ? parsedJson.suggested_reasons.filter((s: any) => s && typeof s === 'object')
      : [];
    const suggestedSignals: any[] = Array.isArray(parsedJson.suggested_signals)
      ? parsedJson.suggested_signals
          .filter((s: any) => s && typeof s?.code === 'string')
          .map((s: any) => ({ ...s, code: String(s.code).toUpperCase() }))
          .filter((s: any) => /^INT_[A-Z0-9_]+$/.test(s.code))
      : [];
    const emittedCodes = new Map<string, Set<string>>();
    for (const c of candidates) {
      for (const code of Array.isArray(c?.discovery_signals) ? c.discovery_signals : []) {
        if (typeof code !== 'string' || !/^INT_/.test(code)) continue;
        const k = code.trim().toUpperCase();
        if (!emittedCodes.has(k)) emittedCodes.set(k, new Set());
        if (c.business_name) emittedCodes.get(k)!.add(c.business_name);
      }
    }
    if (emittedCodes.size > 0) {
      try {
        const { default: signalRegistry } = await import('./MarketingSignalRegistryService.js');
        const known = new Set(
          (await signalRegistry.listSignals({ family: 'INT' }, ctx)).map((s) => s.code),
        );
        for (const [code, names] of emittedCodes) {
          if (known.has(code)) continue;
          if (suggestedSignals.some((s) => s.code === code)) continue;
          suggestedSignals.push({
            code,
            proposed_label: code.slice(4).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()),
            proposed_definition: 'Emitted in discovery_signals by a discovery scan — not a registered signal code.',
            exemplar_leads: [...names].slice(0, 10),
            source: 'unmatched_signal',
          });
        }
      } catch (error) {
        // Advisory sweep — a registry read failure must never block fills.
        logger.warn('Bronze discovery signal sweep skipped — registry read failed', ctx, {
          campaignId,
          error: (error as Error).message,
        });
      }
    }
    if (fills.length === 0 && suggestedReasons.length === 0 && suggestedSignals.length === 0) return;

    const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
    const profileService = IntelligenceProfileService.getInstance();
    const profile = await profileService.resolveBronzeStandard(
      campaign.category, campaign.intelligence_platform, campaign.city, campaign.state, ctx,
    );
    if (!profile) {
      logger.info('Bronze consumer fills noted, not written — no active bronze profile at campaign scope', ctx, {
        campaignId,
        category: campaign.category,
        fillCount: fills.length,
        suggestedReasons: suggestedReasons.length,
        suggestedSignals: suggestedSignals.length,
      });
      return;
    }
    const draft = await profileService.recordBronzeExternalFills(profile.id, fills, ctx, {
      suggestedReasons,
      suggestedSignals,
    });
    logger.info('Bronze consumer fills recorded as draft', ctx, {
      campaignId,
      profileId: profile.id,
      fillCount: fills.length,
      suggestedReasons: suggestedReasons.length,
      suggestedSignals: suggestedSignals.length,
      draftVersion: draft?.version ?? null,
    });
  }

  /**
   * Bronze consumer write-back — audit lane (spec §7.3). A business-scope
   * audit on a prospect that arrived with campaign
   * discovery_context.bronze_attribution is the ground-truth verification
   * a discovery fill lacks: the business is real, audited, and (when at
   * least one non_negotiable quality gate or non_negotiable gap failed)
   * confirmed low digital quality — a verified bronze exemplar. Each
   * attributed reason gains a business_audit slot that survives re-scans.
   * No active profile → noted, not written.
   */
  private async recordBronzeAuditFill(campaignId: string, parsedJson: any, ctx?: RequestCtx): Promise<void> {
    const campaign = await this.prisma.mkt_campaigns_list.findUnique({
      where: { id: campaignId },
      select: {
        id: true, business_name: true, category: true, city: true, state: true,
        intelligence_platform: true, discovery_context: true,
        business_prospect_id: true,
        address_line1: true, address_city: true, address_state: true,
      },
    });
    // Migration 317 — resolve attribution from the canonical child rows +
    // sibling snapshots, not just this campaign's promotion-time context, so
    // late-arriving attribution qualifies the audit fill too.
    let attribution: any[] | null = (campaign?.discovery_context as any)?.bronze_attribution ?? null;
    if (campaign) {
      try {
        const { ProspectAttributionService } = await import('./ProspectAttributionService.js');
        const resolved = await ProspectAttributionService.getInstance().resolveForCampaign(campaign, ctx);
        if (Array.isArray(resolved?.bronze_attribution) && resolved.bronze_attribution.length > 0) {
          attribution = resolved.bronze_attribution;
        }
      } catch {
        // Resolver failure → keep the snapshot read.
      }
    }
    if (!Array.isArray(attribution) || attribution.length === 0) return;

    // §7.3 qualification: the audit must confirm the business is a bronze
    // exemplar — at least one failed non_negotiable quality gate, or a
    // non_negotiable gap when the audit ran without gate results. An
    // attributed prospect that passes its gates is not invisible.
    const gateResults = Array.isArray(parsedJson?.quality_gate_results?.results)
      ? parsedJson.quality_gate_results.results : [];
    let failedGates = gateResults
      .filter((g: any) => g?.severity === 'non_negotiable' && g?.passed === false)
      .map((g: any) => g.gate).filter(Boolean);
    if (gateResults.length === 0 && failedGates.length === 0) {
      const gaps = Array.isArray(parsedJson?.gap_analysis?.gaps) ? parsedJson.gap_analysis.gaps : [];
      failedGates = gaps
        .filter((g: any) => g?.severity === 'non_negotiable')
        .map((g: any) => g?.field ?? g?.gate).filter(Boolean);
    }
    if (failedGates.length === 0) return;

    const businessName = campaign?.business_name || parsedJson?.business_name;
    if (!businessName) return;

    const { IntelligenceProfileService } = await import('./intelligence/IntelligenceProfileService.js');
    const profileService = IntelligenceProfileService.getInstance();
    const profile = await profileService.resolveBronzeStandard(
      campaign?.category || parsedJson?.category,
      campaign?.intelligence_platform ?? null,
      campaign?.city ?? null,
      campaign?.state ?? null,
      ctx,
    );
    if (!profile) {
      logger.info('Bronze audit fill noted, not written — no active bronze profile at campaign scope', ctx, {
        campaignId,
        reasonKeys: attribution.map((a: any) => a?.reason_key).filter(Boolean),
      });
      return;
    }

    const address = [campaign?.address_line1, campaign?.address_city, campaign?.address_state]
      .filter(Boolean).join(', ') || null;
    const fills = attribution
      .filter((a: any) => a?.reason_key)
      .map((a: any) => ({
        reason_key: a.reason_key as string,
        slot: {
          business_name: businessName,
          address,
          observed_city: campaign?.address_city || campaign?.city || null,
          observed_state: campaign?.address_state || campaign?.state || null,
          discovered_by: 'business_audit' as const,
          discovered_via: a.basis ?? null,
          operational_evidence: `business audit — failed non_negotiable gates: ${failedGates.join('; ')}`,
          digital_quality: 'low' as const,
        },
      }));
    const draft = await profileService.recordBronzeExternalFills(profile.id, fills, ctx);
    logger.info('Bronze audit fill recorded as draft', ctx, {
      campaignId,
      profileId: profile.id,
      fillCount: fills.length,
      draftVersion: draft?.version ?? null,
    });
  }

  // ====================
  // FILTER FLAGS
  // ====================

  async createFilterFlag(input: {
    executionId: string;
    responseNumber?: number;
    failedChecks?: any;
    suggestedFix?: string;
  }, ctx?: RequestCtx): Promise<any> {
    const id = generateFilterFlagId();
    try {
      const flag = await this.prisma.mkt_filter_flags_list.create({
        data: {
          id,
          execution_id: input.executionId,
          response_number: input.responseNumber || null,
          failed_checks: input.failedChecks || null,
          suggested_fix: input.suggestedFix || null,
          status: 'pending',
        },
      });
      logger.info('Filter flag created', ctx, { flagId: id, executionId: input.executionId });
      return flag;
    } catch (error) {
      logger.error('Failed to create filter flag', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }

  async updateFilterFlag(id: string, input: {
    humanOverride?: string;
    reviewedBy?: string;
    status?: string;
  }, ctx?: RequestCtx): Promise<any> {
    const data: any = {};
    if (input.humanOverride !== undefined) data.human_override = input.humanOverride;
    if (input.reviewedBy !== undefined) data.reviewed_by = input.reviewedBy;
    if (input.status !== undefined) data.status = input.status;
    if (input.reviewedBy !== undefined || input.status !== undefined) data.reviewed_at = new Date();

    try {
      return await this.prisma.mkt_filter_flags_list.update({ where: { id }, data });
    } catch (error) {
      logger.error('Failed to update filter flag', ctx, { error: (error as Error).message, flagId: id });
      throw this.handleError(error, ctx);
    }
  }

  async listFilterFlags(executionId?: string, status?: string, ctx?: RequestCtx): Promise<any[]> {
    const where: any = {};
    if (executionId) where.execution_id = executionId;
    if (status) where.status = status;
    try {
      return await this.prisma.mkt_filter_flags_list.findMany({
        where,
        orderBy: { created_at: 'desc' },
      });
    } catch (error) {
      logger.error('Failed to list filter flags', ctx, { error: (error as Error).message });
      throw this.handleError(error, ctx);
    }
  }
}

export default MarketingPromptService.getInstance();
