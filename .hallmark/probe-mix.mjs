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
await page.goto(`${target}/settings/organization?organizationId=org-KQJ4OXF3`,{waitUntil:'domcontentloaded',timeout:60000});
await page.waitForFunction(()=>document.body.innerText.includes('Acme Chain'),{timeout:120000,polling:1000});
await new Promise(r=>setTimeout(r,8000));
const info = await page.evaluate(() => {
  const h3=[...document.querySelectorAll('h3')].find(x=>x.textContent.trim()==='Product Mix');
  if(!h3) return 'no product mix heading';
  const panel=h3.closest('div.p-5,div[class*="p-5"]')||h3.parentElement.parentElement;
  const bar=panel.querySelector('[class*="h-2.5"]');
  if(!bar) return 'no bar';
  const segs=[...bar.children].map(s=>({cls:s.className,w:getComputedStyle(s).width,bg:getComputedStyle(s).backgroundColor}));
  return {barCls:bar.className, barH:getComputedStyle(bar).height, barW:getComputedStyle(bar).width, segs};
});
console.log(JSON.stringify(info,null,1));
await browser.close();
