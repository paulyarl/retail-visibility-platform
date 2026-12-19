/**
 * verify-variant-transition.ts — stg check for the re-wrap/transition path:
 *
 *   1. mint get_found.african_goods_store on tid-4nw8jk66 (lineage 1)
 *   2. author a 'bakery' variant whose settings differ on a stamped key
 *   3. dry-run locked bakery → diff.settings_overridden must contain it
 *      (receipt-equal ⇒ template-owned ⇒ transition overwrites)
 *   4. apply bakery → second lineage row (variant, version) — migration 433
 *   5. re-apply bakery → already:true (idempotent per lineage+version)
 *   6. re-apply african_goods_store → already:true (same version)
 *
 *   cd apps/api && doppler run --config stg -- pnpm exec tsx scripts/verify-variant-transition.ts
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

const TARGET = 'tid-4nw8jk66'; // La Fuente Supermarket — directory_presence
const PKG = 'get_found';
const FROM = 'african_goods_store'; // approved on stg (verify-variant-lock)
const TO = 'bakery';

async function ledgerRows() {
  return prisma.$queryRawUnsafe<
    { package_key: string; version: number; variant: string; applied_at: string }[]
  >(
    `SELECT package_key, version, COALESCE(diff->>'variant','') AS variant, applied_at
       FROM tenant_template_applications
      WHERE tenant_id = $1 AND package_key = $2
      ORDER BY applied_at`,
    TARGET, PKG,
  );
}

async function main() {
  // ── 1. mint lineage 1: african_goods_store ────────────────────────────
  console.log('── 1. apply get_found.african_goods_store ──');
  const first = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator', appliedBy: 'transition-test', variant: FROM,
  });
  console.log(`ledger=${first.ledgerId} warnings:`, first.warnings);
  console.log('resolved:', JSON.stringify(first.resolved));
  console.log('settings_written:', Object.keys(first.diff.settings_written));

  // ── 2. author 'bakery' variant differing on a stamped key ────────────
  console.log('\n── 2. capture base → bakery draft, flip one stamped key ──');
  const { draft } = await TemplateRegistryService.capturePackageToDraft({
    sourcePackageKey: PKG, packageKey: PKG, variant: TO, actor: 'transition-author',
  });
  const content = JSON.parse(JSON.stringify(draft.content));
  const settings = (content.settings ?? {}) as Record<string, unknown>;
  const flipKey = Object.keys(settings).find((k) => k in (first.diff.settings_written ?? {}));
  if (!flipKey) {
    console.log(`no shared settings key — bakery settings: ${Object.keys(settings)}; stamped: ${Object.keys(first.diff.settings_written)}`);
    return;
  }
  const cur = settings[flipKey];
  settings[flipKey] = typeof cur === 'boolean' ? !cur
    : typeof cur === 'number' ? cur + 1
    : `${String(cur)}-bakery`;
  console.log(`flipped ${flipKey}: ${JSON.stringify(cur)} → ${JSON.stringify(settings[flipKey])}`);
  const edited = await TemplateRegistryService.updateDraft(draft.id, content, 'transition-author');
  await TemplateRegistryService.submit(edited.id, 'transition-author');
  const approved = await TemplateRegistryService.approve(edited.id, 'transition-approver');
  console.log(`approved (${PKG}, '${TO}') v${approved.version}`);

  // ── 3. dry-run the transition ─────────────────────────────────────────
  console.log('\n── 3. dryRun locked bakery — expect settings_overridden ──');
  const dry = await TenantPackageTemplateService.dryRun(TARGET, PKG, TO);
  console.log('resolved:', JSON.stringify(dry.resolved));
  console.log('overridden:', dry.diff.settings_overridden);
  console.log('written:', dry.diff.settings_written);
  console.log('warnings:', dry.warnings);

  // ── 4. apply the transition → lineage 2 ───────────────────────────────
  console.log('\n── 4. apply bakery ──');
  const second = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator', appliedBy: 'transition-test', variant: TO,
  });
  console.log(`resolved: ${JSON.stringify(second.resolved)} ledger=${second.ledgerId}`);
  console.log('overridden:', second.diff.settings_overridden);

  // ── 5/6. idempotency — same lineage+version stays already ────────────
  console.log('\n── 5. re-apply bakery → expect already ──');
  const again = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator', appliedBy: 'transition-test', variant: TO,
  });
  console.log('already-result:', JSON.stringify(again));

  console.log('\n── 6. re-apply african_goods_store → expect already ──');
  const again2 = await TenantPackageTemplateService.apply(TARGET, PKG, {
    source: 'operator', appliedBy: 'transition-test', variant: FROM,
  });
  console.log('already-result:', JSON.stringify(again2));

  console.log('\n── ledger for tenant ──');
  (await ledgerRows()).forEach((r) =>
    console.log(`${r.package_key}.${r.variant || 'base'} v${r.version} @ ${r.applied_at}`));

  console.log(`\nnote: (${PKG}, '${TO}') v${approved.version} left approved-not-serving`);
}

main().finally(() => prisma.$disconnect());
