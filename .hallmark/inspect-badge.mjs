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
await page.goto(process.argv[2] || 'https://visibleshelf.store/features', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 2000));
const out = await page.evaluate(() => {
  const results = [];
  for (const needle of ['BEST VALUE', 'ENTERPRISE', 'Most Popular', 'Most popular']) {
    const els = [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent || '').trim() === needle);
    for (const el of els) {
      const chain = [];
      let n = el;
      for (let i = 0; i < 5 && n; i++) {
        const cs = getComputedStyle(n);
        chain.push({
          tag: n.tagName,
          cls: (n.className || '').toString().slice(0, 100),
          bg: cs.backgroundColor,
          color: cs.color,
        });
        n = n.parentElement;
      }
      results.push({ needle, chain });
    }
  }
  return results;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
