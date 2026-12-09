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
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
for (const w of [1920, 1440, 1024]) {
  await page.setViewport({ width: w, height: 900 });
  await page.goto('https://visibleshelf.store/', { waitUntil: 'networkidle2', timeout: 60000 });
  const m = await page.evaluate(() => {
    const nav = document.querySelector('section[aria-label="VisibleShelf landing hero"] nav');
    if (!nav) return { err: 'no nav' };
    const hits = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (!rule.selectorText || !rule.style) continue;
        let match = false;
        try { match = nav.matches(rule.selectorText); } catch {}
        if (!match) continue;
        const t = rule.style.getPropertyValue('transform');
        const tr = rule.style.getPropertyValue('translate');
        if (t || tr) hits.push({ sel: rule.selectorText.slice(0, 80), transform: t, translate: tr, impT: rule.style.getPropertyPriority('transform'), impTr: rule.style.getPropertyPriority('translate'), href: (sheet.href || 'inline').split('/').pop().slice(0, 60) });
      }
    }
    return hits;
  });
  console.log(w, JSON.stringify(m, null, 1));
}
await browser.close();
