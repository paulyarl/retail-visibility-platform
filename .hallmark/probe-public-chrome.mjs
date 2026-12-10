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
await page.setViewport({ width: 1440, height: 900 });
await page.goto('http://localhost:3000/', { waitUntil: 'networkidle2', timeout: 60000 });
const m = await page.evaluate(() => {
 const out={};
 for (const sel of ['.vs-public-brand','.vs-public-nav a','.vs-public-chrome-action-secondary','.vs-public-chrome-action-primary']) {
  const el=document.querySelector(sel); if(!el){out[sel]='missing';continue}
  const cs=getComputedStyle(el);
  out[sel]={color:cs.color,background:cs.backgroundColor,display:cs.display,minHeight:cs.minHeight,fontWeight:cs.fontWeight,className:el.className};
 }
 out.vars={
  ink:getComputedStyle(document.documentElement).getPropertyValue('--vs-ink'),
  ink2:getComputedStyle(document.documentElement).getPropertyValue('--vs-ink-2'),
  white:getComputedStyle(document.documentElement).getPropertyValue('--vs-white'),
 }
 return out;
});
console.log(JSON.stringify(m,null,2));
await browser.close();
