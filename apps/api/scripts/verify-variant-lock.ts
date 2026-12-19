/**
 * verify-variant-lock.ts — stg check for the operator variant-lock path:
 * package→package capture clones get_found base into a registry-only
 * 'african_goods_store' variant, lifecycle to approved, then dry-run the
 * SAME tenant twice — auto (expect base: the category isn't in
 * CATEGORY_GROUPS) and locked (expect the variant artifact) — proving the
 * lock overrides resolution within the tier.
 *
 * Left non-serving on purpose: approved is enough for resolveCurrent, and
 * the slot shouldn't become the auto-resolve target.
 *
 *   cd apps/api && doppler run --config stg -- pnpm exec tsx scripts/verify-variant-lock.ts
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

const TARGET = 'tid-4nw8jk66'; // La Fuente Supermarket — directory_presence, no ledger rows
const PKG = 'get_found';
const CAT = 'african_goods_store';

async function main() {
  // ── 1. package→package capture: clone serving base into the variant slot ──
  console.log('── 1. capturePackageToDraft: get_found base → (get_found, african_goods_store) ──');
  const { draft, reconcile } = await TemplateRegistryService.capturePackageToDraft({
    sourcePackageKey: PKG,
    packageKey: PKG,
    variant: CAT,
    actor: 'lock-test-author',
  });
  console.log(`draft ${draft.id} → (${draft.package_key}, '${draft.category}') v${draft.version} status=${draft.status}`);
  console.log('reconcile:', JSON.stringify(reconcile));

  // ── 2. lifecycle to approved (four-eyes: different actors) ──
  console.log('\n── 2. submit + approve ──');
  const submitted = await TemplateRegistryService.submit(draft.id, 'lock-test-author');
  console.log(`submit → ${submitted.status}`);
  const approved = await TemplateRegistryService.approve(draft.id, 'lock-test-approver');
  console.log(`approve → ${approved.status} sha=${approved.sha256}`);

  // ── 3. contrast dry-runs on the same tenant ──
  console.log('\n── 3a. dryRun TARGET — no lock (auto-resolve) ──');
  const auto = await TenantPackageTemplateService.dryRun(TARGET, PKG);
  console.log('resolved:', JSON.stringify(auto.resolved));

  console.log('\n── 3b. dryRun TARGET — locked to african_goods_store ──');
  const locked = await TenantPackageTemplateService.dryRun(TARGET, PKG, CAT);
  console.log('resolved:', JSON.stringify(locked.resolved));

  const pass =
    (!auto.resolved.variant || auto.resolved.variant === '') &&
    locked.resolved.variant === CAT;
  console.log(`\n${pass ? 'PASS' : 'FAIL'} — auto resolved ${auto.resolved.packageKey}${auto.resolved.variant ? `.${auto.resolved.variant}` : ' (base)'} v${auto.resolved.version}; locked resolved ${locked.resolved.packageKey}.${locked.resolved.variant} v${locked.resolved.version}`);
  console.log('diff summary (locked):', JSON.stringify({
    grants: locked.diff.capabilities_added.length,
    grants_skipped: locked.diff.capabilities_skipped.length,
    settings: Object.keys(locked.diff.settings_written).length,
    settings_skipped: locked.diff.settings_skipped.length,
    samples: locked.diff.sample_items_inserted,
    tier_changed: locked.diff.tier_changed,
  }));

  console.log(`\nnote: (${PKG}, '${CAT}') v${approved.version} left approved-not-serving — discard/retire via registry if unwanted`);
}

main().finally(() => prisma.$disconnect());
