/**
 * verify-template-dryrun-all.ts — R2 pre-promotion dry-run sweep: run every
 * packaged template against a matching-tier stg tenant. Writes nothing.
 *
 *   cd apps/api && doppler run --config stg -- npx tsx scripts/verify-template-dryrun-all.ts
 */
import { prisma } from '../src/prisma';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';
import * as fs from 'fs';
import * as path from 'path';

const TEMPLATES_DIR = path.resolve(__dirname, '..', '..', '..', 'shared', 'package-templates');

async function pickTenant(tierKey: string | null): Promise<string | null> {
  // Prefer a tenant already near the package's tier (fill-in is the honest
  // path); fall back to any active tenant — tier_change will show in the diff.
  const rows = await prisma.$queryRawUnsafe<{ id: string; name: string; subscription_tier: string }[]>(
    `SELECT id, name, subscription_tier FROM tenants
      WHERE location_status = 'active' ${tierKey ? 'AND subscription_tier = $1' : ''}
      ORDER BY created_at DESC LIMIT 1`,
    ...(tierKey ? [tierKey] : []),
  );
  if (rows[0]) return rows[0].id;
  const any = await prisma.$queryRawUnsafe<{ id: string }[]>(
    `SELECT id FROM tenants WHERE location_status = 'active' ORDER BY created_at DESC LIMIT 1`,
  );
  return any[0]?.id ?? null;
}

async function main() {
  const packages = fs
    .readdirSync(TEMPLATES_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);

  for (const pkg of packages) {
    let template;
    try {
      template = (await TenantPackageTemplateService.resolveCurrent(pkg)).template;
    } catch (e) {
      console.log(`\n=== ${pkg}: RESOLVE FAILED — ${e instanceof Error ? e.message : e}`);
      continue;
    }
    const tenantId = await pickTenant(template.tier?.tier_key ?? null);
    if (!tenantId) {
      console.log(`\n=== ${pkg}: no active tenant found`);
      continue;
    }
    console.log(`\n=== ${pkg} v${template.meta.version} (tier=${template.tier?.tier_key ?? 'none'}) → tenant ${tenantId}`);
    try {
      const r = await TenantPackageTemplateService.dryRun(tenantId, pkg);
      const d = r.diff;
      console.log(
        `  grants +${d.capabilities_added.length} (skipped ${d.capabilities_skipped.length}) | ` +
          `settings +${Object.keys(d.settings_written).length} (kept ${d.settings_skipped.length}) | ` +
          `items +${d.sample_items_inserted} (skipped ${d.sample_items_skipped.length}) | ` +
          `tier ${d.tier_changed ? `${d.tier_changed.from}→${d.tier_changed.to}` : 'unchanged'}`,
      );
      for (const w of r.warnings) console.log(`  warn: ${w}`);
      if (d.capabilities_skipped.length) {
        for (const s of d.capabilities_skipped.slice(0, 5)) {
          console.log(`  skip grant: ${(s as { key?: string; reason?: string }).key} — ${(s as { reason?: string }).reason}`);
        }
      }
      if (d.sample_items_skipped.length) {
        for (const s of d.sample_items_skipped.slice(0, 5)) {
          console.log(`  skip item: ${JSON.stringify((s as { category_path?: string[] }).category_path)} — ${(s as { reason?: string }).reason}`);
        }
      }
    } catch (e) {
      console.log(`  DRY-RUN FAILED — ${e instanceof Error ? e.message : e}`);
    }
  }
  process.exit(0);
}

main().catch((e) => {
  console.error('failed:', e);
  process.exit(1);
});
