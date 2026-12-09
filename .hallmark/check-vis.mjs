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
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto('https://visibleshelf.store/features', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 2000));
const out = await page.evaluate(() => {
  const probe = (txt) => {
    const el = [...document.querySelectorAll('*')].find(e => e.children.length === 0 && (e.textContent || '').trim().startsWith(txt));
    if (!el) return { txt, found: false };
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { txt, found: true, w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top + scrollY), display: cs.display, vis: cs.visibility, color: cs.color };
  };
  return [
    probe('A 50-product starter catalog'),
    probe('Ready in 55 minutes'),
    probe('Quick Start Wizard'),
    probe('Hours of data entry become'),
    probe('Every tier is powered by the same Clover'),
    probe('Most Popular'),
    probe('BEST VALUE'),
  ];
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
