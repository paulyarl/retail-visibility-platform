#!/usr/bin/env node
/**
 * Vendored Twemoji fetcher — downloads the SVG for every emoji referenced by
 * the platform category seeds + the admin preset gallery (+ the platform
 * default fallbacks) into apps/web/public/twemoji/<codepoint>.svg so
 * EmojiIcon serves them locally instead of hitting the CDN.
 *
 * Re-run whenever new category icons are seeded:
 *   node apps/web/scripts/fetch-twemoji.cjs
 *
 * Icons not vendored still render — EmojiIcon falls back to the jsDelivr
 * mirror, then to the native glyph.
 */
const fs = require('fs');
const path = require('path');

const REPO = path.resolve(__dirname, '..', '..', '..');
const OUT_DIR = path.join(REPO, 'apps', 'web', 'public', 'twemoji');
const CDN = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg';

// Sources scanned for emoji literals (seeds' icon_emoji fields, preset
// galleries, anything else emoji-flavoured that lands on a category).
const SOURCES = [
  'apps/api/src/data/platform-categories-seed.json',
  'apps/api/src/data/platform-categories-seed-expanded.json',
  'apps/web/src/app/(platform)/settings/admin/platform-categories/page.tsx',
];

// Bare pictographs + optional VS16, joined by ZWJ for sequences (🏳️‍🌈, 🐕‍🦺).
const EMOJI_RE = /\p{Extended_Pictographic}(?:️)?(?:‍\p{Extended_Pictographic}(?:️)?)*/gu;

// FE0F is dropped for non-ZWJ sequences (2764.svg, 31-20e3.svg) but kept in
// ZWJ sequences (1f3f3-fe0f-200d-1f308.svg) — twemoji's file convention.
function codePoint(emoji) {
  const pts = [...emoji.trim()].map((c) => c.codePointAt(0).toString(16));
  const hasZwj = pts.includes('200d');
  return pts.filter((p) => hasZwj || p !== 'fe0f').join('-');
}

function collect() {
  const emojis = new Set(['📦', '🏢']); // platform fallback icons
  for (const rel of SOURCES) {
    const file = path.join(REPO, rel);
    if (!fs.existsSync(file)) {
      console.warn(`! missing source ${rel}`);
      continue;
    }
    for (const m of fs.readFileSync(file, 'utf8').matchAll(EMOJI_RE)) {
      emojis.add(m[0]);
    }
  }
  return [...emojis];
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const emojis = collect();
  let ok = 0;
  const misses = [];
  for (const emoji of emojis) {
    const cp = codePoint(emoji);
    const dest = path.join(OUT_DIR, `${cp}.svg`);
    if (fs.existsSync(dest)) {
      ok++;
      continue;
    }
    const res = await fetch(`${CDN}/${cp}.svg`);
    if (!res.ok) {
      misses.push(`${emoji} (${cp})`);
      continue;
    }
    fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
    ok++;
  }
  console.log(`vendored ${ok}/${emojis.length} twemoji svg(s) -> ${path.relative(REPO, OUT_DIR)}`);
  if (misses.length) console.log(`no asset for: ${misses.join(', ')} (EmojiIcon falls back to the CDN live)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
