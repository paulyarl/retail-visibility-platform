/**
 * verify-template-dryrun.ts — Phase 1 manual verification (TENANT_PACKAGE_TEMPLATE_SPEC)
 * Resolve + dry-run a package template against a real tenant. No writes.
 *
 *   cd apps/api && doppler run --config stg -- npx tsx scripts/verify-template-dryrun.ts <tenantId> [packageKey]
 */
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

async function main() {
  const [tenantId, packageKey = 'get_nearby'] = process.argv.slice(2);
  if (!tenantId) {
    console.error('usage: verify-template-dryrun.ts <tenantId> [packageKey]');
    process.exit(1);
  }

  const r = await TenantPackageTemplateService.resolveCurrent(packageKey);
  console.log(
    `resolved: ${r.packageKey} v${r.version} tier=${r.template.tier.tier_key} ` +
      `trial=${r.template.tier.trial} grants=${r.template.capabilities.grants.length} ` +
      `items=${r.template.sample_catalog?.items?.length ?? 0}`,
  );

  const result = await TenantPackageTemplateService.dryRun(tenantId, packageKey);
  console.log('diff:', JSON.stringify(result.diff, null, 2));
  console.log('warnings:', result.warnings);
  console.log('hasApplied:', await TenantPackageTemplateService.hasApplied(tenantId, packageKey));
  process.exit(0);
}

main().catch((e) => {
  console.error('failed:', e);
  process.exit(1);
});
