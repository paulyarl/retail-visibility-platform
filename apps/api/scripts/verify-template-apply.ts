/**
 * verify-template-apply.ts — Phase 1 manual S5/S7 verification on stg.
 * Creates a throwaway tenant, applies the template for real, verifies the
 * writes (grants / settings / samples / tier / ledger), runs a second apply
 * (idempotency), then cleans up ALL created rows.
 *
 *   cd apps/api && doppler run --config stg -- npx tsx scripts/verify-template-apply.ts
 */
import { PrismaClient } from '@prisma/client';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';
import { customAlphabet } from 'nanoid';

const prisma = new PrismaClient();
const nanoid = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 8);
const TENANT_ID = `tid-tplsmoke-${nanoid(6)}`;

async function cleanup() {
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_template_applications WHERE tenant_id = $1`, TENANT_ID);
  await prisma.tenant_feature_purchases.deleteMany({ where: { tenant_id: TENANT_ID } });
  await prisma.inventory_items.deleteMany({ where: { tenant_id: TENANT_ID } });
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_directory_entry_settings WHERE tenant_id = $1`, TENANT_ID);
  await prisma.tenants.delete({ where: { id: TENANT_ID } }).catch(() => {});
}

async function main() {
  // Arrange: throwaway directory_presence tenant (claimed-seed shape)
  await prisma.tenants.create({
    data: {
      id: TENANT_ID,
      name: 'TEMPLATE SMOKE THROWAWAY',
      slug: `tpl-smoke-${nanoid(6)}`,
      subscription_tier: 'directory_presence',
      subscription_status: 'active',
      location_status: 'active',
    },
  });
  console.log('created throwaway tenant', TENANT_ID);

  // Act 1: real apply (Path C operator semantics)
  const r1 = await TenantPackageTemplateService.apply(TENANT_ID, 'get_nearby', {
    source: 'operator',
    appliedBy: 'smoke-script',
  });
  console.log('apply #1 diff:', JSON.stringify(r1.diff));

  // Verify: grants
  const grants = await prisma.tenant_feature_purchases.findMany({
    where: { tenant_id: TENANT_ID },
    select: { feature_key: true, source: true, status: true },
  });
  console.log('grants:', grants);

  // Verify: settings row + metadata
  const des = await prisma.$queryRawUnsafe<any[]>(
    `SELECT directory_entry_layout FROM tenant_directory_entry_settings WHERE tenant_id = $1`, TENANT_ID);
  const t = await prisma.tenants.findUnique({ where: { id: TENANT_ID },
    select: { subscription_tier: true, subscription_status: true, trial_ends_at: true, metadata: true } });
  console.log('settings row:', des, '| tier:', t?.subscription_tier, t?.subscription_status,
    '| metadata:', JSON.stringify(t?.metadata));

  // Verify: samples — TEMPLATE_DEMO stamp, no POS mapping
  const samples = await prisma.inventory_items.findMany({
    where: { tenant_id: TENANT_ID, source: 'TEMPLATE_DEMO' },
    select: { id: true, name: true, sku: true, source: true, track_inventory: true, availability: true },
  });
  console.log(`samples: ${samples.length}`, samples.map((s) => s.sku));
  const mappings = await prisma.clover_item_mappings_list.findMany({
    where: { rvp_item_id: { in: samples.map((s) => s.id) } },
  });
  console.log('POS mappings for samples:', mappings.length, '(expect 0)');

  // Verify: ledger
  const ledger = await prisma.$queryRawUnsafe<any[]>(
    `SELECT id, package_key, version, source, applied_by FROM tenant_template_applications WHERE tenant_id = $1`, TENANT_ID);
  console.log('ledger:', ledger);

  // Act 2: idempotency
  const r2 = await TenantPackageTemplateService.apply(TENANT_ID, 'get_nearby', {
    source: 'operator',
    appliedBy: 'smoke-script',
  });
  const grants2 = await prisma.tenant_feature_purchases.count({ where: { tenant_id: TENANT_ID } });
  const samples2 = await prisma.inventory_items.count({ where: { tenant_id: TENANT_ID } });
  console.log('apply #2 → ledgerId:', r2.ledgerId, '| grants:', grants2, '| samples:', samples2,
    '| warnings:', r2.warnings);

  // Act 3: replace sample catalog
  const del = await TenantPackageTemplateService.replaceSampleCatalog(TENANT_ID);
  console.log('replaceSampleCatalog deleted:', del.deleted);

  await cleanup();
  console.log('cleanup complete — no residue');
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('FAILED:', e);
  await cleanup();
  await prisma.$disconnect();
  process.exit(1);
});
