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
  mockReleases, mockAudit, mockTx, mockRaw,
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
  mockRaw: vi.fn(),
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
    $queryRawUnsafe: mockRaw,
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
  { id: 'm3', key: 'pilot', label: 'Pilot', is_operational: false, is_active: true },
  { id: 'm4', key: 'one_time', label: 'Once', is_operational: true, is_active: true },
  { id: 'm5', key: 'assisted', label: 'Assist', is_operational: true, is_active: true },
];

function cellRow(over: Partial<any> = {}) {
  return {
    id: 'c1',
    surface_id: 's1',
    mode_id: 'm2',
    slot: 0,
    compatibility: 'compatible',
    package_key: null,
    tier_key: 'discovery',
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
    { tier_key: 'storefront', billing_type: 'subscription' },
    { tier_key: 'organization', billing_type: 'subscription' },
  ]);
  mockFeatures.findMany.mockResolvedValue([
    { feature_key: 'platform_service_logo_design', billing_cycle: 'one_time' },
  ]);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRaw.mockResolvedValue([]); // package catalog read (TenantPackageTemplateService)
  mockTiers.findUnique.mockResolvedValue({
    tier_key: 'discovery', display_name: 'Get Nearby', price_monthly: 29, billing_type: 'subscription',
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
    primeWorkingSet([cellRow({ mode_id: 'm3' })]); // pilot mode, is_operational=false
    const result = await publish('admin@test', 'test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'non_operational_mode')).toBe(true);
    }
    expect(mockTx.decision_matrix_releases.create).not.toHaveBeenCalled();
  });

  it('rejects a free-mode cell pointing at a paid tier', async () => {
    primeWorkingSet([cellRow({ mode_id: 'm1', tier_key: 'discovery' })]); // free × paid tier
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
    expect(snapshot.cells[0].offer).toMatchObject({ kind: 'tier', ref: 'discovery', price_cents: 2900 });
    expect(mockAudit.create).toHaveBeenCalled();
  });
});

// ─── Slice 6.7 — package binding + inactive-tier gate ─────────────────────

describe('publish — package-aware gates', () => {
  it('rejects a compatible cell bound to an inactive-legacy tier', async () => {
    primeWorkingSet([cellRow({ tier_key: 'presence' })]); // demoted 2026-12-11
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'inactive_tier')).toBe(true);
    }
    expect(mockTx.decision_matrix_releases.create).not.toHaveBeenCalled();
  });

  it('rejects a subscription-mode cell on a sales-assisted tier', async () => {
    primeWorkingSet([cellRow({ tier_key: 'organization' })]); // Talk-to-us only
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'sales_assisted_tier')).toBe(true);
    }
  });

  it('rejects a one-time-mode cell pointing at a tier', async () => {
    primeWorkingSet([cellRow({ mode_id: 'm4', tier_key: 'discovery' })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'one_time_mode_tier')).toBe(true);
    }
  });

  it('rejects an unknown package_key', async () => {
    primeWorkingSet([cellRow({ package_key: 'bogus_pkg' })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'unknown_package')).toBe(true);
    }
  });

  it('rejects a declared tier that disagrees with the package binding', async () => {
    mockRaw.mockResolvedValue([
      { package_key: 'get_seen', display_name: 'Get Seen', expected_tier_key: 'storefront', scope: 'tenant', public_key: 'seen', auto_apply: true, notes: null, created_by: null },
    ]);
    primeWorkingSet([cellRow({ package_key: 'get_seen', tier_key: 'discovery' })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'package_tier_mismatch')).toBe(true);
    }
  });

  it('rejects an org-scope package outside the assisted mode', async () => {
    primeWorkingSet([cellRow({ package_key: 'get_franchised', tier_key: null })]); // subscription mode
    const result = await publish('admin@test');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.some((i) => i.code === 'org_package_mode')).toBe(true);
    }
  });

  it('publishes a package-bound cell — tier offer resolved through the catalog, CTA derived from public_key', async () => {
    mockRaw.mockResolvedValue([
      { package_key: 'get_seen', display_name: 'Get Seen', expected_tier_key: 'storefront', scope: 'tenant', public_key: 'seen', auto_apply: true, notes: null, created_by: null },
    ]);
    mockTiers.findUnique.mockResolvedValue({
      tier_key: 'storefront', display_name: 'Get Seen', price_monthly: 49, billing_type: 'subscription',
    });
    primeWorkingSet([cellRow({ package_key: 'get_seen', tier_key: 'storefront', cta_href: null })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(true);
    const snapshot = mockTx.decision_matrix_releases.create.mock.calls[0][0].data.snapshot as any;
    expect(snapshot.cells[0].offer).toMatchObject({ kind: 'tier', ref: 'storefront', name: 'Get Seen', price_cents: 4900 });
    expect(snapshot.cells[0].cta_href).toBe('/auth/signup?package=seen');
  });

  it('publishes an org-scope tier-null package as a price-free package offer with the Talk-to-us CTA', async () => {
    mockRaw.mockResolvedValue([
      { package_key: 'get_chain', display_name: 'Get Chain', expected_tier_key: null, scope: 'organization', public_key: null, auto_apply: false, notes: null, created_by: null },
    ]);
    primeWorkingSet([cellRow({ mode_id: 'm5', package_key: 'get_chain', tier_key: null, cta_label: 'Talk to us', cta_href: null })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(true);
    const snapshot = mockTx.decision_matrix_releases.create.mock.calls[0][0].data.snapshot as any;
    expect(snapshot.cells[0].offer).toMatchObject({ kind: 'package', ref: 'get_chain', name: 'Get Chain', price_cents: null });
    expect(snapshot.cells[0].cta_href).toBe('/contact?topic=sales');
  });

  it('keeps an org-scope package a sales-assisted package offer even when it binds an org tier', async () => {
    // get_franchised's expected_tier_key asserts the ORGANIZATION's tier —
    // it is not a sellable price, so the offer must not resolve to the tier.
    mockRaw.mockResolvedValue([
      { package_key: 'get_franchised', display_name: 'Get Franchised', expected_tier_key: 'organization', scope: 'organization', public_key: null, auto_apply: false, notes: null, created_by: null },
    ]);
    primeWorkingSet([cellRow({ mode_id: 'm5', package_key: 'get_franchised', tier_key: 'organization', cta_label: 'Talk to us', cta_href: '/contact?topic=sales' })]);
    const result = await publish('admin@test');
    expect(result.ok).toBe(true);
    const snapshot = mockTx.decision_matrix_releases.create.mock.calls[0][0].data.snapshot as any;
    expect(snapshot.cells[0].offer).toMatchObject({ kind: 'package', ref: 'get_franchised', name: 'Get Franchised', price_cents: null });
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
