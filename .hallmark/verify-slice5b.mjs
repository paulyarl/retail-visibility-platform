import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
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
  await page.evaluateOnNewDocument(() => {
    try { window.localStorage.clear(); } catch {}
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  return page;
}

async function go(page, path) {
  const response = await page.goto(new URL(path, target).href, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (!response || response.status() !== 200) failures.push(`${path}: navigation status ${response?.status()}`);
}

function check(condition, message) {
  if (!condition) failures.push(message);
}

const page = await newPage(1440, 900);
await go(page, '/tenants');
try {
  await page.waitForSelector('tbody tr button[aria-label="More actions"]', { timeout: 45000 });
} catch (error) {
  const debugState = await page.evaluate(() => ({
    url: window.location.href,
    title: document.title,
    rows: document.querySelectorAll('tbody tr').length,
    actions: document.querySelectorAll('tbody tr button[aria-label="More actions"]').length,
    body: document.body.innerText.slice(0, 1000),
  })).catch((evalError) => ({ evalError: evalError.message }));
  console.error('initial tenants wait failed', JSON.stringify(debugState, null, 2));
  await page.screenshot({ path: join(out, 'slice5b-initial-wait-failure.png') }).catch(() => {});
  throw error;
}
await new Promise((r) => setTimeout(r, 1000));
await page.screenshot({ path: join(out, 'slice5b-tenants-desktop.png') });

const initialState = await page.evaluate(() => {
  const firstRowButton = document.querySelector('tbody tr td button');
  const headers = Array.from(document.querySelectorAll('thead th')).map((el) => el.textContent?.trim() || '');
  const hero = document.querySelector('section');
  return {
    title: document.querySelector('h1')?.textContent?.trim() || '',
    rows: document.querySelectorAll('tbody tr').length,
    summary: document.body.innerText.match(/Showing \d+-\d+ of \d+ locations/)?.[0] || '',
    firstTenantName: firstRowButton?.textContent?.trim() || '',
    headers,
    heroHasGradient: /gradient|blur-|orb|glass/i.test(hero?.className + ' ' + hero?.innerHTML),
    fakeZeroSummary: document.body.innerText.includes('Showing 0-0 of 0 locations'),
    viewMode: localStorage.getItem('tenants_view_mode'),
    horizontalPageOverflow: document.documentElement.scrollWidth > window.innerWidth,
  };
});
check(initialState.title === 'Locations', `title mismatch: ${initialState.title}`);
check(initialState.rows > 0, 'tenants: no rendered table rows');
check(initialState.summary.length > 0, 'tenants: loaded summary missing');
check(!initialState.fakeZeroSummary, 'tenants: fake zero summary visible');
check(!initialState.heroHasGradient, 'tenants: marketing hero treatment remains');
check(initialState.headers.some((h) => h.includes('Products')) && initialState.headers.some((h) => h.includes('Users')), 'tenants: operational table headers missing');
check(initialState.viewMode === 'list', `tenants: default view mode was ${initialState.viewMode}`);
check(!initialState.horizontalPageOverflow, 'tenants desktop: page-level horizontal overflow');

const tierPick = await page.evaluate(() => {
  const select = document.querySelector('#tenant-tier-filter');
  const options = Array.from(select?.querySelectorAll('option') || []).map((option) => ({
    value: option.value,
    label: option.textContent?.trim() || '',
  }));
  const preferred = ['Professional', 'Chain Starter', 'Enterprise', 'Directory Presence'];
  const picked = preferred
    .map((label) => options.find((option) => option.label === label))
    .find(Boolean);
  return {
    label: picked?.label || '',
    value: picked?.value || '',
    options: options.map((option) => option.label),
  };
});
check(!!tierPick.value, `tier filter: no known tier option found in ${tierPick.options.join('|')}`);
let tierState = null;
let tierClearedState = null;
if (tierPick.value) {
  await page.select('#tenant-tier-filter', tierPick.value);
  await page.waitForFunction((label) => {
    const rows = document.querySelectorAll('tbody tr').length;
    if (!rows) return false;
    const cells = Array.from(document.querySelectorAll('tbody tr td:nth-child(2)'));
    return cells.length === rows && cells.every((cell) => cell.textContent?.trim() === label);
  }, { timeout: 10000 }, tierPick.label);
  tierState = await page.evaluate((label) => ({
    label,
    rows: document.querySelectorAll('tbody tr').length,
    summary: document.body.innerText.match(/Showing \d+-\d+ of \d+ locations/)?.[0] || '',
    tierTexts: Array.from(document.querySelectorAll('tbody tr td:nth-child(2)')).slice(0, 4).map((cell) => cell.textContent?.trim() || ''),
    selectValue: document.querySelector('#tenant-tier-filter')?.value || '',
  }), tierPick.label);
  check(tierState.rows > 0, `tier filter: no rows for ${tierPick.label}`);
  check(tierState.selectValue === tierPick.value, `tier filter: select value was ${tierState.selectValue}`);
  check(tierState.tierTexts.every((text) => text === tierPick.label), `tier filter: mixed tier rows ${tierState.tierTexts.join('|')}`);
  await page.screenshot({ path: join(out, 'slice5b-tenants-tier-filter-desktop.png') });

  await page.evaluate(() => {
    const rail = document.querySelector('aside.w-64');
    Array.from(rail?.querySelectorAll('button') || []).find((button) => button.textContent?.trim() === 'Clear all')?.click();
  });
  await page.waitForFunction(() => document.querySelector('#tenant-tier-filter')?.value === 'all', { timeout: 10000 });
  tierClearedState = await page.evaluate(() => ({
    rows: document.querySelectorAll('tbody tr').length,
    selectValue: document.querySelector('#tenant-tier-filter')?.value || '',
  }));
  check(tierClearedState.selectValue === 'all', 'tier filter: Clear all did not restore All Tiers');
}

await page.click('button[aria-label="Gallery view"]');
await page.waitForFunction(() => !document.querySelector('table'), { timeout: 10000 });
await new Promise((r) => setTimeout(r, 500));
const galleryState = await page.evaluate(() => ({
  inventoryButtons: Array.from(document.querySelectorAll('button')).filter((el) => el.textContent?.includes('View Inventory')).length,
  mode: localStorage.getItem('tenants_view_mode'),
}));
check(galleryState.inventoryButtons > 0, 'gallery: no tenant cards rendered');
check(galleryState.mode === 'grid', `gallery: persisted mode was ${galleryState.mode}`);
await page.screenshot({ path: join(out, 'slice5b-tenants-gallery-desktop.png') });

await page.click('button[aria-label="Table view"]');
await page.waitForSelector('table tbody tr', { timeout: 10000 });
const restoredMode = await page.evaluate(() => localStorage.getItem('tenants_view_mode'));
check(restoredMode === 'list', `table: persisted mode was ${restoredMode}`);

const query = (initialState.firstTenantName || '').slice(0, Math.min(5, initialState.firstTenantName.length));
if (query) {
  await page.click('input[placeholder="Search by name or ID..."]');
  await page.type('input[placeholder="Search by name or ID..."]', query, { delay: 20 });
  await new Promise((r) => setTimeout(r, 500));
  const searchState = await page.evaluate((q) => ({
    rows: document.querySelectorAll('tbody tr').length,
    input: document.querySelector('input[placeholder="Search by name or ID..."]')?.value || '',
    names: Array.from(document.querySelectorAll('tbody tr td button')).map((el) => el.textContent?.toLowerCase() || ''),
  }), query);
  check(searchState.input === query, 'search: input did not retain typed value');
  check(searchState.rows > 0, `search: no rows for ${query}`);
  check(searchState.rows <= initialState.rows, 'search: row count increased after filtering');
  await page.click('input[placeholder="Search by name or ID..."]');
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.waitForFunction(() => {
    return (document.querySelector('input[placeholder="Search by name or ID..."]')?.value || '') === '' &&
      document.querySelectorAll('tbody tr').length > 0;
  }, { timeout: 10000 });
}

await page.click('tbody tr button[aria-label="More actions"]');
await page.waitForFunction(() => document.body.innerText.includes('View Storefront'), { timeout: 10000 });
const menuState = await page.evaluate(() => ({
  editProfile: document.body.innerText.includes('Edit Profile'),
  storefront: document.body.innerText.includes('View Storefront'),
}));
check(menuState.storefront, 'actions: View Storefront menu item missing');
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 300));

