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
const target = process.argv[2] || 'https://visibleshelf.store';
const out = '.hallmark/org-before'; mkdirSync(out,{recursive:true});
const cookies=[];
for (const line of readFileSync('.hallmark/staging-auth0-cookie.txt','utf8').split(/\r?\n/)) {
  const m=line.match(/^(\w+):"?([^"\n]+)"?\s*$/);
  if (m) cookies.push({name:m[1],value:decodeURIComponent(m[2]),domain:new URL(target).hostname,path:'/'});
}
try{ const s=readFileSync('.hallmark/prd-session-cookie.txt','utf8').trim(); if(s) cookies.push({name:'__session',value:s,domain:new URL(target).hostname,path:'/'});}catch{}
const chrome=process.env.CHROME_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const browser=await puppeteer.launch({executablePath:chrome,headless:true});

const tabs=['overview','locations','propagation','capabilities','team','commerce','billing'];
async function shoot(width,height,suffix){
  const page=await browser.newPage();
  for (const c of cookies) await page.setCookie(c);
  await page.setViewport({width,height,deviceScaleFactor:1});
  await page.evaluateOnNewDocument(()=>{try{localStorage.setItem('tenantId','tid-042hi7ju');}catch{}});
  await page.goto(`${target}/settings/organization?organizationId=org-KQJ4OXF3`,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>document.body.innerText.includes('Acme Chain'),{timeout:120000,polling:1000});
  await new Promise(r=>setTimeout(r,8000)); // let panels settle
  for (const tab of tabs){
    if(tab!=='overview'){
      const clicked = await page.evaluate((t)=>{
        const btns=[...document.querySelectorAll('button')];
        const b=btns.find(x=>x.textContent.trim().toLowerCase()===t);
        if(b){b.click();return true} return false;
      },tab);
      if(!clicked){console.log('tab not found:',tab);continue}
      await new Promise(r=>setTimeout(r,5000));
    }
    await page.screenshot({path:join(out,`org-${tab}-${suffix}.png`),fullPage:true});
    console.log('shot',`org-${tab}-${suffix}.png`);
  }
  await page.close();
}
await shoot(1440,900,'desktop');
await shoot(390,844,'phone');
await browser.close();
console.log('done');
