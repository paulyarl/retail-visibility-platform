import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockExecuteRaw, mockQueryRaw } = vi.hoisted(() => ({
  mockExecuteRaw: vi.fn(),
  mockQueryRaw: vi.fn(),
}));

vi.mock('../../prisma', () => ({
  prisma: { $executeRaw: mockExecuteRaw, $queryRaw: mockQueryRaw },
}));

const { mockResolveContext } = vi.hoisted(() => ({ mockResolveContext: vi.fn() }));
vi.mock('../partner/PartnerContextService', () => ({
  getPartnerContextService: () => ({ resolve: mockResolveContext }),
}));

import { PartnerAgentService } from '../partner/PartnerAgentService';

const stubAi = (outputs: string[]) => {
  let i = 0;
  return {
    calls: [] as any[],
    async generateChatCompletion(req: any) {
      this.calls.push(req);
      return { content: outputs[Math.min(i++, outputs.length - 1)], model: 'test-model' };
    },
  };
};

describe('PartnerAgentService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRaw.mockResolvedValue(1);
    mockQueryRaw.mockResolvedValue([{ id: 'gen-1' }]);
    mockResolveContext.mockResolvedValue({ agency_name: 'Acme', agency_tier: 'growth', client_count: 12 });
  });

  it('renders context vars, calls the provider once, and logs a skipped-review generation for ungated agents', async () => {
    const ai = stubAi(['Your roster is healthy. Next step: invite a client.']);
    const svc = new PartnerAgentService(ai as any);
    const r = await svc.generate({
      agent: 'partner_onboarding',
      promptKey: 'partner_onboarding/chat',
      organizationId: 'org-1',
      context: { question: 'How do I add a client?' },
    });
    expect(r.ok).toBe(true);
    expect(r.usedFallback).toBe(false);
    expect(r.reviewStatus).toBe('skipped');
    expect(ai.calls[0].messages[1].content).toContain('Acme');
    expect(ai.calls[0].messages[1].content).toContain('How do I add a client?');
    // log insert only — no review queue for an ungated agent
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);
  });

  it('queues human-gated agents in review_queue and links the generation', async () => {
    const ai = stubAi(['Case study draft: Challenge was X, results were Y.']);
    mockQueryRaw
      .mockResolvedValueOnce([{ id: 'gen-9' }])   // ai_generation_log insert
      .mockResolvedValueOnce([{ id: 'q-7' }]);    // review_queue insert
    const svc = new PartnerAgentService(ai as any);
    const r = await svc.generate({
      agent: 'partner_content',
      promptKey: 'partner_content/asset@v1',
      organizationId: 'org-1',
      context: { asset_type: 'case_study', brief: 'Acme + POS sync', metrics: 'retention +12%' },
    });
    expect(r.ok).toBe(true);
    expect(r.reviewQueueId).toBe('q-7');
    expect(mockQueryRaw).toHaveBeenCalledTimes(2);
    // review_queue_id back-link written
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it('refuses with missing_variables when required slots are unfilled', async () => {
    const ai = stubAi(['x']);
    const svc = new PartnerAgentService(ai as any);
    const r = await svc.generate({ agent: 'partner_content', promptKey: 'partner_content/asset' });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('missing_variables');
    expect(ai.calls.length).toBe(0);
  });

  it('retries on vocabulary violations, then falls back after 3 attempts', async () => {
    const ai = stubAi([
      'We empower your tenant ecosystem.',           // banned: empower, tenant, ecosystem
      'A seamless way to unlock value.',              // banned: seamless, unlock
      'Still seamless and robust.',                   // banned: seamless, robust
    ]);
    const svc = new PartnerAgentService(ai as any);
    const r = await svc.generate({
      agent: 'partner_onboarding',
      promptKey: 'partner_onboarding/chat',
      context: { question: 'q' },
    });
    expect(r.usedFallback).toBe(true);
    expect(r.attempts).toBe(3);
    expect(r.reviewStatus).toBe('fallback');
    expect(r.output).not.toMatch(/seamless|empower|unlock/i);
    // the correction note reached the provider on retry
    expect(ai.calls[1].messages[0].content).toContain('CORRECTION REQUIRED');
  });

  it('recovers on the second attempt when the retry is clean', async () => {
    const ai = stubAi(['This unlocks value.', 'Clean agency copy.']);
    const svc = new PartnerAgentService(ai as any);
    const r = await svc.generate({
      agent: 'partner_onboarding',
      promptKey: 'partner_onboarding/chat',
      context: { question: 'q' },
    });
    expect(r.usedFallback).toBe(false);
    expect(r.attempts).toBe(2);
    expect(r.output).toBe('Clean agency copy.');
  });

  it('review() resolves the queue item and mirrors status onto the generation', async () => {
    mockQueryRaw.mockResolvedValue([{ id: 'q-7', payload_json: { generationId: 'gen-9' } }]);
    const svc = new PartnerAgentService(stubAi([]) as any);
    const r = await svc.review('q-7', { status: 'approved', reviewedBy: 'pm-1' });
    expect(r.ok).toBe(true);
    const values = mockExecuteRaw.mock.calls[0].slice(1);
    expect(values[0]).toBe('approved');
    expect(values[1]).toBe('gen-9');
  });
});