await page.evaluate(() => {
  Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.trim() === 'Add Location')?.click();
});
await page.waitForFunction(() => document.body.innerText.includes('Add New Location'), { timeout: 10000 });
const modalOpen = await page.evaluate(() => document.body.innerText.includes('Add New Location'));
check(modalOpen, 'create modal: did not open');
await page.screenshot({ path: join(out, 'slice5b-tenants-create-modal-desktop.png') });
await page.keyboard.press('Escape');
await new Promise((r) => setTimeout(r, 500));
await page.close();

const phone = await newPage(390, 844);
await go(phone, '/tenants');
await phone.waitForSelector('tbody tr button[aria-label="More actions"]', { timeout: 45000 });
await new Promise((r) => setTimeout(r, 900));
const phoneState = await phone.evaluate(() => {
  const table = document.querySelector('table');
  const scroller = table?.parentElement;
  return {
    rows: document.querySelectorAll('tbody tr').length,
    tableWidth: table?.scrollWidth || 0,
    scrollerWidth: scroller?.clientWidth || 0,
    tableUsesInternalScroller: !!scroller && !!table && table.scrollWidth > scroller.clientWidth,
    filterButton: Array.from(document.querySelectorAll('button')).some((el) => el.textContent?.includes('Filters')),
    pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
    overflowOffenders: Array.from(document.querySelectorAll('body *'))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
      })
      .slice(0, 8)
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        className: typeof el.className === 'string' ? el.className.slice(0, 90) : '',
        left: Math.round(el.getBoundingClientRect().left),
        right: Math.round(el.getBoundingClientRect().right),
      })),
  };
});
check(phoneState.rows > 0, 'tenants phone: no rendered rows');
check(phoneState.filterButton, 'tenants phone: Filters trigger missing');
check(phoneState.tableUsesInternalScroller, 'tenants phone: table does not use an internal horizontal scroller');
await phone.screenshot({ path: join(out, 'slice5b-tenants-phone.png') });
await phone.evaluate(() => {
  Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes('Filters'))?.click();
});
await phone.waitForFunction(() => document.body.innerText.includes('Location Type'), { timeout: 10000 });
await new Promise((r) => setTimeout(r, 500));
await phone.screenshot({ path: join(out, 'slice5b-tenants-filters-phone.png') });
await phone.close();

