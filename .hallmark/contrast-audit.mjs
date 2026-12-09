#!/usr/bin/env node
// Contrast audit: find text elements whose computed color has poor contrast
// against their effective background. Systematic replacement for screenshot whack-a-mole.
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = dirname(fileURLToPath(import.meta.url));
let puppeteer = null;
let gRoot = null;
try { const { execSync } = await import('node:child_process'); gRoot = dirname(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()); } catch {}
for (const root of [process.env.HALLMARK_PUPPETEER, process.cwd(), HERE, gRoot].filter(Boolean)) {
  for (const n of ['puppeteer-core', 'puppeteer']) {
    try { puppeteer = (await import(pathToFileURL(createRequire(join(root, 'noop.js')).resolve(n)).href)).default; } catch {}
    if (puppeteer) break;
  }
  if (puppeteer) break;
}
const CHROME = process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const url = process.argv[2] || 'https://visibleshelf.store/features';
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
// optional auth: --auth flag loads the minted staging session + auth0 cookie pair
if (process.argv.includes('--auth')) {
  const { readFileSync, existsSync } = await import('node:fs');
  const host = new URL(url).hostname;
  if (existsSync('.hallmark/staging-auth0-cookie.txt')) {
    for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt', 'utf8').split(/\r?\n/)) {
      const m = line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
      if (m) await page.setCookie({ name: m[1], value: decodeURIComponent(m[2]), domain: host, path: '/' });
    }
  }
  if (existsSync('.hallmark/prd-session-cookie.txt')) {
    const sess = readFileSync('.hallmark/prd-session-cookie.txt', 'utf8').trim();
    if (sess) await page.setCookie({ name: '__session', value: sess, domain: host, path: '/' });
  }
}
await page.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
// open all <details> so collapsed content is painted and auditable
await page.evaluate(() => document.querySelectorAll('details').forEach(d => { d.open = true; }));
await new Promise(r => setTimeout(r, 2500));

const report = await page.evaluate(() => {
  // normalize any CSS color (rgb, lab, oklch, lch...) to rgb()/hex via canvas re-serialization
  const normCanvas = document.createElement('canvas');
  normCanvas.width = normCanvas.height = 1;
  const normCtx = normCanvas.getContext('2d');
  function parseRGB(s) {
    // rasterize one pixel — color-space independent, handles rgb/lab/oklch/lch uniformly
    try {
      normCtx.clearRect(0, 0, 1, 1);
      normCtx.fillStyle = '#00000000';
      normCtx.fillStyle = s;
      normCtx.fillRect(0, 0, 1, 1);
      const d = normCtx.getImageData(0, 0, 1, 1).data;
      if (d[3] === 0 && !/rgba?\([^)]*,\s*0\s*\)|transparent/.test(s)) {
        // unparsable color rendered nothing — but a genuinely transparent input would too;
        // treat as invalid unless the input literally declares zero alpha
        if (!/rgba|transparent/.test(s)) return { r: 0, g: 0, b: 0, a: 0 };
      }
      return { r: d[0], g: d[1], b: d[2], a: +(d[3] / 255).toFixed(3) };
    } catch {
      return null;
    }
  }
  function lum({ r, g, b }) {
    const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }
  function contrast(l1, l2) {
    const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
    return (hi + 0.05) / (lo + 0.05);
  }
  function effectiveBg(el) {
    let node = el;
    while (node && node !== document.body) {
      const cs = getComputedStyle(node);
      // a gradient paints OVER the flat background color — check it first
      if (cs.backgroundImage && cs.backgroundImage.includes('gradient')) {
        return { color: null, cls: (node.className || '').toString().slice(0, 90), tag: node.tagName, gradient: true };
      }
      const bg = parseRGB(cs.backgroundColor);
      if (bg && bg.a > 0.9) return { color: bg, cls: (node.className || '').toString().slice(0, 90), tag: node.tagName };
      node = node.parentElement;
    }
    return { color: { r: 255, g: 255, b: 255 }, cls: 'body-default', tag: 'BODY' };
  }
  const out = [];
  const seen = new Set();
  document.querySelectorAll('h1,h2,h3,h4,h5,p,span,li,a,td,th,div,summary,button').forEach((el) => {
    const txt = (el.textContent || '').trim();
    if (!txt || txt.length < 3 || txt.length > 200) return;
    if (el.children.length > 2) return; // leaf-ish text carriers only
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return;
    const fg = parseRGB(cs.color);
    if (!fg) return;
    const bg = effectiveBg(el);
    if (!bg.color) return; // on a gradient — unmeasurable, treated as exempt
    const ratio = contrast(lum(fg), lum(bg.color));
    const key = txt.slice(0, 40) + '|' + Math.round(ratio * 10);
    if (ratio < 3.0 && !seen.has(key)) {
      seen.add(key);
      out.push({
        ratio: +ratio.toFixed(2),
        text: txt.slice(0, 70),
        fg: cs.color,
        bg: `rgb(${bg.color.r},${bg.color.g},${bg.color.b})`,
        bgOn: bg.tag + '.' + bg.cls.split(' ').slice(0, 3).join('.'),
        cls: (el.className || '').toString().slice(0, 110),
        tag: el.tagName,
        y: Math.round(rect.top + window.scrollY),
      });
    }
  });
  return out;
});
console.log(JSON.stringify(report, null, 1));
await browser.close();
