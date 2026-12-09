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
const host = 'visibleshelf.store';
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) await page.setCookie({ name: m[1], value: decodeURIComponent(m[2]), domain: host, path: '/' });
}
const sess = readFileSync('.hallmark/prd-session-cookie.txt', 'utf8').trim();
await page.setCookie({ name: '__session', value: sess, domain: host, path: '/' });
await page.goto('https://visibleshelf.store/t/tid-m8ijkrnk/settings/commerce', { waitUntil: 'networkidle2', timeout: 90000 });
await new Promise(r => setTimeout(r, 3000));
const out = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').trim() === '15%');
  if (!btn) return { found: false };
  const cs = getComputedStyle(btn);
  return { found: true, bg: cs.backgroundColor, bgImage: cs.backgroundImage.slice(0, 60), color: cs.color, cls: btn.className.slice(0, 120) };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
