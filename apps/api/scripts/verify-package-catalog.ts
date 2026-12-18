/**
 * verify-package-catalog.ts — TENANT_PACKAGE_CATALOG_SPEC (431) end-to-end.
 *
 * Exercises the same service methods the cockpit routes call:
 *   listPackageTiers → createPackage → createDraft → validate → autoApply map.
 *
 * usage: doppler run --config <env> -- tsx scripts/verify-package-catalog.ts
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { TemplateValidationService } from '../src/services/TemplateValidationService';
import { resolveExpectedTierForPackage } from '../src/services/TenantPackageTemplateService';

const ACTOR = 'verify-package-catalog';

async function main() {
  // 1. Tier options — ecommerce must be a bindable (inactive_legacy) tier.
  const tiers = await TemplateRegistryService.listPackageTiers();
  const ecommerce = tiers.find((t) => t.tier_key === 'ecommerce');
  console.log('tiers:', tiers.length, 'ecommerce →', JSON.stringify(ecommerce));
  if (!ecommerce) throw new Error('ecommerce missing from tier options');

  // 2. Catalog — seeded rows present?
  const before = await TemplateRegistryService.listPackageCatalog();
  console.log('catalog rows:', before.map((r) => `${r.package_key}→${r.expected_tier_key ?? '∅'}`).join(', '));

  // 3. Create "Get Commerce" bound to ecommerce (idempotent — update if exists).
  let pkg = before.find((r) => r.package_key === 'get_commerce');
  if (pkg) {
    console.log('get_commerce already exists — updating binding');
    pkg = await TemplateRegistryService.updatePackage('get_commerce', {
      displayName: 'Get Commerce',
      expectedTierKey: 'ecommerce',
      actor: ACTOR,
    });
  } else {
    pkg = await TemplateRegistryService.createPackage({
      displayName: 'Get Commerce',
      expectedTierKey: 'ecommerce',
      scope: 'tenant',
      autoApply: false,
      notes: 'catalog e2e — binds inactive_legacy ecommerce',
      actor: ACTOR,
    });
  }
  console.log('package:', JSON.stringify(pkg, null, 2));

  // 4. Negative: mis-declared tier must fail S1.
  const wrong = await TemplateValidationService.validate({
    meta: { package_key: 'get_commerce', version: 1, status: 'draft' },
    tier: { tier_key: 'storefront', trial: false },
    capabilities: { grants: [], module_config: {} },
    settings: {},
    sample_catalog: { source_stamp: 'TEMPLATE_DEMO', items: [] },
  });
  console.log('wrong-tier validation errors:', wrong.errors);
  if (!wrong.errors.some((e) => e.includes('get_commerce') && e.includes('ecommerce'))) {
    throw new Error('S1 did not enforce the catalog binding');
  }

  // 5. Positive: correctly declared tier passes (inactive-tier warning expected).
  const right = await TemplateValidationService.validate({
    meta: { package_key: 'get_commerce', version: 1, status: 'draft' },
    tier: { tier_key: 'ecommerce', trial: false },
    capabilities: { grants: [], module_config: {} },
    settings: {},
    sample_catalog: { source_stamp: 'TEMPLATE_DEMO', items: [] },
  });
  console.log('right-tier validation:', JSON.stringify(right));
  if (right.errors.length) throw new Error(`unexpected errors: ${right.errors.join(' | ')}`);

  // 6. Catalog-aware resolution — resolveExpectedTierForPackage reads the DB row.
  const resolved = await resolveExpectedTierForPackage('get_commerce');
  console.log('resolveExpectedTierForPackage(get_commerce) →', resolved);
  if (resolved !== 'ecommerce') throw new Error(`resolver returned ${resolved}`);

  console.log('\nALL CHECKS PASSED');
}

main().catch((e) => { console.error('FAIL:', e.message); process.exit(1); })
  .finally(() => prisma.$disconnect());
