/**
 * verify-e2e-variant-capture.ts — stg end-to-end for the new capture/apply
 * layers: golden-tenant capture (module picks + all-settings) → draft →
 * submit → approve → publish → operator variant-lock apply → ledger lineage.
 *
 * Captures into an isolated 'e2ecapture' category slot so the real
 * (get_sales, base) serving pointer is untouched.
 *
 *   cd apps/api && doppler run --config stg -- npx tsx scripts/verify-e2e-variant-capture.ts
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

const DONOR = 'tid-zcp9a56y'; // Hong Phat Food Center — omnichannel
const TARGET = 'tid-042hi7ju'; // African International Market — professional
const PKG = 'get_sales';
const CAT = 'e2ecapture';

function summarize(content: any) {
  const mc = content.capabilities?.module_config ?? {};
  return {
    grants: content.capabilities?.grants ?? [],
    picks: mc,
    pickCount: Object.values(mc).flat().length,
    settingKeys: Object.keys(content.settings ?? {}),
    samples: content.sample_catalog?.items?.length ?? 0,
    tier: content.tier,
    meta: { package_key: content.meta?.package_key, category: content.meta?.category, version: content.meta?.version },
  };
}

async function main() {
  // ── 1. capture donor → draft row in isolated category slot ──
  console.log('── 1. captureToDraft (picks + all-settings on) ──');
  const { draft, reconcile } = await TemplateRegistryService.captureToDraft({
    tenantId: DONOR,
    packageKey: PKG,
    variant: CAT,
    includeSamples: true,
    includeModulePicks: true,
    includeAllSettings: true,
    actor: 'e2e-author',
  });
  console.log(`draft ${draft.id} → (${draft.package_key}, '${draft.category}') v${draft.version} status=${draft.status}`);
  console.log(JSON.stringify(summarize(draft.content), null, 2));
  console.log('reconcile:', JSON.stringify(reconcile));

  // ── 2. lifecycle: submit → approve → publish ──
  console.log('\n── 2. submit + approve + publish ──');
  const submitted = await TemplateRegistryService.submit(draft.id, 'e2e-author');
  console.log(`submit → ${submitted.status}`);
  const approved = await TemplateRegistryService.approve(draft.id, 'e2e-approver');
  console.log(`approve → ${approved.status} sha=${approved.sha256}`);
  const published = await TemplateRegistryService.publish(draft.id, 'e2e-approver');
  console.log(`publish → pointer set for (${published.package_key}, '${published.category}')`);

  // ── 3. dry-run the variant artifact on the target ──
  console.log('\n── 3. dryRun TARGET with variant lock ──');
  const dry = await TenantPackageTemplateService.dryRun(TARGET, PKG, CAT);
  console.log('resolved:', JSON.stringify(dry.resolved));
  console.log('diff:', JSON.stringify(dry.diff, null, 2));

  // ── 4. real applies — base lineage then variant lineage ──
  console.log('\n── 4. apply base (auto-resolve) → then variant lock ──');
  const base = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator',
    appliedBy: 'e2e',
  });
  console.log('base apply resolved:', JSON.stringify(base.resolved), 'ledger:', base.ledgerId);
  console.log('  grants+', base.diff.capabilities_added.length, 'settings+', Object.keys(base.diff.settings_written).length, 'warnings:', base.warnings);
  const variant = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator',
    appliedBy: 'e2e',
    variant: CAT,
  });
  console.log('variant apply resolved:', JSON.stringify(variant.resolved), 'ledger:', variant.ledgerId);
  console.log('  grants+', variant.diff.capabilities_added.length, 'settings+', Object.keys(variant.diff.settings_written).length, 'warnings:', variant.warnings);

  // ── 5. idempotent re-apply of the same variant lineage ──
  const again = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator',
    appliedBy: 'e2e',
    variant: CAT,
  });
  console.log('\nre-apply same lineage → already:', again.warnings);

  // ── 6. donor self-apply dry-run — polite fill check ──
  const donorDry = await TenantPackageTemplateService.dryRun(DONOR, PKG, CAT);
  console.log('\n── 6. donor dryRun (own clone) — expect skips ──');
  console.log('added:', donorDry.diff.capabilities_added.length, 'skipped:', donorDry.diff.capabilities_skipped.length,
    'settings written:', Object.keys(donorDry.diff.settings_written).length, 'settings skipped:', donorDry.diff.settings_skipped.length);

  // ── 7. ledger state for the target ──
  const ledger = await prisma.$queryRawUnsafe<any[]>(
    `SELECT id, package_key, version, diff->>'variant' AS variant, applied_by, applied_at
       FROM tenant_template_applications WHERE tenant_id = $1 ORDER BY applied_at`,
    TARGET,
  );
  console.log('\n── 7. ledger rows for target ──');
  console.log(JSON.stringify(ledger, null, 2));

  console.log(`\nnote: (${PKG}, '${CAT}') approved v${published.version} left serving — clean up via registry SQL if unwanted`);
}

main().finally(() => prisma.$disconnect());
