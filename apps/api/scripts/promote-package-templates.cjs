/**
 * promote-package-templates.cjs — approve every PENDING template draft:
 * canonical-hash the artifact (stamp fields excluded, same rule as the S8
 * gate + publish script), write sha256/status into meta, pin manifest.
 * Idempotent: already-pinned versions are skipped.
 *
 *   node scripts/promote-package-templates.cjs [--by <approver>]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = path.resolve(__dirname, '..', '..', '..', 'shared', 'package-templates');
const STAMP_KEYS = new Set(['status', 'approved_at', 'approved_by', 'sha256']);

const approver = process.argv.includes('--by')
  ? process.argv[process.argv.indexOf('--by') + 1]
  : 'pauly';

function canonical(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(canonical);
  return Object.fromEntries(
    Object.keys(v).sort().map((k) => [k, canonical(v[k])]),
  );
}

function canonicalHash(template) {
  const meta = { ...template.meta };
  for (const k of STAMP_KEYS) delete meta[k];
  const stripped = { ...template, meta };
  return 'sha256:' + crypto.createHash('sha256')
    .update(JSON.stringify(canonical(stripped)))
    .digest('hex');
}

const manifest = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf-8'));
const now = new Date().toISOString();

// Approve every PENDING version in one lineage (base or §7.3 variant).
function promoteLineage(label, dir, versions) {
  for (const [ver, pin] of Object.entries(versions)) {
    if (pin !== 'PENDING') { console.log(`${label} v${ver}: already pinned — skip`); continue; }
    const file = path.join(dir, `v${ver}.json`);
    const t = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const hash = canonicalHash(t);
    t.meta.status = 'approved';
    t.meta.approved_at = now;
    t.meta.approved_by = approver;
    t.meta.sha256 = hash;
    fs.writeFileSync(file, JSON.stringify(t, null, 2) + '\n');
    versions[ver] = hash;
    console.log(`${label} v${ver}: approved by ${approver} — ${hash.slice(0, 20)}…`);
  }
}

for (const [pkg, entry] of Object.entries(manifest.packages)) {
  promoteLineage(pkg, path.join(DIR, pkg), entry.versions);
  for (const [category, variant] of Object.entries(entry.variants ?? {})) {
    promoteLineage(`${pkg}.${category}`, path.join(DIR, pkg, category), variant.versions);
  }
}

fs.writeFileSync(path.join(DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('manifest updated');
