/**
 * verify-template-lifecycle.ts — registry lifecycle verification
 * (TENANT_PACKAGE_TEMPLATE_PLATFORM_REGISTRY_SPEC)
 *
 * Exercises the full state machine on a throwaway 'lifecycletest' variant
 * slot — never touches real serving pointers:
 *   draft → edit → submit → four-eyes approve rejected → approve →
 *   immutability → publish → dual-read serves it → v2 approve (incumbent
 *   superseded while still serving) → publish → rollback → retire →
 *   discard + a malformed-draft validation leg. Cleans up its rows.
 *
 *   cd apps/api && doppler run --config stg -- npx tsx scripts/verify-template-lifecycle.ts
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';

// Pin strict four-eyes regardless of the env's platform switch / env flag —
// this script always exercises the strict path.
TemplateRegistryService.fourEyesRequiredOverride = true;

const PKG = 'get_found';
const CAT = 'lifecycletest';
const AUTHOR = 'lifecycle-test-author';
const APPROVER = 'lifecycle-test-approver';

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) {
    pass++;
    console.log(`  PASS ${name}${extra ? ` — ${extra}` : ''}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${extra ? ` — ${extra}` : ''}`);
  }
}
async function expectError(name: string, match: RegExp, fn: () => Promise<unknown>) {
  try {
    await fn();
    check(name, false, 'expected error, none thrown');
  } catch (e) {
    check(name, match.test(e instanceof Error ? e.message : String(e)), e instanceof Error ? e.message : String(e));
  }
}

const testContent = (desc: string) => ({
  meta: { package_key: PKG, name: 'Lifecycle test', description: desc },
  tier: null,
  capabilities: { grants: [] },
  settings: {},
  sample_catalog: { items: [] },
});

async function cleanup() {
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_package_template_current WHERE package_key = $1 AND category = $2`, PKG, CAT,
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_package_template_current_history WHERE package_key = $1 AND category = $2`, PKG, CAT,
  );
  await prisma.$executeRawUnsafe(
    `DELETE FROM tenant_package_template_versions WHERE package_key = $1 AND category = $2`, PKG, CAT,
  );
}

async function main() {
  await cleanup(); // clear any residue from a previous run

  // ── v1: create → edit → submit → four-eyes → approve → publish ─────
  console.log('v1 lifecycle:');
  const v1 = await TemplateRegistryService.createDraft({
    packageKey: PKG, category: CAT, content: testContent('v1'), actor: AUTHOR, source: 'authored',
  });
  check('draft created', v1.status === 'draft' && v1.category === CAT, `${v1.id} v${v1.version}`);
  check('author recorded', v1.created_by === AUTHOR);

  const edited = await TemplateRegistryService.updateDraft(v1.id, testContent('v1 edited'), AUTHOR);
  check('draft editable', edited.status === 'draft');

  const validation = await TemplateRegistryService.validateDraft(v1.id);
  check('validate clean', validation.errors.length === 0, validation.errors.join('; '));

  const submitted = await TemplateRegistryService.submit(v1.id, AUTHOR);
  check('submitted → in_review', submitted.status === 'in_review' && submitted.submitted_by === AUTHOR);

  await expectError('four-eyes: author cannot approve', /four_eyes/,
    () => TemplateRegistryService.approve(v1.id, AUTHOR));
  await expectError('immutable once in_review', /not_editable/,
    () => TemplateRegistryService.updateDraft(v1.id, testContent('sneaky edit'), AUTHOR));

  const approved = await TemplateRegistryService.approve(v1.id, APPROVER);
  check('approved by second actor', approved.status === 'approved' && approved.approved_by === APPROVER);
  check('sha256 pinned', /^sha256:[0-9a-f]{64}$/.test(approved.sha256));
  check('content meta stamped', (approved.content as any)?.meta?.approved_by === APPROVER);

  await expectError('reject needs in_review', /cannot reject/,
    () => TemplateRegistryService.reject(v1.id, APPROVER, 'too late'));

  const published = await TemplateRegistryService.publish(v1.id, APPROVER);
  check('published → serving', published.is_current === true);

  const resolved = await TenantPackageTemplateService.resolveCurrent(PKG, CAT);
  check('dual-read serves pointer', resolved.version === approved.version && resolved.sha256 === approved.sha256);

  // ── v2: approve supersedes the still-serving v1; pointer keeps it ──
  console.log('v2 lifecycle:');
  const v2 = await TemplateRegistryService.createDraft({
    packageKey: PKG, category: CAT, content: testContent('v2'), actor: AUTHOR, source: 'authored',
  });
  await TemplateRegistryService.submit(v2.id, AUTHOR);
  await TemplateRegistryService.approve(v2.id, APPROVER);
  const v1AfterV2Approve = await TemplateRegistryService.getVersion(v1.id);
  check('v1 superseded at v2 approve', v1AfterV2Approve?.status === 'superseded');
  const stillServing = await TenantPackageTemplateService.resolveCurrent(PKG, CAT);
  check('pointer still serves superseded v1', stillServing.version === v1.version);

  await TemplateRegistryService.publish(v2.id, APPROVER);
  const servingV2 = await TenantPackageTemplateService.resolveCurrent(PKG, CAT);
  check('publish v2 moves serving', servingV2.version === v2.version);

  // ── rollback / retire / discard ────────────────────────────────────
  console.log('rollback / retire / discard:');
  const rolledBack = await TemplateRegistryService.rollback(PKG, CAT, APPROVER, 'verify rollback');
  check('rollback targets prior served v1', rolledBack.id === v1.id, rolledBack.id);
  const v1AfterRollback = await TemplateRegistryService.getVersion(v1.id);
  check('v1 re-approved by rollback', v1AfterRollback?.status === 'approved');
  const servingAfterRollback = await TenantPackageTemplateService.resolveCurrent(PKG, CAT);
  check('pointer moved back to v1', servingAfterRollback.version === v1.version);

  const retired = await TemplateRegistryService.retire(v2.id, APPROVER);
  check('superseded v2 retired', retired.status === 'retired');
  await expectError('cannot retire serving version', /serving/,
    () => TemplateRegistryService.retire(v1.id, APPROVER));
  await expectError('cannot discard non-draft', /only drafts/,
    () => TemplateRegistryService.discardDraft(v1.id));

  const v3 = await TemplateRegistryService.createDraft({
    packageKey: PKG, category: CAT, content: testContent('v3'), actor: AUTHOR, source: 'authored',
  });
  await TemplateRegistryService.discardDraft(v3.id);
  check('draft discarded', (await TemplateRegistryService.getVersion(v3.id)) === null);

  // ── malformed draft fails validation at submit ─────────────────────
  console.log('validation gate:');
  const bad = await TemplateRegistryService.createDraft({
    packageKey: PKG, category: CAT, actor: AUTHOR, source: 'authored',
    content: { ...testContent('bad'), tier: { tier_key: 'not_a_tier', trial: false } },
  });
  await expectError('malformed draft rejected at submit', /validation_failed/,
    () => TemplateRegistryService.submit(bad.id, AUTHOR));
  await TemplateRegistryService.discardDraft(bad.id);

  await cleanup();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch(async (e) => {
  console.error('failed:', e);
  await cleanup();
  process.exit(1);
});
