/**
 * GET /api/tenants — non-live seed tenants are not locations
 *
 * Seeds are experiments on public data; the backing tenant row only becomes a
 * real location once the seed is live (published/invited/claimed). Draft and
 * suppressed seeds — plus claimed seeds whose org_standing_mode never flipped —
 * must not surface or count as locations on the /tenants Locations list.
 *
 * Platform users: exclusion lives in the findMany `where` (asserted on args).
 * Regular users: user_tenants -> tenants is to-one, so the same exclusion runs
 * as a post-map filter (asserted on the response body).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const { mockState, mockTenantsFindMany, mockUserTenantsFindMany } = vi.hoisted(() => ({
  mockState: { user: null as any },
  mockTenantsFindMany: vi.fn(),
  mockUserTenantsFindMany: vi.fn(),
}));

vi.mock('../prisma', () => ({
  prisma: {
    tenants: { findMany: mockTenantsFindMany },
    user_tenants: { findMany: mockUserTenantsFindMany },
  },
}));

vi.mock('../middleware/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../middleware/auth')>();
  const passthrough = (_req: any, _res: any, next: any) => next();
  return {
    ...actual,
    authenticateToken: (req: any, _res: any, next: any) => {
      req.user = mockState.user;
      next();
    },
    checkTenantAccess: passthrough,
    requirePlatformAdmin: passthrough,
    requireAuth: passthrough,
    requireAdmin: passthrough,
    requireTenantAdmin: passthrough,
    requirePlatformUser: passthrough,
    requireSupportAccess: passthrough,
    optionalAuth: passthrough,
  };
});

vi.mock('../utils/tenant-cache-invalidation', () => ({
  invalidateAllTenantCaches: vi.fn(),
}));

vi.mock('../lib/subdomain', () => ({
  assignSubdomain: vi.fn(),
  checkSubdomainAvailability: vi.fn(),
  clearSubdomain: vi.fn(),
}));

vi.mock('../lib/storefront-url', () => ({
  resolveStorefrontCanonical: vi.fn(),
}));

vi.mock('../services/CustomDomainService', () => ({
  customDomainService: {},
}));

vi.mock('../utils/tenant-agency-signals', () => ({
  resolveTenantAgencySignals: vi.fn().mockResolvedValue(null),
}));

vi.mock('../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import tenantsRouter from '../routes/tenants';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/tenants', tenantsRouter);
  return app;
}

function tenantRow(overrides: Record<string, any> = {}) {
  return {
    id: overrides.id ?? 'tid-x',
    name: overrides.name ?? 'Store',
    organization_id: null,
    subscription_tier: 'directory_presence',
    subscription_status: 'active',
    subscription_ends_at: null,
    trial_ends_at: null,
    grace_ends_at: null,
    manual_subscription_control: false,
    manual_subscription_expires_at: null,
    manual_subscription_reason: null,
    location_status: 'active',
    org_standing_mode: 'independent',
    created_at: new Date('2026-01-01'),
    metadata: {},
    directory_presence_seeds: null,
    organizations_list: null,
    tenant_business_profiles_list: null,
    _count: { inventory_items: 0, user_tenants: 0 },
    ...overrides,
  };
}

describe('GET /api/tenants — seed visibility', () => {
  const app = buildApp();

  beforeEach(() => {
    vi.clearAllMocks();
    mockState.user = { userId: 'u1', role: 'PLATFORM_ADMIN' };
    mockTenantsFindMany.mockResolvedValue([]);
    mockUserTenantsFindMany.mockResolvedValue([]);
  });

  it('platform path hides unclaimed seeds by default', async () => {
    mockTenantsFindMany.mockResolvedValue([
      tenantRow({ id: 'tid-live', org_standing_mode: 'directory_seed',
        directory_presence_seeds: { status: 'published' } }),
      tenantRow({ id: 'tid-normal' }),
    ]);

    const res = await request(app).get('/api/tenants');
    expect(res.status).toBe(200);
    expect(res.body.map((t: any) => t.id)).toEqual(['tid-live', 'tid-normal']);

    // Member surfaces hide every unclaimed seed (org_standing_mode =
    // 'directory_seed' is the unclaimed marker — claim flips it to
    // 'independent'). The seed's home is the seeds cockpit.
    const where = mockTenantsFindMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { org_standing_mode: null },
      { org_standing_mode: { not: 'directory_seed' } },
    ]);
  });

  it('platform path restores the live-seed rule with ?include_unclaimed=1', async () => {
    mockTenantsFindMany.mockResolvedValue([]);

    const res = await request(app).get('/api/tenants?include_unclaimed=1');
    expect(res.status).toBe(200);

    const where = mockTenantsFindMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { directory_presence_seeds: { is: null } },
      { org_standing_mode: { not: 'directory_seed' } },
      { directory_presence_seeds: { is: { status: { in: ['published', 'invited', 'claimed'] } } } },
    ]);
  });

  it('user path keeps real tenants and claimed seeds, drops unclaimed seeds', async () => {
    mockState.user = { userId: 'u1', role: 'TENANT_OWNER' };
    const rows = [
      tenantRow({ id: 'tid-plain' }),
      tenantRow({ id: 'tid-pub', org_standing_mode: 'directory_seed',
        directory_presence_seeds: { status: 'published' } }),
      tenantRow({ id: 'tid-inv', org_standing_mode: 'directory_seed',
        directory_presence_seeds: { status: 'invited' } }),
      tenantRow({ id: 'tid-claimed', org_standing_mode: 'independent',
        directory_presence_seeds: { status: 'claimed' } }),
      tenantRow({ id: 'tid-claimed-sup', org_standing_mode: 'independent',
        directory_presence_seeds: { status: 'suppressed' } }),
      tenantRow({ id: 'tid-draft', org_standing_mode: 'directory_seed',
        directory_presence_seeds: { status: 'draft' } }),
      tenantRow({ id: 'tid-sup', org_standing_mode: 'directory_seed',
        directory_presence_seeds: { status: 'suppressed' } }),
    ];
    mockUserTenantsFindMany.mockResolvedValue(rows.map(tenants => ({ tenants })));

    const res = await request(app).get('/api/tenants');
    expect(res.status).toBe(200);
    // tid-pub, tid-inv, tid-draft, tid-sup are unclaimed seeds
    // (org_standing_mode='directory_seed') — hidden on member surfaces.
    // tid-claimed-sup stays: claim flipped its standing to 'independent',
    // so a real customer tenant is never hidden even if its seed row is
    // later flipped back.
    expect(res.body.map((t: any) => t.id).sort()).toEqual([
      'tid-claimed',
      'tid-claimed-sup',
      'tid-plain',
    ]);
  });
});
