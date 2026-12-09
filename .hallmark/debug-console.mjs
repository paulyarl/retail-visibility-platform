import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const puppeteer=(await import(pathToFileURL('C:/Users/pauly/AppData/Roaming/npm/node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js').href)).default;
const chrome='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if(!existsSync(chrome)) throw new Error('no edge');
for (const withCookie of [false,true]) {
 const browser=await puppeteer.launch({executablePath:chrome,headless:true});
 const p=await browser.newPage();
 const logs=[];
 p.on('console',m=>logs.push(['console',m.type(),m.text()]));
 p.on('pageerror',e=>logs.push(['pageerror','error',e.message]));
 p.on('requestfailed',r=>logs.push(['requestfailed','error',r.url()+' '+(r.failure()?.errorText||'')]));
 p.on('response',r=>{ if(r.status()>=400) logs.push(['response','error',r.status()+' '+r.url()]); });
 if(withCookie) await p.setCookie({name:'auth0_email',value:'redesign-verify@example.com',domain:'localhost',path:'/'});
 await p.setViewport({width:1440,height:900,deviceScaleFactor:1});
 await p.goto('http://localhost:3000/directory',{waitUntil:'networkidle2',timeout:45000}).catch(e=>logs.push(['goto','error',e.message]));
 await new Promise(r=>setTimeout(r,5000));
 const overlay=await p.evaluate(()=>{
  const text=(n)=>n?.textContent||'';
  const hosts=[...document.querySelectorAll('*')].filter(e=>e.shadowRoot);
  const shadow=hosts.map(h=>({tag:h.tagName,id:h.id,cls:h.className,text:text(h.shadowRoot).slice(0,1000)}));
  return {hosts:shadow,body:document.body.innerText.slice(-1000)};
 }).catch(e=>({err:e.message}));
 console.log('\nWITHCOOKIE',withCookie,'LOGS');
 for(const x of logs) console.log(x.join(' | '));
 console.log('OVERLAY',JSON.stringify(overlay,null,2).slice(0,4000));
 await browser.close();
}
