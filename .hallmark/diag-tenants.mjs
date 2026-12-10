import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
let puppeteer=null;
try { puppeteer=(await import(pathToFileURL(createRequire(join(process.cwd(),'noop.js')).resolve('puppeteer-core')).href)).default; } catch(e){ console.error('local import err',e.message) }
if(!puppeteer){ const g=dirname(execSync('npm root -g',{encoding:'utf8'}).trim()); puppeteer=(await import(pathToFileURL(createRequire(join(g,'noop.js')).resolve('puppeteer-core')).href)).default; }
const target='http://localhost:3000';
const cookies=[];
for(const line of readFileSync('.hallmark/staging-auth0-cookie.txt','utf8').split(/\r?\n/)){
 const m=line.match(/^(\w+):"?([^"\n]+)"?\s*$/); if(m) cookies.push({name:m[1],value:decodeURIComponent(m[2]),domain:new URL(target).hostname,path:'/'});
}
try{const sess=readFileSync('.hallmark/prd-session-cookie.txt','utf8').trim(); if(sess)cookies.push({name:'__session',value:sess,domain:new URL(target).hostname,path:'/'});}catch{}
console.log('cookies',cookies.map(c=>[c.name,c.value.length,c.domain]));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const page=await browser.newPage();
for(const c of cookies) await page.setCookie(c);
await page.setViewport({width:1440,height:900});
await page.evaluateOnNewDocument(() => { try { window.localStorage.clear(); } catch {} });
page.on('response',async r=>{ if(r.url().includes('/api/auth/me')||r.url().includes('/auth/login')||r.url().endsWith('/tenants')) console.log('resp',r.status(),r.url()); });
page.on('console',m=>{ const t=m.text(); if(t.includes('Auth')||t.includes('error')||t.includes('Failed')) console.log('console',m.type(),t.slice(0,300)); });
page.on('pageerror',e=>console.log('pageerror',e.message));
await page.goto(target+'/tenants',{waitUntil:'domcontentloaded',timeout:60000});
await new Promise(r=>setTimeout(r,10000));
console.log('url',page.url());
console.log('state',await page.evaluate(()=>({cookie:document.cookie,title:document.title,h1:document.querySelector('h1')?.textContent,text:document.body.innerText.slice(0,600),rows:document.querySelectorAll('tbody tr').length,actions:document.querySelectorAll('tbody tr button[aria-label="More actions"]').length,allButtons:document.querySelectorAll('button').length,loading:document.body.innerText.includes('Loading')})) );
await page.screenshot({path:'.hallmark/staging-verify/diag-tenants.png'});
await browser.close();
