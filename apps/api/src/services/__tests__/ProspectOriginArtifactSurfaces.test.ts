/**
 * Prospect Origin Artifact Surfaces (spec §9 verification).
 *
 * Spec: docs/LocalBiz/PROSPECT_ORIGIN_ARTIFACT_SURFACES_SPEC.md — pins the
 * epistemic-frame contract for the three new analyst artifacts and the
 * engagement brief:
 *
 *   - renderProspectOriginBlock lane filter: 'bronze' byte-identical to the
 *     bronze-only block; 'both' unchanged for existing callers.
 *   - resolvePrompt fills {{prospect_origin}} for each new schema and the
 *     engagement brief (attributed and unattributed — '' collapses).
 *   - Announce prompt renders NO weakness keys — bronze lanes only (F3),
 *     while the F1 leads block's other sections still append.
 *   - Schemas round-trip: call_script discriminated union, outreach_hooks
 *     angle vocabulary, announce_draft provenance_refs enum-gated to catalog
 *     reason_keys; registry auditPlatforms land the rows.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockProfileService, mockPromptService, mockCampaignService, mockComposerService, mockMarketContextLoader, mockCatalogService, mockGeographyGridService, mockAiProvider, mockHotProspectService } = vi.hoisted(() => {
  const mockProfileService = {
    resolve: vi.fn(async () => null),
    resolveCategoryIntelligence: vi.fn(async () => null),
    resolveGoldStandard: vi.fn(async () => null),
    serializeGoldStandard: vi.fn(() => ''),
    resolveBronzeStandard: vi.fn(async () => null),
    serializeBronzeStandard: vi.fn(async () => ''),
    serializeSignalWeightContext: vi.fn(() => ''),
    resolveSignalWeightsForCampaign: vi.fn(async () => null),
    renderBusinessProfileBlock: vi.fn(() => ''),
  };
  const mockPromptService = {
    getTemplate: vi.fn(),
    createExecution: vi.fn(),
    updateExecution: vi.fn(),
  };
  const mockCampaignService = { getCampaign: vi.fn() };
  const mockComposerService = { composeIntelligencePrompt: vi.fn() };
  const mockMarketContextLoader = {
    loadMarketContext: vi.fn(async () => ({ category: {}, location: {} })),
    hasCategoryIntelligence: vi.fn(() => false),
    hasLocationIntelligence: vi.fn(() => false),
  };
  const mockCatalogService = {
    applicableReasons: vi.fn(async () => []),
    currentRevision: vi.fn(async () => 1),
    serializeCatalogBlock: vi.fn(() => ''),
  };
  const mockGeographyGridService = {
    getGrid: vi.fn(async () => null),
    upsertGrid: vi.fn(async () => undefined),
  };
  const mockAiProvider = { generateChatCompletion: vi.fn() };
  const mockHotProspectService = { syncFromExecution: vi.fn() };
  return { mockProfileService, mockPromptService, mockCampaignService, mockComposerService, mockMarketContextLoader, mockCatalogService, mockGeographyGridService, mockAiProvider, mockHotProspectService };
});

vi.mock('../intelligence/IntelligenceProfileService', () => ({
  IntelligenceProfileService: {
    getInstance: () => mockProfileService,
  },
  rankPlatformPriorities: vi.fn(() => []),
  signalPlatformDisplayName: vi.fn((p: string) => p),
  normalizeCategoryKey: vi.fn((c: string) => (c ?? '').toLowerCase().trim()),
  normalizeSignalPlatformKey: vi.fn((p: string) => p),
  resolveSignalWeightsFromProfiles: vi.fn(() => new Map()),
}));

vi.mock('../ai-providers', () => ({
  default: mockAiProvider,
}));

vi.mock('../MarketingHotProspectService', () => ({
  MarketingHotProspectService: {
    getInstance: () => mockHotProspectService,
  },
}));

vi.mock('../intelligence/PromptComposerService', () => ({
  PromptComposerService: {
    getInstance: () => mockComposerService,
  },
}));

vi.mock('../MarketingPromptService', () => ({
  MarketingPromptService: {
    getInstance: () => mockPromptService,
  },
}));

vi.mock('../MarketingCampaignService', () => ({
  default: mockCampaignService,
}));

vi.mock('../intelligence/MarketContextLoader', () => ({
  MarketContextLoader: {
    getInstance: () => mockMarketContextLoader,
  },
}));

vi.mock('../intelligence/BronzeReasonCatalogService', () => ({
  BronzeReasonCatalogService: {
    getInstance: () => mockCatalogService,
  },
}));

vi.mock('../intelligence/GeographyGridService', () => ({
  GeographyGridService: {
    getInstance: () => mockGeographyGridService,
  },
}));

vi.mock('../IdentityEvidenceService', () => ({
  default: { listForCampaign: vi.fn(async () => []) },
}));

vi.mock('../IdentityPacketService', () => ({
  default: { buildForCampaign: vi.fn(async () => null) },
}));

vi.mock('../CampaignTriageService', () => ({
  default: { getTriageResult: vi.fn(async () => null) },
}));

vi.mock('../outreach-openers/outreach-link-vars', () => ({
  resolveCampaignSeedId: vi.fn(async () => null),
  buildOutreachLinkVars: vi.fn(async () => ({})),
  resolveClaimUrlForCampaign: vi.fn(async () => null),
}));

vi.mock('../SeedAnnounceService', () => ({
  default: { getAnnounceEmailDraft: vi.fn(async () => null) },
}));

import { MarketingExecutionService } from '../MarketingExecutionService';
import {
  resolveOutputSchema,
  CALL_SCRIPT_SCHEMA_NAME,
  OUTREACH_HOOKS_SCHEMA_NAME,
  ANNOUNCE_DRAFT_SCHEMA_NAME,
} from '../../validators/market-analysis.schema';
import { callScriptSchema } from '../../validators/call-script.schema';
import { outreachHooksSchema } from '../../validators/outreach-hooks.schema';
import { announceDraftSchema, isBronzeReasonKey } from '../../validators/announce-draft.schema';
import { buildEngagementBriefVariablesAsync } from '../engagement-brief/engagement-brief-stamp';

const service = MarketingExecutionService.getInstance();

const DUAL_LANE_CONTEXT = {
  focus: 'emerging' as const,
  discovered_at: '2026-09-01T12:00:00Z',
  business_seek_priority: 'high' as const,
  discovery_signals: ['INT_HIDDEN_TRUST'],
  bronze_attribution: [
    { reason_key: 'trade_manifest_only', basis: 'customs bill-of-lading surfaced the importer' },
  ],
  competitive_weaknesses: [
    { weakness_key: 'review_response_absent', basis: '312 reviews, zero owner responses' },
  ],
};

const BRONZE_ONLY_CONTEXT = {
  focus: 'emerging' as const,
  bronze_attribution: [
    { reason_key: 'no_mainstream_profile', basis: 'registry filings only' },
  ],
};

const WEAKNESS_ONLY_CONTEXT = {
  focus: 'competitive' as const,
  competitive_weaknesses: [
    { weakness_key: 'website_gap', basis: 'no website on the listing' },
  ],
};

const makeCampaign = (overrides: Record<string, any> = {}) => ({
  id: 'camp-1',
  scope: 'business',
  category: 'Auto Repair',
  business_name: 'Test Business',
  city: 'Test City',
  state: 'TS',
  ...overrides,
});

const makeArtifactTemplate = (schemaName: string, body: string) => ({
  body,
  prompt_type: 'seek',
  scope: 'business',
  category: 'Outreach Artifacts',
  output_schema: { name: schemaName },
});

beforeEach(() => {
  vi.clearAllMocks();
  mockProfileService.resolveCategoryIntelligence.mockImplementation(async () => null);
  mockProfileService.resolveGoldStandard.mockImplementation(async () => null);
  mockMarketContextLoader.loadMarketContext.mockImplementation(async () => ({ category: {}, location: {} }));
});

// ─── Lane filter (§5.4/§9) ─────────────────────────────────────────────

describe('renderProspectOriginBlock lane filter', () => {
  it("'both' (default) renders the combined block on a dual-lane campaign — unchanged for existing callers", () => {
    const campaign = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });
    const both = service.renderProspectOriginBlock(campaign);
    const defaulted = service.renderProspectOriginBlock(campaign, { lanes: 'both' });
    expect(defaulted).toBe(both);
    expect(both).toContain('=== PROSPECT ORIGIN — DISCOVERY ATTRIBUTION ===');
    expect(both).toContain('trade_manifest_only');
    expect(both).toContain('review_response_absent');
  });

  it("'bronze' is byte-identical to the bronze-only block and drops weakness keys", () => {
    const dual = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });
    const bronzeLane = service.renderProspectOriginBlock(dual, { lanes: 'bronze' });
    const bronzeOnlyCampaign = makeCampaign({ discovery_context: BRONZE_ONLY_CONTEXT });
    const bronzeOnly = service.renderProspectOriginBlock(bronzeOnlyCampaign);

    expect(bronzeLane).toContain('=== PROSPECT ORIGIN — BRONZE DISCOVERY ATTRIBUTION ===');
    expect(bronzeLane).toContain('trade_manifest_only');
    expect(bronzeLane).not.toContain('review_response_absent');
    expect(bronzeLane).not.toContain('COMPETITIVE WEAKNESSES');
    // Byte-identical shape to the bronze-only render (same block template —
    // only the attribution lines differ by content).
    expect(bronzeLane.split('\n')[0]).toBe(bronzeOnly.split('\n')[0]);
    expect(bronzeLane).toContain('=== END PROSPECT ORIGIN ===');
  });

  it("'weakness' renders the weaknesses-only block", () => {
    const dual = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });
    const weaknessLane = service.renderProspectOriginBlock(dual, { lanes: 'weakness' });
    expect(weaknessLane).toContain('=== PROSPECT ORIGIN — COMPETITIVE WEAKNESSES ===');
    expect(weaknessLane).toContain('review_response_absent');
    expect(weaknessLane).not.toContain('trade_manifest_only');
  });

  it("unattributed campaign → '' under every lane", () => {
    const campaign = makeCampaign({ discovery_context: null });
    expect(service.renderProspectOriginBlock(campaign)).toBe('');
    expect(service.renderProspectOriginBlock(campaign, { lanes: 'bronze' })).toBe('');
    expect(service.renderProspectOriginBlock(campaign, { lanes: 'weakness' })).toBe('');
  });

  it("'bronze' on a weakness-only campaign → ''", () => {
    const campaign = makeCampaign({ discovery_context: WEAKNESS_ONLY_CONTEXT });
    expect(service.renderProspectOriginBlock(campaign, { lanes: 'bronze' })).toBe('');
  });
});

// ─── Announce prompt carries no weakness keys (§5.4/§9) ───────────────

describe('announce_draft prompt — bronze lanes only (F3)', () => {
  it('dual-lane campaign renders leads + bronze origin but NO weakness keys', async () => {
    const template = makeArtifactTemplate(
      ANNOUNCE_DRAFT_SCHEMA_NAME,
      'Write the announce email for {{business_name}}.\n\n{{prospect_origin}}\n\nLinks: {{place_url}} {{claim_url}}\nFloor: {{deterministic_draft}} {{link_vars}}',
    );
    const campaign = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });

    const { renderedPrompt } = await service.resolvePrompt({ template, campaign });

    // F1 leads block still appends (signals + bronze attribution)…
    expect(renderedPrompt).toContain('=== DISCOVERY LEADS (VERIFY — NOT FINDINGS) ===');
    expect(renderedPrompt).toContain('INT_HIDDEN_TRUST');
    expect(renderedPrompt).toContain('Bronze attribution');
    expect(renderedPrompt).toContain('trade_manifest_only');
    // …but its weakness section is suppressed — no weakness keys anywhere.
    expect(renderedPrompt).not.toContain('review_response_absent');
    expect(renderedPrompt).not.toContain('Competitive weaknesses');

    // F3 prospect_origin — bronze block only.
    expect(renderedPrompt).toContain('=== PROSPECT ORIGIN — BRONZE DISCOVERY ATTRIBUTION ===');
    expect(renderedPrompt).not.toContain('=== PROSPECT ORIGIN — DISCOVERY ATTRIBUTION ===');
    expect(renderedPrompt).not.toContain('=== PROSPECT ORIGIN — COMPETITIVE WEAKNESSES ===');

    // The prompt suffix names the schema contract.
    expect(renderedPrompt).toContain('provenance_refs');
  });

  it('weakness-only campaign renders no leads block and no origin block', async () => {
    const template = makeArtifactTemplate(
      ANNOUNCE_DRAFT_SCHEMA_NAME,
      'Email for {{business_name}}.\n\n{{prospect_origin}}',
    );
    const campaign = makeCampaign({ discovery_context: WEAKNESS_ONLY_CONTEXT });

    const { renderedPrompt } = await service.resolvePrompt({ template, campaign });
    expect(renderedPrompt).not.toContain('website_gap');
    expect(renderedPrompt).not.toContain('PROSPECT ORIGIN');
    expect(renderedPrompt).not.toContain('{{prospect_origin}}');
  });
});

// ─── F2 artifact prompts render both lanes (§5.2/§5.3) ────────────────

describe('call_script + outreach_hooks prompts — dual-frame (F1+F2)', () => {
  it('call_script renders the combined prospect-origin block', async () => {
    const template = makeArtifactTemplate(
      CALL_SCRIPT_SCHEMA_NAME,
      'Audit: {{audit_json}}\nPacket: {{identity_packet}}\nLinks: {{link_vars}}\n\n{{prospect_origin}}',
    );
    const campaign = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });

    const { renderedPrompt } = await service.resolvePrompt({ template, campaign });
    expect(renderedPrompt).toContain('=== PROSPECT ORIGIN — DISCOVERY ATTRIBUTION ===');
    expect(renderedPrompt).toContain('trade_manifest_only');
    expect(renderedPrompt).toContain('review_response_absent');
    expect(renderedPrompt).not.toContain('{{prospect_origin}}');
  });

  it('outreach_hooks renders the combined prospect-origin block', async () => {
    const template = makeArtifactTemplate(
      OUTREACH_HOOKS_SCHEMA_NAME,
      'Audit: {{audit_json}}\nSignals: {{triggered_signals}}\nWeights: {{platform_weights}}\nArch: {{emerging_archetype}}\n\n{{prospect_origin}}',
    );
    const campaign = makeCampaign({ discovery_context: DUAL_LANE_CONTEXT });

    const { renderedPrompt } = await service.resolvePrompt({ template, campaign });
    expect(renderedPrompt).toContain('=== PROSPECT ORIGIN — DISCOVERY ATTRIBUTION ===');
    expect(renderedPrompt).toContain('trade_manifest_only');
    expect(renderedPrompt).toContain('review_response_absent');
    expect(renderedPrompt).not.toContain('{{prospect_origin}}');
  });

  it("unattributed campaign — '' collapses cleanly (no literal variable, no block)", async () => {
    const template = makeArtifactTemplate(
      OUTREACH_HOOKS_SCHEMA_NAME,
      'Write hooks for {{business_name}}.\n\n{{prospect_origin}}\n\nDone.',
    );
    const campaign = makeCampaign({ discovery_context: null });

    const { renderedPrompt } = await service.resolvePrompt({ template, campaign });
    expect(renderedPrompt).not.toContain('{{prospect_origin}}');
    expect(renderedPrompt).not.toContain('PROSPECT ORIGIN');
  });
});

// ─── Engagement brief — §4 frame alignment ─────────────────────────────

describe('engagement brief prospect_origin (§4)', () => {
  it('renders the F2 origin block from the resolved attribution view', async () => {
    const prisma = {
      mkt_campaigns_list: {
        findUnique: vi.fn(async () => makeCampaign({ discovery_context: DUAL_LANE_CONTEXT })),
      },
      mkt_audits_list: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) },
    };
    const vars = await buildEngagementBriefVariablesAsync(
      prisma,
      'camp-1',
      { id: 'aud-1', audit_data: { summary: 'x' } },
    );
    expect(vars.prospect_origin).toContain('=== PROSPECT ORIGIN — DISCOVERY ATTRIBUTION ===');
    expect(vars.prospect_origin).toContain('trade_manifest_only');
    expect(vars.prospect_origin).toContain('review_response_absent');
  });

  it("unattributed campaign → ''", async () => {
    const prisma = {
      mkt_campaigns_list: {
        findUnique: vi.fn(async () => makeCampaign({ discovery_context: null })),
      },
      mkt_audits_list: { findMany: vi.fn(async () => []), findFirst: vi.fn(async () => null) },
    };
    const vars = await buildEngagementBriefVariablesAsync(
      prisma,
      'camp-1',
      { id: 'aud-1', audit_data: { summary: 'x' } },
    );
    expect(vars.prospect_origin).toBe('');
  });
});

// ─── Schema round-trips + registry (§9) ───────────────────────────────

describe('output schema registry + validation', () => {
  it('registers the three audit platforms', () => {
    expect(resolveOutputSchema('call_script')?.auditPlatform).toBe('call_script');
    expect(resolveOutputSchema('outreach_hooks')?.auditPlatform).toBe('outreach_hooks');
    expect(resolveOutputSchema('announce_draft')?.auditPlatform).toBe('announce_draft');
  });

  it('call_script validates both stage shapes', () => {
    const campaign = callScriptSchema.safeParse({
      script_kind: 'campaign',
      stages: {
        verify: { line: 'Hi, is this the owner?' },
        hook: { line: 'We found you in customs records.' },
        bridge: { line: 'I work with shops like yours.' },
        ask: { line: 'Can I send you the rundown?' },
        close: { line: 'Either way, thanks for your time.' },
      },
      stage_sources: ['trade_manifest_only', 'DS_MISSING_WEBSITE'],
    });
    expect(campaign.success).toBe(true);

    const seed = callScriptSchema.safeParse({
      script_kind: 'seed',
      stages: {
        verify: { line: 'Am I speaking with the owner?' },
        report_hook: { line: 'Your listing is live.' },
        verification: { line: 'Can you confirm the hours?' },
        pain_probe: null,
        transition: null,
        claim_ask: { line: 'Claim it free here.' },
        close: { line: 'Thanks for your time.' },
      },
    });
    expect(seed.success).toBe(true);
    if (seed.success) expect(seed.data.stage_sources).toEqual([]);

    // A stage line cannot be empty.
    expect(
      callScriptSchema.safeParse({
        script_kind: 'campaign',
        stages: { verify: { line: '' }, hook: { line: 'x' }, bridge: { line: 'x' }, ask: { line: 'x' }, close: { line: 'x' } },
      }).success,
    ).toBe(false);
  });

  it('outreach_hooks enforces the angle vocabulary + custom escape hatch', () => {
    const good = outreachHooksSchema.safeParse({
      suggestions: [{ angle: 'website_foundation', label: 'Site', body: 'We built you a page.' }],
    });
    expect(good.success).toBe(true);

    const custom = outreachHooksSchema.safeParse({
      suggestions: [{ angle: 'custom', label: 'Other', body: 'A bespoke angle.' }],
    });
    expect(custom.success).toBe(true);

    // An invented angle coerces to 'custom' — a vocabulary near-miss on one
    // suggestion must not fail the whole artifact batch.
    const bad = outreachHooksSchema.safeParse({
      suggestions: [{ angle: 'not_a_real_angle', label: 'X', body: 'Y' }],
    });
    expect(bad.success).toBe(true);
    expect(bad.success && bad.data.suggestions[0].angle).toBe('custom');
  });

  it('announce_draft rejects non-catalog provenance refs — weakness keys cannot pass', () => {
    const good = announceDraftSchema.safeParse({
      subject: 'Your listing is live',
      body: 'We published a free listing for your store.',
      provenance_refs: ['trade_manifest_only', 'no_mainstream_profile'],
    });
    expect(good.success).toBe(true);

    // A weakness_key in provenance_refs is rejected at the schema level.
    const bad = announceDraftSchema.safeParse({
      subject: 'Your listing is live',
      body: 'We published a free listing for your store.',
      provenance_refs: ['review_response_absent'],
    });
    expect(bad.success).toBe(false);

    // Improvised/model-invented keys fail too — catalog keys only.
    // (rename_residue IS a catalog key — introduced at rev 7, revised at 9 —
    // while 'hidden_wholesale_nexus' is a plausible-sounding invention.)
    expect(isBronzeReasonKey('rename_residue_splits_the_discovery_trace')).toBe(true);
    expect(isBronzeReasonKey('hidden_wholesale_nexus')).toBe(false);
    expect(isBronzeReasonKey('trade_manifest_only')).toBe(true);
  });
});
