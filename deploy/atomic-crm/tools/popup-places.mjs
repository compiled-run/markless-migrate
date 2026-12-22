// SLOW=400 delays every script by that many ms.
// Opens every menu, select and picker of the desktop pages once from a fresh load and prints AWAY for one that is not
// beside its trigger, BLOCKED for one that cannot be clicked, and one that Escape does not close.  node deploy/atomic-crm/tools/popup-places.mjs [origin]
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../../package.json', import.meta.url));
const { chromium } = require('playwright');
const O=process.argv[2]??'http://127.0.0.1:47360'; const b=await chromium.launch(); const c=await b.newContext({viewport:{width:1280,height:900}}); await c.route(/marmelab\.com|gravatar\.com|favicon\.show/,r=>r.abort()); if (process.env.SLOW) await c.route('**/build/**', async (r) => (await new Promise((done) => setTimeout(done, Number(process.env.SLOW))), r.continue())); const p=await c.newPage(); p.setDefaultTimeout(4000);
await p.goto(O+'/login'); await p.getByLabel('Email').fill('janedoe@atomic.dev'); await p.getByLabel('Password').fill('atomic-crm-demo'); await p.getByRole('button',{name:'Sign in'}).click(); await p.waitForURL(u=>!/login/.test(u.href)); await p.waitForLoadState('networkidle');
const T='[aria-haspopup]'; let n=0,bad=0;
for(const r of ['/','/contacts','/contacts/17/show','/contacts/17','/companies','/companies/52/show','/companies/52','/deals','/deals/2','/deals/create','/settings','/sales','/profile']){ await p.goto(O+r); await p.waitForLoadState('networkidle'); const total=await p.locator(T).count(); const seen=new Set();
 for(let i=0;i<total;i++){const t=p.locator(T).nth(i); if(!await t.isVisible().catch(()=>false)) continue; const name=await t.evaluate(e=>(e.getAttribute('aria-label')??e.textContent).trim().slice(0,24)||e.id); if(seen.has(name))continue; seen.add(name);
  try{await t.click({timeout:1500})}catch(e){ if(await p.locator('[role=dialog][data-slot=dialog-content]').count()) continue; bad++; console.log('BLOCKED',r,name); await p.goto(O+r); await p.waitForLoadState('networkidle'); continue} await p.waitForTimeout(350);
  const m=await t.evaluate(e=>{const a=e.getBoundingClientRect(); const pop=[...document.querySelectorAll('[data-slot="dropdown-menu-content"],[data-slot="select-content"],[data-slot="popover-content"]')].filter(x=>x.getClientRects().length).at(-1); if(!pop)return null; const q=pop.getBoundingClientRect(); const dx=Math.max(0,q.left-a.right,a.left-q.right), dy=Math.max(0,q.top-a.bottom,a.top-q.bottom); return {dx:Math.round(dx),dy:Math.round(dy),start:Math.round(q.left-a.left),end:Math.round(a.right-q.right),out:q.right>innerWidth||q.left<0||q.top<0||q.bottom>innerHeight}});
  n++; if(!m) console.log('none ',r,name); else if(m.dx>0||m.dy>12||m.out){bad++; console.log('AWAY ',r,name,JSON.stringify(m))}
  await p.keyboard.press('Escape'); await p.waitForTimeout(250); if(await p.evaluate(()=>[...document.querySelectorAll('[data-slot="dropdown-menu-content"],[data-slot="select-content"],[data-slot="popover-content"]')].some(x=>x.getClientRects().length))){bad++; console.log('OPEN AFTER ESCAPE',r,name); await p.goto(O+r); await p.waitForLoadState('networkidle')} }
}
console.log(`${n} popups opened, ${bad} away from their trigger, blocked, or open after Escape`); await b.close();
