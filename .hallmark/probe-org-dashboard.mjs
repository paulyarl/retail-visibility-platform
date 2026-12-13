import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';

let puppeteer = null;
for (const n of ['puppeteer-core', 'puppeteer']) {
  try { puppeteer = (await import(pathToFileURL(createRequire(join(process.cwd(), 'noop.js')).resolve(n)).href)).default; } catch {}
  if (puppeteer) break;
}
if (!puppeteer) {
  try {
    const g = dirname(execSync('npm root -g', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    for (const n of ['puppeteer-core', 'puppeteer']) {
      if (puppeteer) break;
      try { puppeteer = (await import(pathToFileURL(createRequire(join(g, 'noop.js')).resolve(n)).href)).default; } catch {}
    }
  } catch {}
}
if (!puppeteer) { console.error('no puppeteer'); process.exit(1); }

const target = process.argv[2] || 'https://visibleshelf.store';
const orgId = process.argv[3] || 'org-KQJ4OXF3';
const tenantId = process.argv[4] || 'tid-042hi7ju';
const out = '.hallmark/org-before';
mkdirSync(out, { recursive: true });

const cookies = [];
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt', 'utf8').split(/\r?\n/)) {
  const m = line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) cookies.push({ name: m[1], value: decodeURIComponent(m[2]), domain: new URL(target).hostname, path: '/' });
}
try {
  const sess = readFileSync('.hallmark/prd-session-cookie.txt', 'utf8').trim();
  if (sess) cookies.push({ name: '__session', value: sess, domain: new URL(target).hostname, path: '/' });
} catch {}

const chrome = process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });

const page = await browser.newPage();
for (const c of cookies) await page.setCookie(c);
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
await page.evaluateOnNewDocument((tid) => {
  try { window.localStorage.setItem('tenantId', tid); } catch {}
}, tenantId);
page.on('pageerror', (e) => console.log('PAGEERROR:', e.message.slice(0, 200)));

const url = `${target}/settings/organization?organizationId=${orgId}`;
const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
console.log('status:', resp?.status(), 'url:', page.url());
await new Promise((r) => setTimeout(r, 9000));
const text = await page.evaluate(() => document.body.innerText.slice(0, 1500));
console.log('---BODY---');
console.log(text);
await page.screenshot({ path: join(out, 'org-dashboard-desktop.png'), fullPage: true });
console.log('shot:', join(out, 'org-dashboard-desktop.png'));
await browser.close();
