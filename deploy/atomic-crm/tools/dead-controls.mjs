// Clicks controls that look right and may do nothing: prints DEAD for one whose click sends no request, changes nothing
// on the page, and opens no file chooser, download or address. The port only (it signs in and clicks for real).
//   node deploy/atomic-crm/tools/dead-controls.mjs [origin]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const O=process.argv[2]??'http://127.0.0.1:47360'; const b=await chromium.launch(); const c=await b.newContext({viewport:{width:1280,height:800}}); await c.route(/marmelab\.com|gravatar\.com|favicon\.show/,r=>r.abort()); const p=await c.newPage(); p.setDefaultTimeout(5000); const errs=[]; p.on('pageerror',e=>errs.push(e.message.slice(0,200)));
await p.goto(O+'/login'); await p.getByLabel('Email').fill('janedoe@atomic.dev'); await p.getByLabel('Password').fill('atomic-crm-demo'); await p.getByRole('button',{name:'Sign in'}).click(); await p.waitForURL(u=>!/login/.test(u.href)); await p.waitForLoadState('networkidle');
// suspects: does a click do anything at all (requests, DOM, file chooser, download, address)?
const suspects=[['/contacts','Import CSV'],['/contacts','Export'],['/companies','Import CSV'],['/companies','Export'],['/deals','Import CSV'],['/deals','Export'],['/sales','Export'],['/contacts/17/show','Edit note'],['/contacts/17','Change'],['/companies/52','Change'],['/profile','Change'],['/settings','Change']];
for(const [r,name] of suspects){await p.goto(O+r);await p.waitForLoadState('networkidle');const x=p.getByRole('button',{name,exact:name!=='Import CSV'&&name!=='Export'}).first();if(!await x.count()){console.log('----',r,name,'not on the page');continue}
 let did=[];const on=q=>did.push('request');const dl=()=>did.push('download');const fc=()=>did.push('file chooser');p.on('request',on);p.on('download',dl);p.on('filechooser',fc);
 await p.evaluate(()=>{window.__n=0;new MutationObserver(m=>window.__n+=m.length).observe(document.body,{subtree:true,childList:true,attributes:true})});const u=p.url();
 await x.click({force:true}).catch(e=>did.push('click failed: '+e.message.split('\n')[0]));await p.waitForTimeout(900);const n=await p.evaluate(()=>window.__n);if(n)did.push('page changed');if(p.url()!==u)did.push('address');p.off('request',on);p.off('download',dl);p.off('filechooser',fc);console.log(did.length?'does ':'DEAD ',r,name,did.join(', '))}
console.log('errors',errs); await b.close();
