/**
 * PartnerAgentService — the shared infra behind the §3.2 agent deployment
 * map. Agents are surfaces; this service is the pipe every generation runs
 * through:
 *
 *   registry prompt → PartnerContextService + caller context → render
 *   {{VARS}} → provider call → vocabulary hard-filter (≤3 attempts) →
 *   fallback template → ai_generation_log → review_queue (if the agent is
 *   human-gated per §3.2)
 *
 * The vocabulary gate is a *hard* filter — output containing banned terms
 * never returns live. After MAX_ATTEMPTS the pre-approved fallback serves
 * and the generation logs `review_status='fallback'` for the eval loop.
 */
import crypto from 'crypto';
import { prisma } from '../../prisma';
import aiProviderFactory from '../ai-providers';
import type { ChatCompletionResult } from '../ai-providers/AiProvider';
import { getPrompt, renderTemplate, type PartnerPrompt } from '../../lib/ai/prompts/partner';
import { vocabularyViolations } from '../../lib/ai/partner-vocabulary';
import { getPartnerContextService } from './PartnerContextService';
import { logger } from '../../logger';

const MAX_ATTEMPTS = 3;

export interface GenerateInput {
  agent: PartnerPrompt['agent'];
  promptKey: string;                          // 'partner_content/asset' or 'partner_content/asset@v1'
  organizationId?: string;
  context?: Record<string, string | number | boolean | null>;
  userId?: string;
}

export interface GenerateResult {
  ok: boolean;
  error?: string;
  output?: string;
  generationId?: string;
  reviewQueueId?: string;
  attempts?: number;
  reviewStatus?: string;
  usedFallback?: boolean;
}

interface ChatBackend {
  generateChatCompletion(req: any): Promise<ChatCompletionResult>;
}

export class PartnerAgentService {
  constructor(private readonly ai: ChatBackend = aiProviderFactory) {}

  async generate(input: GenerateInput): Promise<GenerateResult> {
    const [key, atVersion] = input.promptKey.split('@');
    const prompt = getPrompt(key, atVersion);
    if (!prompt || prompt.agent !== input.agent) {
      return { ok: false, error: 'prompt_not_found' };
    }

    // Context bag: org resolution first, caller vars override.
    const bag: Record<string, string | number | boolean | null> = input.organizationId
      ? { ...(await getPartnerContextService().resolve(input.organizationId)), ...(input.context ?? {}) }
      : { ...(input.context ?? {}) };

    const { rendered: userMessage, missing } = renderTemplate(prompt.userTemplate, bag);
    const requiredMissing = missing.filter((m) => prompt.variables.includes(m));
    if (requiredMissing.length) {
      return { ok: false, error: `missing_variables:${requiredMissing.join(',')}` };
    }

    const inputHash = crypto.createHash('sha256').update(prompt.system + '\n' + userMessage).digest('hex');

    let output = '';
    let model: string | null = null;
    let attempts = 0;
    let violations: string[] = [];
    const correctionNotes: string[] = [];

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      attempts = attempt;
      const messages: { role: 'system' | 'user'; content: string }[] = [
        { role: 'system', content: prompt.system + (correctionNotes.length ? `\n\nCORRECTION REQUIRED: remove these terms from your output: ${correctionNotes.join(', ')}` : '') },
        { role: 'user', content: userMessage },
      ];
      try {
        const result = await this.ai.generateChatCompletion({ messages, maxTokens: 1200, temperature: 0.4 });
        output = result.content?.trim() ?? '';
        model = result.model ?? null;
      } catch (err) {
        logger.warn('[PartnerAgent] provider call failed', undefined, {
          agent: input.agent, promptKey: prompt.key, attempt: attempts,
          detail: (err as Error).message,
        });
        output = '';
      }
      violations = output ? vocabularyViolations(output) : [];
      if (output && violations.length === 0) break;
      correctionNotes.push(...violations);
    }

    const usedFallback = !output || violations.length > 0;
    if (usedFallback) {
      output = renderTemplate(prompt.fallback, bag).rendered;
    }

