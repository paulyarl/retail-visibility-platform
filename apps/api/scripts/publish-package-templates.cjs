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

function canon(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(canon);
  return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
}
// The pin covers behavioral content — approval-stamp fields (status,
// approved_at, approved_by, sha256) are excluded so the hash survives the
// draft → approved → superseded lifecycle.
const STAMP_FIELDS = ['status', 'approved_at', 'approved_by', 'sha256'];
function canonicalHash(template) {
  const content = JSON.parse(JSON.stringify(template));
  if (content.meta) STAMP_FIELDS.forEach((f) => delete content.meta[f]);
  const canonical = JSON.stringify(canon(content));
  return 'sha256:' + crypto.createHash('sha256').update(canonical).digest('hex');
}

async function main() {
  const manifest = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, 'manifest.json'), 'utf-8'));
  const results = [];

  // Publishes one lineage (base or §7.3 variant). artifactKey is the
  // witness key — 'get_nearby' for base, 'get_nearby.services' for a
  // variant; dir is the artifact folder; versions is the manifest pin map.
  // Registry model (migration 401): package_key + category columns —
  // the dotted artifactKey splits back into (package_key, category).
  async function publishLineage(artifactKey, dir, versions, currentVersion) {
    const dot = artifactKey.indexOf('.');
    const packageKey = dot >= 0 ? artifactKey.slice(0, dot) : artifactKey;
    const category = dot >= 0 ? artifactKey.slice(dot + 1) : '';
    const templateId = `tpt_${packageKey}`;
    await prisma.$executeRaw`
      INSERT INTO tenant_package_templates (id, package_key)
      VALUES (${templateId}, ${packageKey})
      ON CONFLICT (package_key) DO NOTHING`;

    for (const [versionStr, expectedHash] of Object.entries(versions)) {
      const version = Number(versionStr);
      const file = path.join(dir, `v${version}.json`);
      if (!fs.existsSync(file)) {
        results.push(`${artifactKey} v${version}: MISSING FILE — skipped`);
        continue;
      }
      const template = JSON.parse(fs.readFileSync(file, 'utf-8'));
      const hash = canonicalHash(template);

      // Only 'approved' versions publish. Drafts stay repo-side (env-gated apply is test-only).
      if (template.meta.status !== 'approved') {
        results.push(`${artifactKey} v${version}: status=${template.meta.status} — skipped (not approved)`);
        continue;
      }
      if (expectedHash !== 'PENDING' && expectedHash !== hash) {
        results.push(`${artifactKey} v${version}: HASH MISMATCH (${hash} vs manifest ${expectedHash}) — skipped`);
        continue;
      }

      const versionId = `tptv_${packageKey}${category ? `_${category}` : ''}_v${version}`;
      await prisma.$executeRaw`
        INSERT INTO tenant_package_template_versions
          (id, template_id, package_key, category, version, status, content, sha256, approved_at, approved_by, source)
        VALUES (
          ${versionId}, ${templateId}, ${packageKey}, ${category}, ${version},
          ${template.meta.status}, ${JSON.stringify(template)}::jsonb, ${hash},
          ${template.meta.approved_at ? new Date(template.meta.approved_at) : null},
          ${template.meta.approved_by},
          'authored'
        )
        ON CONFLICT (package_key, category, version) DO NOTHING`;
      results.push(`${artifactKey} v${version}: published (${hash.slice(0, 19)}…)`);
    }

    // Seed the serving pointer for lineages published after migration 401.
    // Only fills a MISSING pointer (operator publish/rollback always wins),
    // and only when the manifest current row is actually approved in the DB.
    if (currentVersion != null) {
      const row = await prisma.$queryRaw`
        SELECT id, status FROM tenant_package_template_versions
         WHERE package_key = ${packageKey} AND category = ${category}
           AND version = ${Number(currentVersion)} LIMIT 1`;
      if (row[0] && row[0].status === 'approved') {
        const existing = await prisma.$queryRaw`
          SELECT version_id FROM tenant_package_template_current
           WHERE package_key = ${packageKey} AND category = ${category} LIMIT 1`;
        if (!existing[0]) {
          const inserted = await prisma.$executeRaw`
            INSERT INTO tenant_package_template_current
              (package_key, category, version_id, set_by, reason)
            VALUES (${packageKey}, ${category}, ${row[0].id}, 'publish_script', 'publish')
            ON CONFLICT (package_key, category) DO NOTHING`;
          if (inserted > 0) {
            await prisma.$executeRaw`
              INSERT INTO tenant_package_template_current_history
                (id, package_key, category, version_id, set_by, reason, action)
              VALUES (${'tptrh-' + crypto.randomBytes(8).toString('hex')},
                      ${packageKey}, ${category}, ${row[0].id},
                      'publish_script', 'publish', 'publish')`;
            results.push(`${artifactKey} pointer → v${currentVersion} (${row[0].id})`);
          }
        }
      }
    }
  }

  for (const [packageKey, entry] of Object.entries(manifest.packages)) {
    await publishLineage(
      packageKey,
      path.join(TEMPLATES_DIR, packageKey),
      entry.versions,
      entry.current,
    );
    for (const [category, variant] of Object.entries(entry.variants ?? {})) {
      await publishLineage(
        `${packageKey}.${category}`,
        path.join(TEMPLATES_DIR, packageKey, category),
        variant.versions,
        variant.current,
      );
    }
  }

  results.forEach((r) => console.log(r));
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error('publish failed:', e);
  process.exit(1);
});
