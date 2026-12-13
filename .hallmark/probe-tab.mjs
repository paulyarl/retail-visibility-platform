import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
let puppeteer = null;
for (const n of ['puppeteer-core','puppeteer']) {
  try { puppeteer = (await import(pathToFileURL(createRequire(join(process.cwd(),'noop.js')).resolve(n)).href)).default; } catch {}
  if (puppeteer) break;
}
if (!puppeteer) { const g = dirname(execSync('npm root -g',{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());
  for (const n of ['puppeteer-core','puppeteer']) { try { puppeteer=(await import(pathToFileURL(createRequire(join(g,'noop.js')).resolve(n)).href)).default; } catch {} if(puppeteer) break; } }
const target='http://localhost:3000';
const cookies=[];
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt','utf8').split(/\r?\n/)) {
  const m=line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) cookies.push({name:m[1],value:decodeURIComponent(m[2]),domain:'localhost',path:'/'});
}
try{ const s=readFileSync('.hallmark/session-cookie.txt','utf8').trim(); if(s) cookies.push({name:'__session',value:s,domain:'localhost',path:'/'});}catch{}
const browser=await puppeteer.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const page=await browser.newPage();
for (const c of cookies) await page.setCookie(c);
await page.setViewport({width:1440,height:900});
await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('tenantId','tid-042hi7ju');}catch{}});
// 1. load with ?tab=locations -> locations tab should be active
await page.goto(`${target}/settings/organization?organizationId=org-KQJ4OXF3&tab=locations`,{waitUntil:'domcontentloaded',timeout:60000});
await page.waitForFunction(()=>document.body.innerText.includes('Acme Chain'),{timeout:120000,polling:1000});
await new Promise(r=>setTimeout(r,8000));
const r1 = await page.evaluate(() => ({
  url: location.search,
  selected: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim(),
  hasTable: !!document.querySelector('.vs-org-table'),
}));
// 2. click Team tab -> URL should gain tab=team
await page.evaluate(() => {
  const b=[...document.querySelectorAll('[role="tab"]')].find(x=>x.textContent.trim().toLowerCase()==='team');
  if(b) b.click();
});
await new Promise(r=>setTimeout(r,3000));
const r2 = await page.evaluate(() => ({ url: location.search, selected: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent.trim() }));
console.log(JSON.stringify({r1,r2},null,1));
await browser.close();
