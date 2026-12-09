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
  return [...document.querySelectorAll('section[class*="bg-primary-600"] a')].map(a => {
    const directText = [...a.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join('');
    const btn = a.querySelector('button');
    const bcs = btn ? getComputedStyle(btn) : null;
    return {
      directText,
      childTags: [...a.children].map(c => c.tagName),
      btnBg: bcs?.backgroundColor, btnColor: bcs?.color,
    };
  });
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
