/**
 * Unit tests for DecisionMatrixService (Slice 6.4).
 *
 * Covers the contract-derived fallback shape and the publish-time
 * validation gate — the two pieces that must never drift from billing /
 * entitlement truth.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  mockSurfaces, mockModes, mockCells, mockTiers, mockFeatures,
  mockReleases, mockAudit, mockTx,
} = vi.hoisted(() => ({
  mockSurfaces: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  mockModes: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  mockCells: { findMany: vi.fn(), upsert: vi.fn() },
  mockTiers: { findMany: vi.fn(), findUnique: vi.fn() },
  mockFeatures: { findMany: vi.fn(), findUnique: vi.fn() },
  mockReleases: { findFirst: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), updateMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  mockAudit: { create: vi.fn(), findMany: vi.fn() },
  mockTx: {
    decision_matrix_releases: { updateMany: vi.fn(), create: vi.fn(), update: vi.fn() },
  },
}));

vi.mock('../../prisma', () => ({
  prisma: {
    decision_matrix_surfaces: mockSurfaces,
    decision_matrix_modes: mockModes,
    decision_matrix_cells: mockCells,
    subscription_tiers_list: mockTiers,
    bsaas_catalog: mockFeatures,
    decision_matrix_releases: mockReleases,
    decision_matrix_audit: mockAudit,
    $transaction: vi.fn((fn: any) => fn(mockTx)),
  },
}));

vi.mock('../../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  buildContractFallback,
  publish,
  getPublicMatrix,
} from '../DecisionMatrixService';

// ─── Fallback ─────────────────────────────────────────────────────────────

describe('buildContractFallback', () => {
  it('exposes the full published package ladder (pivot D1/D5)', () => {
    const m = buildContractFallback();
    expect(m.source).toBe('contract_fallback');
    expect(m.version).toBe(0);
    expect(m.surfaces.map((s) => s.key)).toEqual([
      'presence', 'products', 'website', 'storefront', 'deposits', 'commerce', 'scale',
    ]);
    expect(m.modes.map((x) => x.key)).toEqual(['free', 'one_time', 'subscription', 'assisted']);
    const offered = m.cells.filter((c) => c.compatibility === 'compatible');
    expect(offered).toHaveLength(10);
    // Tier-backed packages — the pivot 'Get X' ladder, never the demoted
    // legacy tiers (presence/commitment/ecommerce).
    const tierCells = offered.filter((c) => c.tier_key);
    expect(tierCells.map((c) => c.tier_key)).toEqual([
      'directory_presence', 'discovery', 'storefront', 'deposits', 'omnichannel', 'professional', 'chain_directory_presence',
    ]);
    // Get Found Chain — the free org gateway on the scale surface: chains
    // are welcome to the free packages (chain_mirrors org-scope twin of
    // directory_presence).
    const chainFree = m.cells.find((c) => c.tier_key === 'chain_directory_presence');
    expect(chainFree?.surface_key).toBe('scale');
    expect(chainFree?.mode_key).toBe('free');
    expect(chainFree?.offer).toMatchObject({ name: 'Get Found Chain', price_cents: 0, billing: 'none' });
    // Get Established — one-time BSaaS design set on the website surface.
    const established = m.cells.find((c) => c.feature_key === 'established_storefront');
    expect(established?.mode_key).toBe('one_time');
    expect(established?.surface_key).toBe('website');
    expect(established?.offer).toMatchObject({ name: 'Get Established', price_cents: 24900, billing: 'one_time' });
    // Get Chain — org-scope family offer, no tier/feature ref, assisted mode.
    const chain = m.cells.find((c) => c.offer?.ref === 'get_chain');
    expect(chain?.mode_key).toBe('assisted');
    expect(chain?.surface_key).toBe('scale');
    expect(chain?.offer?.name).toBe('Get Chain');
    // Get Franchised — the franchise umbrella, stacked under Get Chain in
    // the same scale × assisted cell.
    const franchised = m.cells.find((c) => c.offer?.ref === 'get_franchised');
    expect(franchised?.mode_key).toBe('assisted');
    expect(franchised?.surface_key).toBe('scale');
    expect(franchised?.offer?.name).toBe('Get Franchised');
    expect(franchised?.sort_order).toBeGreaterThan(chain?.sort_order ?? 0);
  });

  it('resolves display names and cents prices from the contract fixture', () => {
    const m = buildContractFallback();
    const nearby = m.cells.find((c) => c.tier_key === 'discovery');
    expect(nearby?.offer?.name).toBe('Get Nearby');
    expect(nearby?.offer?.price_cents).toBe(2900);
    const seen = m.cells.find((c) => c.tier_key === 'storefront');
    expect(seen?.offer?.name).toBe('Get Seen');
    expect(seen?.offer?.price_cents).toBe(4900);
    const sales = m.cells.find((c) => c.tier_key === 'omnichannel');
    expect(sales?.offer?.name).toBe('Get Sales');
    expect(sales?.offer?.price_cents).toBe(14900);
    const scale = m.cells.find((c) => c.tier_key === 'professional');
    expect(scale?.offer?.name).toBe('Get Scale');
    expect(scale?.offer?.price_cents).toBe(19900);
    const gateway = m.cells.find((c) => c.tier_key === 'directory_presence');
    expect(gateway?.offer?.price_cents).toBe(0);
    expect(gateway?.offer?.billing).toBe('none');
  });
});

// ─── Publish validation ──────────────────────────────────────────────────

const surfaceRows = [
  { id: 's1', key: 'presence', label: 'P', is_active: true },
  { id: 's2', key: 'products', label: 'Pr', is_active: true },
];
const modeRows = [
  { id: 'm1', key: 'free', label: 'Free', is_operational: true, is_active: true },
  { id: 'm2', key: 'subscription', label: 'Sub', is_operational: true, is_active: true },
  { id: 'm3', key: 'assisted', label: 'Assist', is_operational: false, is_active: true },
];

function cellRow(over: Partial<any> = {}) {
  return {
    id: 'c1',
    surface_id: 's1',
    mode_id: 'm2',
    compatibility: 'compatible',
    tier_key: 'presence',
    feature_key: null,
    cta_label: 'Go',
    cta_href: '/x',
    evidence: [],
    notes: null,
    sort_order: 0,
    ...over,
  };
}

function primeWorkingSet(cells: any[]) {
  mockSurfaces.findMany.mockResolvedValue(surfaceRows);
  mockModes.findMany.mockResolvedValue(modeRows);
  mockCells.findMany.mockResolvedValue(cells);
  mockTiers.findMany.mockResolvedValue([
    { tier_key: 'directory_presence', billing_type: 'none' },
    { tier_key: 'presence', billing_type: 'subscription' },
    { tier_key: 'discovery', billing_type: 'subscription' },
  ]);
  mockFeatures.findMany.mockResolvedValue([
    { feature_key: 'platform_service_logo_design', billing_cycle: 'one_time' },
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTiers.findUnique.mockResolvedValue({
    tier_key: 'presence', display_name: 'Storefront', price_monthly: 29, billing_type: 'subscription',
  });
  mockFeatures.findUnique.mockResolvedValue({
    feature_key: 'platform_service_logo_design', marketing_name: 'Logo', price_cents: 19900, billing_cycle: 'one_time', is_active: true,
  });
  mockReleases.findFirst.mockResolvedValue(null);
  mockTx.decision_matrix_releases.updateMany.mockResolvedValue({ count: 0 });
  mockTx.decision_matrix_releases.create.mockImplementation(async ({ data }: any) => ({ id: 'r1', ...data }));
});

describe('publish', () => {
  it('rejects a compatible cell on a non-operational mode', async () => {
    primeWorkingSet([cellRow({ mode_id: 'm3' })]); // assisted, is_operational=false
    const result = await publish('admin@test', 'test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'non_operational_mode')).toBe(true);
    }
    expect(mockTx.decision_matrix_releases.create).not.toHaveBeenCalled();
  });

  it('rejects a free-mode cell pointing at a paid tier', async () => {
    primeWorkingSet([cellRow({ mode_id: 'm1', tier_key: 'presence' })]); // free × paid tier
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'free_mode_paid_tier')).toBe(true);
    }
  });

  it('rejects one_time-mode cells pointing at recurring features', async () => {
    primeWorkingSet([cellRow({ mode_id: 'm2', tier_key: null, feature_key: 'platform_service_logo_design' })]);
    // subscription mode + one_time feature → mismatch
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'subscription_mode_one_time_feature')).toBe(true);
    }
  });

  it('rejects a compatible cell with neither tier nor feature', async () => {
    primeWorkingSet([cellRow({ tier_key: null })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'missing_offer')).toBe(true);
    }
  });

  it('publishes a clean working set into an immutable snapshot release', async () => {
    primeWorkingSet([cellRow()]);
    const result = await publish('admin@test', 'v1');
    expect(result.ok).toBe(true);
    const createArg = mockTx.decision_matrix_releases.create.mock.calls[0][0];
    expect(createArg.data.status).toBe('published');
    expect(createArg.data.version).toBe(1);
    const snapshot = createArg.data.snapshot as any;
    expect(snapshot.source).toBe('published');
    expect(snapshot.cells).toHaveLength(1);
    expect(snapshot.cells[0].offer).toMatchObject({ kind: 'tier', ref: 'presence', price_cents: 2900 });
    expect(mockAudit.create).toHaveBeenCalled();
  });
});

describe('getPublicMatrix', () => {
  it('serves the published snapshot when a release exists', async () => {
    mockReleases.findFirst.mockResolvedValue({
      snapshot: { version: 3, published_at: 'x', source: 'published', surfaces: [], modes: [], cells: [] },
    });
    const m = await getPublicMatrix();
    expect(m.source).toBe('published');
    expect(m.version).toBe(3);
  });

  it('falls back to the contract matrix when nothing is published', async () => {
    mockReleases.findFirst.mockResolvedValue(null);
    const m = await getPublicMatrix();
    expect(m.source).toBe('contract_fallback');
  });
});
