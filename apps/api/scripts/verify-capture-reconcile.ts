/**
 * verify-capture-reconcile.ts — dry-run of the capture reconcile: load a
 * source package's serving/approved artifact, reconcile its grants/module
 * picks/samples against a TARGET package's bound tier, print the report.
 * Writes nothing.
 *
 *   cd apps/api && doppler run --config prd -- \
 *     npx tsx scripts/verify-capture-reconcile.ts <sourcePkg> [sourceCategory] <targetPkg>
 */
import { prisma } from '../src/prisma';
import { TemplateRegistryService } from '../src/services/TemplateRegistryService';
import type { PackageTemplate } from '../src/services/TenantPackageTemplateService';

async function main() {
  const [srcPkg, srcCatOrTarget, maybeTarget] = process.argv.slice(2);
  const hasCat = maybeTarget !== undefined;
  const srcCat = hasCat ? srcCatOrTarget : '';
  const target = (hasCat ? maybeTarget : srcCatOrTarget) ?? '';
  if (!srcPkg || !target) {
    console.error('usage: verify-capture-reconcile.ts <sourcePkg> [sourceCategory] <targetPkg>');
    process.exit(1);
  }

  const rows = await prisma.$queryRawUnsafe<{ version: number; content: unknown; is_current: boolean }[]>(
    `SELECT v.version, v.content, (c.version_id = v.id) AS is_current
       FROM tenant_package_template_versions v
       LEFT JOIN tenant_package_template_current c
         ON c.package_key = v.package_key AND c.category = v.category
      WHERE v.package_key = $1 AND v.category = $2
        AND v.status IN ('approved', 'superseded')
      ORDER BY (c.version_id = v.id) DESC, (v.status = 'approved') DESC, v.version DESC
      LIMIT 1`,
    srcPkg, srcCat,
  );
  const src = rows[0];
  if (!src) {
    console.error(`no servable version of ${srcPkg}/${srcCat}`);
    process.exit(1);
  }
  const content = src.content as PackageTemplate;
  console.log(`source: ${srcPkg}${srcCat ? `/${srcCat}` : ''} v${src.version}${src.is_current ? ' (serving)' : ''}`);
  console.log(`  grants: ${content.capabilities?.grants?.length ?? 0}, module picks: ${Object.keys(content.capabilities?.module_config ?? {}).length}, samples: ${content.sample_catalog?.items?.length ?? 0}`);

  const reconcile = await TemplateRegistryService.reconcileCaptureGrants(target, content);
  console.log(`\nreconciled into ${target}:`);
  console.log(`  kept:            ${reconcile.kept.length} ${JSON.stringify(reconcile.kept)}`);
  console.log(`  dropped in-bag:  ${reconcile.droppedInBag.length} ${JSON.stringify(reconcile.droppedInBag)}`);
  console.log(`  dropped vetoed:  ${reconcile.droppedVetoed.length} ${JSON.stringify(reconcile.droppedVetoed)}`);
  console.log(`  dropped marketed:${reconcile.droppedMarketed.length} ${JSON.stringify(reconcile.droppedMarketed)}`);
  console.log(`  dropped picks:   ${reconcile.droppedPicks.length} ${JSON.stringify(reconcile.droppedPicks)}`);
  console.log(`  trimmed samples: ${reconcile.trimmedSamples}`);
}

main().finally(() => prisma.$disconnect());
