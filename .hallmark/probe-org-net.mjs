import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
import { readFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
let puppeteer = null;
for (const n of ['puppeteer-core','puppeteer']) {
  try { puppeteer = (await import(pathToFileURL(createRequire(join(process.cwd(),'noop.js')).resolve(n)).href)).default; } catch {}
  if (puppeteer) break;
}
if (!puppeteer) {
  const g = dirname(execSync('npm root -g',{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim());
  for (const n of ['puppeteer-core','puppeteer']) { try { puppeteer=(await import(pathToFileURL(createRequire(join(g,'noop.js')).resolve(n)).href)).default; } catch {} if(puppeteer) break; }
}
if (!puppeteer) { console.error('no puppeteer'); process.exit(1); }
const target='https://visibleshelf.store';
const out='.hallmark/org-before'; mkdirSync(out,{recursive:true});
const cookies=[];
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt','utf8').split(/\r?\n/)) {
  const m=line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) cookies.push({name:m[1],value:decodeURIComponent(m[2]),domain:new URL(target).hostname,path:'/'});
}
try{ const s=readFileSync('.hallmark/prd-session-cookie.txt','utf8').trim(); if(s) cookies.push({name:'__session',value:s,domain:new URL(target).hostname,path:'/'});}catch{}
const chrome=process.env.CHROME_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await puppeteer.launch({executablePath:chrome,headless:true});
const page=await browser.newPage();
for (const c of cookies) await page.setCookie(c);
await page.setViewport({width:1440,height:900});
await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('tenantId','tid-042hi7ju');}catch{}});
const pending=new Set();
page.on('request',r=>{const u=r.url(); if(u.includes('/api/')){pending.add(u); console.log('REQ>',u.slice(0,140));}});
page.on('response',r=>{const u=r.url(); if(u.includes('/api/')){pending.delete(u); console.log('RES<',r.status(),u.slice(0,140));}});
page.on('requestfailed',r=>{const u=r.url(); if(u.includes('/api/')){pending.delete(u); console.log('FAIL<',u.slice(0,140),r.failure()?.errorText);}});
await page.goto(`${target}/settings/organization?organizationId=org-KQJ4OXF3`,{waitUntil:'domcontentloaded',timeout:60000});
for (let i=0;i<12;i++){
  await new Promise(r=>setTimeout(r,5000));
  const txt=await page.evaluate(()=>{const m=document.body.innerText; return m.includes('Acme')?'ACME':(m.includes('Restricted')?'DENIED':(m.slice(0,80).replace(/\n/g,'|')))});
  console.log(`t+${(i+1)*5}s pending=${pending.size} body=${txt}`);
  if(txt==='ACME'||txt==='DENIED') break;
}
await page.screenshot({path:join(out,'org-dashboard-desktop.png'),fullPage:true});
await browser.close();
