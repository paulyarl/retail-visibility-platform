/**
 * package-templates.e2e.test.ts — TENANT_PACKAGE_TEMPLATE_SPEC §5 E2E rings.
 *
 * R1/R2 suite — runs only when TEMPLATE_E2E is set and the env points at a
 * real DB (doppler): creates throwaway tenants, applies templates for real,
 * asserts the writes, and cleans up every row it creates.
 *
 *   cd apps/api && TEMPLATE_E2E=1 npx vitest run src/services/__tests__/package-templates.e2e.test.ts
 *   (under doppler: doppler run --config stg -- env TEMPLATE_E2E=1 npx vitest run …)
 *
 * CI default: fully skipped — no DB assumption.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { customAlphabet } from 'nanoid';
import { prisma } from '../../prisma';
import { TenantPackageTemplateService } from '../TenantPackageTemplateService';

const E2E = !!process.env.TEMPLATE_E2E;
const describeIf = E2E ? describe : describe.skip;

const nanoid = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 8);
const TENANT_A = `tpl-e2e-a-${nanoid(6)}`; // clean apply subject
const TENANT_B = `tpl-e2e-b-${nanoid(6)}`; // pre-seeded fill-in subject

async function createTenant(id: string) {
  await prisma.tenants.create({
    data: {
      id,
      name: `TEMPLATE E2E ${id}`,
      slug: `tpl-e2e-${nanoid(6)}`,
      subscription_tier: 'directory_presence',
      subscription_status: 'active',
      location_status: 'active',
    },
  });
}

async function destroyTenant(id: string) {
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_template_applications WHERE tenant_id = $1`, id);
  await prisma.tenant_feature_purchases.deleteMany({ where: { tenant_id: id } });
  await prisma.inventory_items.deleteMany({ where: { tenant_id: id } });
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_directory_entry_settings WHERE tenant_id = $1`,
    id,
  );
  await prisma.directory_listings_list.deleteMany({ where: { tenant_id: id } }).catch(() => {});
  await prisma.tenants.delete({ where: { id } }).catch(() => {});
}

describeIf('package-template E2E (R1/R2 — TEMPLATE_E2E gated)', () => {
  beforeAll(async () => {
    await createTenant(TENANT_A);
    await createTenant(TENANT_B);
  }, 30_000);

  afterAll(async () => {
    await destroyTenant(TENANT_A);
    await destroyTenant(TENANT_B);
    await prisma.$disconnect();
  }, 30_000);

  describe('S5 — Application E2E (throwaway tenant)', () => {
    let applyResult: Awaited<ReturnType<typeof TenantPackageTemplateService.apply>>;

    it('apply(get_nearby) returns a populated diff + ledger row', { timeout: 60_000 }, async () => {
      applyResult = await TenantPackageTemplateService.apply(TENANT_A, 'get_nearby', {
        source: 'operator',
        appliedBy: 'e2e-suite',
      });
      expect(applyResult.ledgerId).toBeTruthy();
      expect(applyResult.diff.capabilities_added.length).toBeGreaterThan(0);
      expect(applyResult.diff.sample_items_inserted).toBeGreaterThan(0);
      expect(applyResult.diff.tier_changed).toEqual({
        from: 'directory_presence',
        to: 'trial_discovery',
      });
      const ledger = await prisma.$queryRawUnsafe<
        { source: string; applied_by: string }[]
      >(
        `SELECT source, applied_by FROM tenant_template_applications
          WHERE tenant_id = $1 AND package_key = 'get_nearby' LIMIT 1`,
        TENANT_A,
      );
      expect(ledger[0]?.source).toBe('operator');
      expect(ledger[0]?.applied_by).toBe('e2e-suite');
    });

    it('grants land in tenant_feature_purchases with source=template', async () => {
      const grants = await prisma.tenant_feature_purchases.findMany({
        where: { tenant_id: TENANT_A, source: 'template' },
      });
      const keys = grants.map((g) => g.feature_key);
      for (const key of applyResult.diff.capabilities_added) {
        expect(keys).toContain(key);
      }
      // evidence/revenue separation — no template grant may look like bsaas
      expect(grants.every((g) => g.source === 'template')).toBe(true);
    });

    it('settings + sample items land; tier flips to trial_discovery', async () => {
      const des = await prisma.$queryRawUnsafe<
        { directory_entry_layout: string }[]
      >(
        `SELECT directory_entry_layout FROM tenant_directory_entry_settings WHERE tenant_id = $1`,
        TENANT_A,
      );
      expect(des.length).toBe(1);

      const items = await prisma.inventory_items.findMany({
        where: { tenant_id: TENANT_A, source: 'TEMPLATE_DEMO' },
      });
      expect(items.length).toBe(applyResult.diff.sample_items_inserted);
      for (const i of items) {
        expect(i.track_inventory).toBe(false);
        expect(i.availability).toBe('in_stock');
      }

      const t = await prisma.tenants.findUnique({
        where: { id: TENANT_A },
        select: { subscription_tier: true, trial_ends_at: true },
      });
      expect(t?.subscription_tier).toBe('trial_discovery');
      expect(t?.trial_ends_at).toBeTruthy();
    });
  });

  describe('S6 — Fill-in Safety', () => {
    it('second apply is a no-op: same ledgerId, no duplicate rows', async () => {
      const before = {
        grants: await prisma.tenant_feature_purchases.count({
          where: { tenant_id: TENANT_A },
        }),
        items: await prisma.inventory_items.count({
          where: { tenant_id: TENANT_A },
        }),
      };
      const r2 = await TenantPackageTemplateService.apply(TENANT_A, 'get_nearby', {
        source: 'operator',
        appliedBy: 'e2e-suite',
      });
      expect(r2.warnings.some((w) => w.includes('already'))).toBe(true);
      expect(
        await prisma.tenant_feature_purchases.count({ where: { tenant_id: TENANT_A } }),
      ).toBe(before.grants);
      expect(
        await prisma.inventory_items.count({ where: { tenant_id: TENANT_A } }),
      ).toBe(before.items);
      const ledgerCount = await prisma.$queryRawUnsafe<{ c: bigint }[]>(
        `SELECT count(*)::int AS c FROM tenant_template_applications
          WHERE tenant_id = $1 AND package_key = 'get_nearby'`,
        TENANT_A,
      );
      expect(Number(ledgerCount[0]?.c)).toBe(1);
    });

    it('tenant-customized settings survive apply (fill-in, never overwrite)', async () => {
      // Pre-seed B with a tenant-chosen layout — apply must keep it.
      await prisma.$executeRawUnsafe(
        `INSERT INTO tenant_directory_entry_settings (tenant_id, directory_entry_layout)
         VALUES ($1, 'immersive') ON CONFLICT (tenant_id)
         DO UPDATE SET directory_entry_layout = 'immersive'`,
        TENANT_B,
      );
      await TenantPackageTemplateService.apply(TENANT_B, 'get_nearby', {
        source: 'operator',
        appliedBy: 'e2e-suite',
      });
      const des = await prisma.$queryRawUnsafe<
        { directory_entry_layout: string }[]
      >(
        `SELECT directory_entry_layout FROM tenant_directory_entry_settings WHERE tenant_id = $1`,
        TENANT_B,
      );
      expect(des[0]?.directory_entry_layout).toBe('immersive');
    });

    it('a real item in a sample category skips only that category', async () => {
      const template = (await TenantPackageTemplateService.resolveCurrent('get_nearby')).template;
      const firstCategory = template.sample_catalog!.items[0].category_path[0];
      // B already applied (previous test) — delete its samples, add a real
      // item in the first sample category, re-apply after clearing ledger.
      await prisma.inventory_items.deleteMany({
        where: { tenant_id: TENANT_B, source: 'TEMPLATE_DEMO' },
      });
      await prisma.$executeRawUnsafe(
        `DELETE FROM tenant_template_applications
          WHERE tenant_id = $1 AND package_key = 'get_nearby'`,
        TENANT_B,
      );
      await prisma.inventory_items.create({
        data: {
          id: `itm-e2e-${nanoid(10)}`,
          tenant_id: TENANT_B,
          sku: `e2e-real-${nanoid(6)}`,
          name: 'REAL ITEM OCCUPANT',
          title: 'REAL ITEM OCCUPANT',
          brand: 'E2E',
          price: 1,
          price_cents: 100,
          currency: 'USD',
          category_path: [firstCategory],
          source: 'MANUAL',
          availability: 'in_stock',
          track_inventory: false,
          stock: 0,
          updated_at: new Date(),
        },
      });
      const r = await TenantPackageTemplateService.apply(TENANT_B, 'get_nearby', {
        source: 'operator',
        appliedBy: 'e2e-suite',
      });
      expect(r.diff.sample_items_skipped.length).toBeGreaterThan(0);
      const skippedPaths = r.diff.sample_items_skipped.flatMap((s) => s.category_path);
      expect(skippedPaths).toContain(firstCategory);
      expect(r.diff.sample_items_inserted).toBeLessThan(
        template.sample_catalog!.items.length,
      );
    });
  });

  describe('S7 — Sample Isolation', () => {
    it('sample items have no POS mapping rows', async () => {
      const samples = await prisma.inventory_items.findMany({
        where: { tenant_id: TENANT_B, source: 'TEMPLATE_DEMO' },
        select: { id: true },
      });
      const ids = samples.map((s) => s.id);
      if (ids.length === 0) return;
      const mapped = await prisma.clover_item_mappings_list.count({
        where: { rvp_item_id: { in: ids } },
      });
      expect(mapped).toBe(0);
    });

    it('replaceSampleCatalog deletes only TEMPLATE_DEMO rows', async () => {
      const realBefore = await prisma.inventory_items.count({
        where: { tenant_id: TENANT_B, source: { not: 'TEMPLATE_DEMO' } },
      });
      const { deleted } = await TenantPackageTemplateService.replaceSampleCatalog(TENANT_B);
      expect(deleted).toBeGreaterThan(0);
      expect(
        await prisma.inventory_items.count({
          where: { tenant_id: TENANT_B, source: 'TEMPLATE_DEMO' },
        }),
      ).toBe(0);
      expect(
        await prisma.inventory_items.count({
          where: { tenant_id: TENANT_B, source: { not: 'TEMPLATE_DEMO' } },
        }),
      ).toBe(realBefore);
    });
  });

  describe('S10 — captureAsDraft (golden-tenant leg)', () => {
    it('capture produces a draft-shaped template that dry-runs', { timeout: 60_000 }, async () => {
      const draft = await TenantPackageTemplateService.captureAsDraft(TENANT_A, 'get_nearby');
      expect(draft.meta.package_key).toBe('get_nearby');
      expect(draft.meta.status).toBe('draft');
      // Billing-coupled keys are stripped — nothing bsaas-shaped in grants
      for (const g of draft.capabilities.grants) {
        expect(g).not.toMatch(/^bsaas_/);
      }
      // The captured artifact is apply-eligible content-wise (dry-run shape)
      expect(draft.sample_catalog).toBeTruthy();
    });
  });

  describe('S10 — claim-pipeline leg (golden round-trip)', () => {
    it('rung selection at claim lands golden config on the claimed tenant', { timeout: 60_000 }, async () => {
      // Replicates src/routes/tenant/trial-setup.ts verbatim: a claimed
      // directory_presence tenant picks Get Nearby → tier flips to
      // trial_discovery → post-commit autoApply fires. The upgrade route's
      // paid path substitutes subscribe(), but the template motion is the
      // same hook; this asserts the claim-time contract end-to-end.
      const id = `tpl-e2e-c-${nanoid(6)}`;
      await createTenant(id);
      const template = (await TenantPackageTemplateService.resolveCurrent('get_nearby')).template;
      try {
        const trialEndsAt = new Date(Date.now() + 14 * 24 * 3600 * 1000);
        await prisma.tenants.update({
          where: { id },
          data: {
            subscription_tier: 'trial_discovery',
            subscription_status: 'trial',
            trial_ends_at: trialEndsAt,
            updated_at: new Date(),
          },
        });
        await TenantPackageTemplateService.autoApply(
          id, 'directory_presence', 'trial_discovery', 'rung_selection',
        );

        // Golden config resolved: every grant, setting, and sample the
        // template declares is present on the claimed tenant.
        const grants = await prisma.tenant_feature_purchases.findMany({
          where: { tenant_id: id, source: 'template' },
        });
        const grantKeys = new Set(grants.map((g) => g.feature_key));
        for (const key of template.capabilities?.grants ?? []) {
          expect(grantKeys.has(key), `grant '${key}' missing post-claim`).toBe(true);
        }
        for (const [mod, picks] of Object.entries<string | string[]>(
          template.capabilities?.module_config ?? {},
        )) {
          void mod;
          for (const pick of [picks].flat()) {
            expect(grantKeys.has(pick), `module pick '${pick}' missing`).toBe(true);
          }
        }

        // Settings are "<table>.<column>" targets — verify each column
        // holds the template's value post-apply.
        for (const [key, value] of Object.entries(template.settings ?? {})) {
          const dot = key.indexOf('.');
          const table = key.slice(0, dot);
          const column = key.slice(dot + 1);
          if (table === 'metadata') {
            const t = await prisma.tenants.findUnique({
              where: { id },
              select: { metadata: true },
            });
            expect(
              (t?.metadata as Record<string, unknown>)?.[column],
              `metadata.${column} missing`,
            ).toEqual(value);
          } else {
            const rows = await prisma.$queryRawUnsafe<{ v: unknown }[]>(
              `SELECT "${column}" AS v FROM ${table} WHERE tenant_id = $1`,
              id,
            );
            const got = rows[0]?.v;
            // Scalars are stored as-is; objects are stored JSON-encoded.
            const expected =
              typeof value === 'object' ? JSON.stringify(value) : value;
            const normalized =
              typeof got === 'object' && got !== null
                ? JSON.stringify(got)
                : got;
            expect(normalized, `setting '${key}' missing or wrong`).toEqual(
              expected,
            );
          }
        }

        const items = await prisma.inventory_items.findMany({
          where: { tenant_id: id, source: 'TEMPLATE_DEMO' },
        });
        expect(items.length).toBe(template.sample_catalog?.items?.length ?? 0);

        // Ledger attribution: rung selection, not subscription_activation.
        const ledger = await prisma.$queryRawUnsafe<
          { package_key: string; source: string }[]
        >(
          `SELECT package_key, source FROM tenant_template_applications WHERE tenant_id = $1`,
          id,
        );
        expect(ledger).toHaveLength(1);
        expect(ledger[0].source).toBe('rung_selection');
        expect(await TenantPackageTemplateService.hasApplied(id, 'get_nearby')).toBe(true);
      } finally {
        await destroyTenant(id);
      }
    });
  });

  describe('capture tier guard', () => {
    it('refuses to capture get_nearby from a free directory_presence tenant', { timeout: 60_000 }, async () => {
      const id = `tpl-e2e-f-${nanoid(6)}`;
      await createTenant(id);
      try {
        await expect(
          TenantPackageTemplateService.captureAsDraft(id, 'get_nearby'),
        ).rejects.toThrow(/targets tier 'discovery'/);
      } finally {
        await destroyTenant(id);
      }
    });
  });

  describe('talk_to_us — sales-assisted organization/enterprise package', () => {
    it('refuses non-organization/enterprise tenants', { timeout: 60_000 }, async () => {
      const id = `tpl-e2e-g-${nanoid(6)}`;
      await createTenant(id);
      try {
        await expect(
          TenantPackageTemplateService.apply(id, 'talk_to_us', { source: 'operator' }),
        ).rejects.toThrow(/organization\/enterprise/);
      } finally {
        await destroyTenant(id);
      }
    });

    it('applies to an enterprise tenant: full module picks + settings, no tier change', { timeout: 60_000 }, async () => {
      const id = `tpl-e2e-h-${nanoid(6)}`;
      await prisma.tenants.create({
        data: {
          id,
          name: `TEMPLATE E2E ${id}`,
          slug: `tpl-e2e-${nanoid(6)}`,
          subscription_tier: 'enterprise',
          subscription_status: 'active',
          location_status: 'active',
        },
      });
      try {
        const result = await TenantPackageTemplateService.apply(id, 'talk_to_us', {
          source: 'operator',
          appliedBy: 'e2e-suite',
        });
        expect(result.ledgerId).toBeTruthy();
        expect(result.diff.tier_changed).toBeNull();
        expect(result.diff.capabilities_added.length).toBeGreaterThan(0);
        expect(result.diff.sample_items_inserted).toBe(0);

        const des = await prisma.$queryRawUnsafe<{ directory_entry_layout: string }[]>(
          `SELECT directory_entry_layout FROM tenant_directory_entry_settings WHERE tenant_id = $1`,
          id,
        );
        expect(des[0]?.directory_entry_layout).toBe('editorial');

        const grants = await prisma.tenant_feature_purchases.findMany({
          where: { tenant_id: id, source: 'template' },
        });
        expect(grants.length).toBe(result.diff.capabilities_added.length);

        const ledger = await prisma.$queryRawUnsafe<{ package_key: string; version: number; source: string }[]>(
          `SELECT package_key, version, source FROM tenant_template_applications WHERE tenant_id = $1`,
          id,
        );
        expect(ledger).toHaveLength(1);
        expect(ledger[0]).toMatchObject({ package_key: 'talk_to_us', version: 1, source: 'operator' });
      } finally {
        await destroyTenant(id);
      }
    });
  });

  describe('§7.3 — category-variant resolution', () => {
    it('services-category tenant gets the services sample catalog', { timeout: 60_000 }, async () => {
      const id = `tpl-e2e-d-${nanoid(6)}`;
      await createTenant(id);
      try {
        // A listing whose primary_category maps to the 'services' group —
        // apply must resolve get_nearby/services in place of the base.
        await prisma.directory_listings_list.create({
          data: {
            id: `lst-e2e-${nanoid(8)}`,
            tenant_id: id,
            business_name: `E2E Salon ${id}`,
            primary_category: 'Hair Salon',
            secondary_categories: [],
            updated_at: new Date(),
          },
        });

        const result = await TenantPackageTemplateService.apply(id, 'get_nearby', {
          source: 'operator',
        });

        // The services variant ships 8 service-shaped items, zero retail ones.
        const items = await prisma.inventory_items.findMany({
          where: { tenant_id: id, source: 'TEMPLATE_DEMO' },
          select: { name: true, category_path: true },
        });
        expect(items.length).toBe(8);
        expect(items.some((i) => i.name === 'Signature Haircut')).toBe(true);
        expect(items.every((i) => i.category_path[0] === 'services')).toBe(true);

        // Ledger records the variant inside the stored diff.
        const ledger = await prisma.$queryRawUnsafe<{ diff: any }[]>(
          `SELECT diff FROM tenant_template_applications WHERE tenant_id = $1`,
          id,
        );
        expect(ledger[0].diff.variant).toBe('services');
        void result;
      } finally {
        await destroyTenant(id);
      }
    });

    it('uncategorized tenant falls back to the base template', { timeout: 60_000 }, async () => {
      const id = `tpl-e2e-e-${nanoid(6)}`;
      await createTenant(id);
      try {
        // No listing row → no category → base get_nearby resolves.
        const result = await TenantPackageTemplateService.apply(id, 'get_nearby', {
          source: 'operator',
        });
        const items = await prisma.inventory_items.findMany({
          where: { tenant_id: id, source: 'TEMPLATE_DEMO' },
          select: { name: true, category_path: true },
        });
        expect(items.length).toBe(8);
        expect(items.every((i) => i.category_path[0] !== 'services')).toBe(true);
        const ledger = await prisma.$queryRawUnsafe<{ diff: any }[]>(
          `SELECT diff FROM tenant_template_applications WHERE tenant_id = $1`,
          id,
        );
        expect(ledger[0].diff.variant).toBeUndefined();
        void result;
      } finally {
        await destroyTenant(id);
      }
    });
  });
});
