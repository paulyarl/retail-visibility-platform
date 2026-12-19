/**
 * capture-template-draft.ts — golden-tenant capture (spec §2.3): snapshot a
 * reference tenant's real configuration into a draft template artifact, then
 * the normal promote → publish gate locks it.
 *
 *   cd apps/api && doppler run --config stg -- \
 *     npx tsx scripts/capture-template-draft.ts <tenantId> <packageKey> [--variant <category>] [--no-samples] [--samples 5|10|20|40] [--no-picks] [--declared-settings-only]
 *
 * Writes shared/package-templates/<pkg>/[<variant>/]v<N>.json (N = next free
 * version) and registers it in manifest.json as PENDING with `current` moved
 * to the draft — same state hand-authored drafts land in. After review:
 *
 *   node scripts/promote-package-templates.cjs            # approve + hash-pin
 *   doppler run --config <env> -- node scripts/publish-package-templates.cjs
 */
import { prisma } from '../src/prisma';
import { TenantPackageTemplateService } from '../src/services/TenantPackageTemplateService';
import * as fs from 'fs';
import * as path from 'path';

const TEMPLATES_DIR = path.resolve(__dirname, '..', '..', '..', 'shared', 'package-templates');

interface ManifestEntry {
  current: number;
  versions: Record<string, string>;
  variants?: Record<string, ManifestEntry>;
}

function arg(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const [tenantId, packageKey] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const variant = arg('--variant');
  const includeSamples = !process.argv.includes('--no-samples');
  const sampleCount = Number(arg('--samples'));
  if (!tenantId || !packageKey || arg('--variant') === '' || (arg('--samples') !== undefined && ![5, 10, 20, 40].includes(sampleCount))) {
    console.error('usage: capture-template-draft.ts <tenantId> <packageKey> [--variant <category>] [--no-samples] [--samples 5|10|20|40] [--no-picks] [--declared-settings-only]');
    process.exit(1);
  }

  const draft = await TenantPackageTemplateService.captureAsDraft(tenantId, packageKey!, {
    includeSampleCatalog: includeSamples,
    sampleCount: arg('--samples') !== undefined ? sampleCount : undefined,
    includeModulePicks: !process.argv.includes('--no-picks'),
    includeAllSettings: !process.argv.includes('--declared-settings-only'),
  });

  const manifestPath = path.join(TEMPLATES_DIR, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8')) as {
    packages: Record<string, ManifestEntry>;
    updated_at: string;
  };

  const entry: ManifestEntry = (manifest.packages[packageKey!] ??= { current: 0, versions: {} });
  const slot: ManifestEntry = variant ? ((entry.variants ??= {})[variant] ??= { current: 0, versions: {} }) : entry;

  const nextVersion = Math.max(0, ...Object.keys(slot.versions).map(Number)) + 1;

  const dir = variant ? path.join(TEMPLATES_DIR, packageKey!, variant) : path.join(TEMPLATES_DIR, packageKey!);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `v${nextVersion}.json`);
  if (fs.existsSync(file)) {
    console.error(`${file} already exists — manifest/disk drift, aborting`);
    process.exit(1);
  }

  draft.meta.version = nextVersion;
  if (variant) (draft.meta as Record<string, unknown>).category = variant;

  fs.writeFileSync(file, JSON.stringify(draft, null, 2) + '\n');

  slot.versions[String(nextVersion)] = 'PENDING';
  slot.current = nextVersion;
  manifest.updated_at = new Date().toISOString();
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');

  console.log(`captured ${tenantId} → ${file}`);
  console.log(`  grants: ${draft.capabilities.grants.length}, picks: ${Object.values(draft.capabilities.module_config ?? {}).flat().length} across ${Object.keys(draft.capabilities.module_config ?? {}).length} modules, settings: ${Object.keys(draft.settings).length}, samples: ${draft.sample_catalog?.items.length ?? 0}`);
  console.log(`  manifest: ${variant ? `${packageKey}.${variant}` : packageKey} v${nextVersion} = PENDING (current)`);
  console.log('\nreview the artifact, then: node scripts/promote-package-templates.cjs');
}

main().finally(() => prisma.$disconnect());
