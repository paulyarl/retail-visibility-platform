import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
let puppeteer = null;
for (const n of ['puppeteer-core', 'puppeteer']) {
  try { puppeteer = (await import(pathToFileURL(createRequire(join(process.cwd(), 'noop.js')).resolve(n)).href)).default; } catch {}
  if (puppeteer) break;
}
if (!puppeteer) {
  try {
    const { execSync } = await import('node:child_process');
    const g = dirname(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    for (const n of ['puppeteer-core', 'puppeteer']) {
      if (puppeteer) break;
      try { puppeteer = (await import(pathToFileURL(createRequire(join(g, 'noop.js')).resolve(n)).href)).default; } catch {}
    }
  } catch {}
}
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
const p = await browser.newPage();
await p.setViewport({ width: 1600, height: 1000 });
await p.goto('https://visibleshelf.store/features', { waitUntil: 'domcontentloaded', timeout: 60000 });
await new Promise((r) => setTimeout(r, 5000));
const out = await p.evaluate(() => {
  const probe = (re) => {
    const el = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && re.test(e.textContent || ''));
    return el ? Math.round(el.getBoundingClientRect().left) : null;
  };
  const measure = (label, re) => {
    const el = [...document.querySelectorAll('*')].filter((e) => e.children.length === 0 && re.test(e.textContent || ''))[0];
    if (!el) return { label, missing: true };
    const rows = [];
    let n = el;
    for (let i = 0; i < 5 && n; i++) {
      const r = n.getBoundingClientRect();
      rows.push([n.tagName, Math.round(r.left), Math.round(r.width), (n.className || '').toString().slice(0, 50)]);
      n = n.parentElement;
    }
    return { label, rows };
  };
  return {
    vw: innerWidth,
    triad: measure('triad', /Pick the surface/),
    compare: measure('compare', /Everything your store needs/),
  };
});
console.log(JSON.stringify(out, null, 1).slice(0, 2400));
await browser.close();
