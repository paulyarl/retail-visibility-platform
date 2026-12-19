/**
 * verify-shelf-resolution.ts — shelf→variant auto-resolution check:
 * a tenant whose shelf carries a category slug-matching a registry
 * variant slot should auto-resolve that variant with no operator lock.
 *
 *   cd apps/api && doppler run --config stg -- pnpm exec tsx scripts/verify-shelf-resolution.ts
 */
import { prisma } from '../src/prisma';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

const TENANT = 'tid-mrsyk3w6'; // Afro-Caribbean food Market — primary 'African Goods Store'
const PKG = 'get_found';

async function main() {
  const cats = await TenantPackageTemplateService.tenantCategories(TENANT);
  console.log('shelf:', JSON.stringify(cats));

  const dry = await TenantPackageTemplateService.dryRun(TENANT, PKG);
  console.log('auto resolved:', JSON.stringify(dry.resolved));
  console.log(dry.resolved.variant === 'african_goods_store'
    ? 'PASS — shelf slug auto-resolved the variant (no lock)'
    : `expected african_goods_store, got ${dry.resolved.variant ?? 'base'}`);
}

main().finally(() => prisma.$disconnect());
