import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

async function main() {
  const r = await TenantPackageTemplateService.cohortAnalytics();
  console.log(JSON.stringify(r, null, 2));
}
main().catch((e) => { console.error('failed:', e.message); process.exit(1); });