const migrationPage = await newPage(1440, 900);
await migrationPage.evaluateOnNewDocument(() => {
  try {
    window.localStorage.setItem('tenants_view_mode', 'grid');
    window.localStorage.removeItem('tenants_table_default_v1');
  } catch {}
});
await go(migrationPage, '/tenants');
await migrationPage.waitForFunction(() => {
  return !!document.querySelector('tbody tr button[aria-label="More actions"]') ||
    Array.from(document.querySelectorAll('button')).some((el) => el.textContent?.includes('View Inventory'));
}, { timeout: 45000 });
await new Promise((r) => setTimeout(r, 500));
const migrationState = await migrationPage.evaluate(() => ({
  mode: localStorage.getItem('tenants_view_mode'),
  migrationKey: localStorage.getItem('tenants_table_default_v1'),
  hasTable: !!document.querySelector('table tbody tr'),
}));
check(migrationState.mode === 'list', `view migration: mode was ${migrationState.mode}`);
check(migrationState.migrationKey === 'true', 'view migration: migration key missing');
check(migrationState.hasTable, 'view migration: existing grid preference did not reset to table once');
await migrationPage.close();

await browser.close();
const result = {
  initialState,
  tierState,
  tierClearedState,
  galleryState,
  migrationState,
  menuState,
  phoneState,
  pageErrors,
  failures,
};
writeFileSync('.hallmark/slice5b-verification-final.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
if (failures.length) process.exit(1);
console.log('slice5b verification passed');