    // ── ai_generation_log — every generation, fallback included ──
    const reviewStatus = usedFallback ? 'fallback' : prompt.requiresReview ? 'pending' : 'skipped';
    const logRows = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO ai_generation_log
        (agent, organization_id, prompt_key, prompt_version, input_hash, model, output, attempts, review_status)
      VALUES (${input.agent}, ${input.organizationId ?? null}, ${prompt.key}, ${prompt.version},
              ${inputHash}, ${model}, ${output}, ${attempts}, ${reviewStatus})
      RETURNING id
    `;
    const generationId = logRows[0]?.id;

    // ── review_queue — only for human-gated agents on a clean generation ──
    let reviewQueueId: string | undefined;
    if (prompt.requiresReview && !usedFallback && generationId) {
      const queueRows = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO review_queue (item_type, agent, organization_id, payload_json)
        VALUES ('partner_comms', ${input.agent}, ${input.organizationId ?? null}, ${JSON.stringify({
          generationId,
          promptKey: prompt.key,
          promptVersion: prompt.version,
          output,
          context_snapshot: bag,
        })}::jsonb)
        RETURNING id
      `;
      reviewQueueId = queueRows[0]?.id;
      if (reviewQueueId) {
        await prisma.$executeRaw`
          UPDATE ai_generation_log SET review_queue_id = ${reviewQueueId}::uuid WHERE id = ${generationId}::uuid
        `;
      }
    }

    return {
      ok: true,
      output,
      generationId,
      reviewQueueId,
      attempts,
      reviewStatus,
      usedFallback,
    };
  }

  /** Human gate decision — updates the queue row and mirrors review_status
   *  onto the linked generation. */
  async review(queueId: string, input: { status: 'approved' | 'rejected'; reviewedBy: string }): Promise<{ ok: boolean; error?: string }> {
    const rows = await prisma.$queryRaw<{ id: string; payload_json: any }[]>`
      UPDATE review_queue
      SET status = ${input.status}, reviewed_by = ${input.reviewedBy}, reviewed_at = now()
      WHERE id = ${queueId}::uuid AND status = 'pending'
      RETURNING id, payload_json
    `;
    const row = rows[0];
    if (!row) return { ok: false, error: 'queue_item_not_found' };
    const generationId = row.payload_json?.generationId;
    if (generationId) {
      await prisma.$executeRaw`
        UPDATE ai_generation_log SET review_status = ${input.status} WHERE id = ${generationId}::uuid
      `;
    }
    return { ok: true };
  }

  async listQueue(filter: { status?: string; organizationId?: string; limit?: number }) {
    const limit = Math.min(filter.limit ?? 50, 200);
    if (filter.organizationId) {
      return prisma.$queryRaw<any[]>`
        SELECT id, item_type, agent, organization_id, payload_json, status, reviewed_by, reviewed_at, created_at
        FROM review_queue
        WHERE organization_id = ${filter.organizationId}
          AND (${filter.status ?? null}::text IS NULL OR status = ${filter.status ?? 'pending'})
        ORDER BY created_at DESC LIMIT ${limit}
      `;
    }
    return prisma.$queryRaw<any[]>`
      SELECT id, item_type, agent, organization_id, payload_json, status, reviewed_by, reviewed_at, created_at
      FROM review_queue
      WHERE (${filter.status ?? null}::text IS NULL OR status = ${filter.status ?? 'pending'})
      ORDER BY created_at DESC LIMIT ${limit}
    `;
  }

  async listGenerations(filter: { agent?: string; organizationId?: string; limit?: number }) {
    const limit = Math.min(filter.limit ?? 50, 200);
    return prisma.$queryRaw<any[]>`
      SELECT id, agent, organization_id, prompt_key, prompt_version, model, attempts, review_status, created_at
      FROM ai_generation_log
      WHERE (${filter.agent ?? null}::text IS NULL OR agent = ${filter.agent ?? ''})
        AND (${filter.organizationId ?? null}::text IS NULL OR organization_id = ${filter.organizationId ?? ''})
      ORDER BY created_at DESC LIMIT ${limit}
    `;
  }
}

let instance: PartnerAgentService | null = null;
export function getPartnerAgentService(): PartnerAgentService {
  if (!instance) instance = new PartnerAgentService();
  return instance;
}
export function resetPartnerAgentService(): void {
  instance = null;
}
