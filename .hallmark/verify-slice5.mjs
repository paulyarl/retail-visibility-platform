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

const target = process.argv[2] || 'http://localhost:3000';
const out = '.hallmark/staging-verify';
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
const failures = [];
const pageErrors = [];

async function newPage(width, height) {
  const page = await browser.newPage();
  for (const c of cookies) await page.setCookie(c);
  await page.setViewport({ width, height, deviceScaleFactor: 2 });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return page;
}

async function go(page, path) {
  const response = await page.goto(new URL(path, target).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!response || response.status() !== 200) failures.push(`${path}: navigation status ${response?.status()}`);
  return response;
}

function check(condition, message) {
  if (!condition) failures.push(message);
}

const tenants = await newPage(1440, 900);
await go(tenants, '/settings/admin/tenants');
await tenants.waitForSelector('button[aria-label^="View details"]', { timeout: 45000 });
await new Promise((r) => setTimeout(r, 1200));
await tenants.screenshot({ path: join(out, 'slice5-tenants-desktop.png') });
const initialTenantState = await tenants.evaluate(() => ({
  rows: document.querySelectorAll('tbody tr').length,
  summary: document.body.innerText.match(/Showing \d+ of \d+ tenants/)?.[0] || '',
  search: document.querySelector('#tenant-search')?.value || '',
}));
check(initialTenantState.rows > 0, 'tenants: no rendered rows');
check(initialTenantState.summary.length > 0, 'tenants: loaded summary missing');
await tenants.click('#tenant-search');
await tenants.type('#tenant-search', 'super', { delay: 15 });
await tenants.waitForFunction(() => window.location.search.includes('q=super'), { timeout: 10000 });
await tenants.waitForSelector('button[aria-label^="View details"]', { timeout: 10000 });
const filteredTenantState = await tenants.evaluate(() => ({
  url: window.location.search,
  input: document.querySelector('#tenant-search')?.value || '',
  rows: document.querySelectorAll('tbody tr').length,
}));
check(filteredTenantState.input === 'super', 'tenants: search input did not retain typed value');
check(filteredTenantState.rows > 0, 'tenants: filtered search produced no rows');
await tenants.screenshot({ path: join(out, 'slice5-tenants-url-filter-desktop.png') });
await tenants.click('button[aria-label^="View details"]');
await tenants.waitForSelector('[role="dialog"]', { timeout: 10000 });
await new Promise((r) => setTimeout(r, 500));
const drawerState = await tenants.evaluate(() => {
  const dialog = document.querySelector('#tenant-drawer-title')?.closest('[role="dialog"]');
  return {
    title: dialog?.querySelector('#tenant-drawer-title')?.textContent || '',
    focusInside: !!dialog?.contains(document.activeElement),
    actions: Array.from(dialog?.querySelectorAll('a') || []).map((a) => a.textContent?.trim()).filter(Boolean),
  };
});
check(drawerState.title.length > 0, 'drawer: missing tenant title');
check(drawerState.focusInside, 'drawer: focus did not move inside dialog');
check(drawerState.actions.length >= 6, 'drawer: expected tenant action links missing');
await tenants.screenshot({ path: join(out, 'slice5-tenant-drawer-desktop.png') });
await tenants.keyboard.press('Escape');
await tenants.waitForSelector('[role="dialog"]', { hidden: true, timeout: 5000 });
await tenants.close();

const tenantsPhone = await newPage(390, 844);
await go(tenantsPhone, '/settings/admin/tenants');
await tenantsPhone.waitForSelector('button[aria-label^="View details"]', { timeout: 45000 });
await new Promise((r) => setTimeout(r, 1000));
const phoneTableState = await tenantsPhone.evaluate(() => {
  const table = document.querySelector('table');
  const scroller = table?.parentElement;
  return {
    horizontalOverflow: !!scroller && !!table && table.scrollWidth > scroller.clientWidth,
    rows: document.querySelectorAll('tbody tr').length,
  };
});
check(phoneTableState.rows > 0, 'tenants phone: no rendered rows');
await tenantsPhone.screenshot({ path: join(out, 'slice5-tenants-phone.png') });
await tenantsPhone.click('button[aria-label^="View details"]');
await tenantsPhone.waitForSelector('[role="dialog"]', { timeout: 10000 });
await new Promise((r) => setTimeout(r, 400));
await tenantsPhone.screenshot({ path: join(out, 'slice5-tenant-drawer-phone.png') });
await tenantsPhone.close();

async function captureIndex(path, key) {
  const page = await newPage(1440, 900);
  await go(page, path);
  await page.waitForSelector('tbody tr', { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 1000));
  const state = await page.evaluate(() => ({
    rows: document.querySelectorAll('tbody tr').length,
    fakeUserZero: document.body.innerText.includes('0 of 0 users'),
    uppercaseBadgeSample: Array.from(document.querySelectorAll('.mantine-Badge-root')).slice(0, 8).map((el) => ({
      text: el.textContent,
      transform: getComputedStyle(el).textTransform,
    })),
  }));
  check(state.rows > 0, `${key}: no rendered rows`);
  if (key === 'users') check(!state.fakeUserZero, 'users: fake 0 of 0 count still visible');
  if (key === 'jobs') check(state.uppercaseBadgeSample.every((b) => b.transform === 'none'), `jobs: uppercase badge transform remains ${JSON.stringify(state.uppercaseBadgeSample)}`);
  await page.screenshot({ path: join(out, `slice5-${key}-desktop.png`) });
  await page.close();

  const phone = await newPage(390, 844);
  await go(phone, path);
  await phone.waitForSelector('tbody tr', { timeout: 60000 });
  await new Promise((r) => setTimeout(r, 800));
  await phone.screenshot({ path: join(out, `slice5-${key}-phone.png`) });
  await phone.close();
  return state;
}

const usersState = await captureIndex('/settings/admin/users', 'users');
const jobsState = await captureIndex('/settings/admin/jobs', 'jobs');

await browser.close();
console.log(JSON.stringify({
  initialTenantState,
  filteredTenantState,
  drawerState,
  phoneTableState,
  users: { rows: usersState.rows, fakeUserZero: usersState.fakeUserZero },
  jobs: { rows: jobsState.rows, badgeSample: jobsState.uppercaseBadgeSample.slice(0, 3) },
  pageErrors,
  failures,
}, null, 2));
if (failures.length) process.exit(1);
console.log('slice5 verification passed');
