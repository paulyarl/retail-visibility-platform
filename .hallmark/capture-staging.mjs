// One-off staging verification capture: injects the exported auth0_email/auth0_id
// cookie pair for the target domain and screenshots tenant routes.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname } from 'node:path';
let puppeteer = null;
for (const root of [process.cwd()]) {
  for (const n of ['puppeteer-core', 'puppeteer']) {
    try { puppeteer = (await import(pathToFileURL(createRequire(join(root, 'noop.js')).resolve(n)).href)).default; } catch {}
    if (puppeteer) break;
  }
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
if (!puppeteer) { console.error('no puppeteer'); process.exit(1); }
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const target = process.argv[2] || 'https://visibleshelf.store';
const routes = (process.argv[3] || '/t/tid-m8ijkrnk/dashboard,/t/tid-m8ijkrnk/items').split(',');
const out = '.hallmark/staging-verify';
mkdirSync(out, { recursive: true });

const raw = readFileSync('.hallmark/staging-auth0-cookie.txt', 'utf8');
const cookies = [];
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (!m) continue;
  cookies.push({
    name: m[1],
    value: decodeURIComponent(m[2]),
    domain: new URL(target).hostname,
    path: '/',
  });
}
try {
  const sess = readFileSync('.hallmark/prd-session-cookie.txt', 'utf8').trim();
  if (sess) cookies.push({ name: '__session', value: sess, domain: new URL(target).hostname, path: '/' });
} catch {}
console.log('cookies parsed:', cookies.map((c) => c.name).join(','));

const chrome = process.env.CHROME_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
for (const route of routes) {
  const p = await browser.newPage();
  for (const c of cookies) await p.setCookie(c);
  await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  // MSYS/Git Bash mangles leading /x/ args into X:/ drive paths — reverse the mangle
  const unmangled = route.replace(/^([A-Za-z]):\//, (m, d) => '/' + d.toLowerCase() + '/');
  const url = new URL(unmangled, target).href;
  const res = await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => null);
  console.log(route, '->', res ? res.status() : 'nav-fail', p.url().slice(0, 90));
  await new Promise((r) => setTimeout(r, 9000));
  const slug = route.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '-');
  await p.screenshot({ path: join(out, `stg-${slug}-desktop.png`) });
  await p.close();
}
await browser.close();
console.log('done');
