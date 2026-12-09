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
const { readFileSync } = await import('node:fs');
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) await page.setCookie({ name: m[1], value: decodeURIComponent(m[2]), domain: 'visibleshelf.store', path: '/' });
}
await page.setCookie({ name: '__session', value: readFileSync('.hallmark/prd-session-cookie.txt', 'utf8').trim(), domain: 'visibleshelf.store', path: '/' });
await page.goto('https://visibleshelf.store/t/tid-m8ijkrnk/settings/offerings', { waitUntil: 'networkidle2', timeout: 90000 });
await new Promise(r => setTimeout(r, 3500));
const out = await page.evaluate(() => {
  const el = [...document.querySelectorAll('span')].find(e => (e.textContent || '').includes('ENTERPRISE CHAIN MANAGEMENT'));
  if (!el) return { found: false };
  const cs = getComputedStyle(el);
  // find the css rules that match this element and set color
  const matches = [];
  for (const sheet of document.styleSheets) {
    try {
      for (const rule of sheet.cssRules) {
        if (!rule.selectorText || !rule.style) continue;
        try {
          if (el.matches(rule.selectorText) && rule.style.color) {
            matches.push({ sel: rule.selectorText.slice(0, 110), color: rule.style.color.slice(0, 60), sheet: (sheet.href || 'inline').split('/').pop().slice(0, 40) });
          }
        } catch {}
      }
    } catch {}
  }
  return { found: true, cls: el.className.slice(0, 200), computed: cs.color, bg: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 80), matches: matches.slice(-6) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
