#!/usr/bin/env node
/**
 * publish-package-templates.cjs — materialize approved repo artifacts into
 * the DB witness tables (TENANT_PACKAGE_TEMPLATE_SPEC §4.1).
 *
 * Purpose is ledger integrity + reporting — runtime resolution reads the
 * bundled manifest, not these tables. Idempotent: insert-if-absent keyed on
 * (package_key, version); rows are immutable by construction.
 *
 * Usage:
 *   cd apps/api && doppler run --config <env> -- node scripts/publish-package-templates.cjs
 */
const { PrismaClient } = require('@prisma/client');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const prisma = new PrismaClient();
const TEMPLATES_DIR = path.resolve(__dirname, '..', '..', '..', 'shared', 'package-templates');

function canonicalHash(template) {
  const canonical = JSON.stringify(template, Object.keys(template).sort());
  return 'sha256:' + crypto.createHash('sha256').update(canonical).digest('hex');
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, 'manifest.json'), 'utf-8'));
  const results = [];

  for (const [packageKey, entry] of Object.entries(manifest.packages)) {
    // Ensure parent template row
    const templateId = `tpt_${packageKey}`;
    await prisma.$executeRaw`
      INSERT INTO tenant_package_templates (id, package_key)
      VALUES (${templateId}, ${packageKey})
      ON CONFLICT (package_key) DO NOTHING`;

    for (const [versionStr, expectedHash] of Object.entries(entry.versions)) {
      const version = Number(versionStr);
      const file = path.join(TEMPLATES_DIR, packageKey, `v${version}.json`);
      if (!fs.existsSync(file)) {
        results.push(`${packageKey} v${version}: MISSING FILE — skipped`);
        continue;
      }
      const template = JSON.parse(fs.readFileSync(file, 'utf-8'));
      const hash = canonicalHash(template);

      // Only 'approved' versions publish. Drafts stay repo-side (env-gated apply is test-only).
      if (template.meta.status !== 'approved') {
        results.push(`${packageKey} v${version}: status=${template.meta.status} — skipped (not approved)`);
        continue;
      }
      if (expectedHash !== 'PENDING' && expectedHash !== hash) {
        results.push(`${packageKey} v${version}: HASH MISMATCH (${hash} vs manifest ${expectedHash}) — skipped`);
        continue;
      }

      const versionId = `tptv_${packageKey}_v${version}`;
      await prisma.$executeRaw`
        INSERT INTO tenant_package_template_versions
          (id, template_id, package_key, version, status, content, sha256, approved_at, approved_by)
        VALUES (
          ${versionId}, ${templateId}, ${packageKey}, ${version},
          ${template.meta.status}, ${JSON.stringify(template)}::jsonb, ${hash},
          ${template.meta.approved_at ? new Date(template.meta.approved_at) : null},
          ${template.meta.approved_by}
        )
        ON CONFLICT (package_key, version) DO NOTHING`;
      results.push(`${packageKey} v${version}: published (${hash.slice(0, 19)}…)`);
    }
  }

  results.forEach((r) => console.log(r));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('publish failed:', e);
  process.exit(1);
});
