// Adds, removes and moves rows in the lists of the contact, company, settings and profile forms, and reads what was saved.
// It writes: use a fresh copy of the seed.  node deploy/atomic-crm/tools/rows.mjs [origin]
import { launch } from './browser.mjs';
const O=process.argv[2]??'http://127.0.0.1:47360'; const b=await launch(); const c=await b.newContext({viewport:{width:1280,height:900}}); await c.route(/marmelab\.com|gravatar\.com|favicon\.show/,r=>r.abort()); const p=await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror',e=>console.log('  pageerror',p.url().replace(O,''),e.message.slice(0,200)));
await p.goto(O+'/login'); await p.getByLabel('Email').fill('janedoe@atomic.dev'); await p.getByLabel('Password').fill('atomic-crm-demo'); await p.getByRole('button',{name:'Sign in'}).click(); await p.waitForURL(u=>!/login/.test(u.href)); await p.waitForLoadState('networkidle');
const go=async r=>{await p.goto(O+r);await p.waitForLoadState('networkidle')}; const api=(q)=>p.evaluate(async q=>(await (await fetch('/api/rest/'+q)).json())[0],q);
let failed=0; const errors=[]; p.on('pageerror',e=>errors.push(e.message.slice(0,160)));
// `wanted`: what the step must say; what it says alone let a dead "Move up" pass for days.
const step=async(n,f,wanted)=>{try{const got=String(await f());const ok=wanted.test(got);if(!ok)failed++;console.log(ok?'ok  ':'FAIL',n,'→',got,ok?'':`(wanted ${wanted})`)}catch(e){failed++;console.log('FAIL',n,'→',e.message.split('\n')[0])}};
const rows=(l)=>l.locator('li').evaluateAll(a=>a.filter(e=>e.getClientRects().length).length);
await step('contact emails: add two, fill, remove the first, save',async()=>{await go('/contacts/17');const g=p.getByRole('group',{name:'Email addresses'});const n0=await rows(g);await g.getByRole('button',{name:'Add'}).click();await g.getByRole('button',{name:'Add'}).click();const n1=await rows(g);await g.getByPlaceholder('Email').nth(n0).fill('second@x.dev');await g.getByPlaceholder('Email').nth(n0+1).fill('third@x.dev');await g.locator('button.button-remove:visible').first().click();const n2=await rows(g);await p.getByRole('button',{name:'Save',exact:true}).click();await p.waitForURL(/show/);await p.waitForTimeout(600);return `${n0} → ${n1} → ${n2}; stored ${JSON.stringify((await api('contacts?id=eq.17')).email_jsonb.map(e=>e.email))}`},/^1 → 3 → 2; stored \["second@x\.dev","third@x\.dev"\]$/);
await step('contact emails: a new row has the focus as it is drawn, not a frame later', async () => {
	await go('/contacts/17');
	return p.evaluate(async () => {
		// Frames come late here: on a busy machine they do.
		const frame = requestAnimationFrame;
		window.requestAnimationFrame = (then) => frame((at) => setTimeout(() => then(at), 200));
		const list = document.querySelector('[data-list="email_jsonb"]');
		const add = list.closest('[role="group"]').querySelector('button[aria-label="Add"]');
		const drawn = new Promise((done) => new MutationObserver(done).observe(list, { childList: true }));
		add.focus();
		add.click();
		await drawn;
		await new Promise((done) => setTimeout(done));
		return `${list.children.length} rows, focus in ${[...list.children].indexOf(document.activeElement.closest('li')) + 1}`;
	});
}, /^3 rows, focus in 3$/);
await step('contact phones on a new contact: remove, add',async()=>{await go('/contacts/create');const g=p.getByRole('group',{name:'Phone numbers'});const a=await rows(g);await g.locator('button.button-remove:visible').first().click();const z=await rows(g);await g.getByRole('button',{name:'Add'}).click();return `${a} → ${z} → ${await rows(g)}`},/^1 → 0 → 1$/);
await step('company links: add, fill, save',async()=>{await go('/companies/52');const u=p.locator('.ra-input-context_links');const a=await rows(u);await u.getByRole('button',{name:'Add'}).click();const z=await rows(u);await u.locator('input').nth(a).fill('https://example.com/new');await p.getByRole('button',{name:'Save',exact:true}).click();await p.waitForURL(/show/);await p.waitForTimeout(600);return `${a} → ${z}; stored ${JSON.stringify((await api('companies?id=eq.52')).context_links)}`},/^0 → 1; stored \["https:\/\/example\.com\/new"\]$/);
await step('settings: add a sector, remove one, save',async()=>{await go('/settings');const u=p.locator('[data-list="companySectors"]');const scope=u.locator('..');const a=await rows(u.locator('..'));await scope.getByRole('button',{name:/Add/}).first().click();await p.waitForTimeout(200);const z=await rows(scope);await u.locator('li:not([hidden]) input[name$=".label"]').last().fill('Space');await u.locator('li').first().locator('button.button-remove:visible').click();await p.waitForTimeout(200);const y=await rows(scope);const first=await u.locator('li').first().locator('input:not([type=hidden])').first().inputValue();await p.getByRole('button',{name:'Save',exact:true}).click();await p.waitForTimeout(1500);const s=(await api('configuration?id=eq.1')).config.companySectors.map(x=>x.label);return `${a} → ${z} → ${y}; first shown "${first}"; stored ${s.length}: ${s[0]} … ${s.at(-1)}`},/^11 → 12 → 11; first shown "Consumer Discretionary"; stored 11: Consumer Discretionary … Space$/);
await step('settings: move a stage down and up, save',async()=>{await go('/settings');const u=p.locator('[data-list="dealStages"]');const v=()=>u.locator('li:not([hidden]) input[name$=".label"]').evaluateAll(a=>a.map(e=>e.value).slice(0,3).join(', '));const a=await v();await u.locator('li').nth(0).getByRole('button',{name:'Move down'}).click();await p.waitForTimeout(100);const z=await v();await u.locator('li').nth(2).getByRole('button',{name:'Move up'}).click();await p.waitForTimeout(100);const y=await v();await p.getByRole('button',{name:'Save',exact:true}).click();await p.waitForTimeout(1500);const s=(await api('configuration?id=eq.1')).config.dealStages.slice(0,3);return `${a} → ${z} → ${y}; stored ${s.map(x=>x.label+'='+x.value).join(', ')}`},/^Opportunity, Proposal Sent, In Negotiation → Proposal Sent, Opportunity, In Negotiation → Proposal Sent, In Negotiation, Opportunity; stored Proposal Sent=proposal-sent, In Negotiation=in-negociation, Opportunity=opportunity$/);
await step('profile: add a secondary email, save',async()=>{await go('/profile');await p.getByRole('button',{name:'Edit'}).click();const u=p.locator('.ra-input-secondary_emails');const a=await rows(u);await u.getByRole('button',{name:'Add'}).click();const z=await rows(u);await u.locator('input').nth(a).fill('jane2@x.dev');await p.getByRole('button',{name:'Save'}).click();await p.waitForTimeout(1200);return `${a} → ${z}; stored ${JSON.stringify((await api('sales?id=eq.1')).secondary_emails)}`},/^0 → 1; stored \["jane2@x\.dev"\]$/);
const clear = async (u) => { const ask = u.locator('ul + div button:visible').last(); await ask.click(); const dialog = p.getByRole('dialog', { name: 'Clear the list' }); await dialog.getByRole('button', { name: 'Cancel' }).click(); await p.waitForTimeout(250); const kept = await rows(u); await ask.click(); await dialog.getByRole('button', { name: 'Confirm' }).click(); await p.waitForTimeout(250); return `${kept} kept, ${await rows(u)} left, ${await u.locator('ul + div button:visible').count()} button`; };
await step('profile: a wrong address is refused, a row removed, saved', async () => {
	await go('/profile');
	await p.getByRole('button', { name: 'Edit' }).click();
	const u = p.locator('.ra-input-secondary_emails');
	await u.getByRole('button', { name: 'Add' }).click();
	const field = u.locator('li:visible input').last();
	await field.fill('no address');
	await p.getByRole('button', { name: 'Save' }).click();
	await p.waitForTimeout(300);
	const said = await u.getByText('Must be a valid email').filter({ visible: true }).count();
	await field.fill('late@x.dev');
	const after = await u.getByText('Must be a valid email').filter({ visible: true }).count();
	await u.locator('button.button-remove:visible').first().click();
	await p.getByRole('button', { name: 'Save' }).click();
	await p.waitForTimeout(1200);
	return `said ${said}, then ${after}; stored ${JSON.stringify((await api('sales?id=eq.1')).secondary_emails)}`;
}, /^said 1, then 0; stored \["late@x\.dev"\]$/);
await step('profile: the list cleared, once asked, saved', async () => {
	await go('/profile');
	await p.getByRole('button', { name: 'Edit' }).click();
	const said = await clear(p.locator('.ra-input-secondary_emails'));
	await p.getByRole('button', { name: 'Save' }).click();
	await p.waitForTimeout(1200);
	return `${said}; stored ${JSON.stringify((await api('sales?id=eq.1')).secondary_emails)}`;
}, /^1 kept, 0 left, 1 button; stored \[\]$/);
await step('company links: cleared, once asked, saved', async () => {
	await go('/companies/52');
	const said = await clear(p.locator('.ra-input-context_links'));
	await p.getByRole('button', { name: 'Save', exact: true }).click();
	await p.waitForURL(/show/);
	await p.waitForTimeout(600);
	return `${said}; stored ${JSON.stringify((await api('companies?id=eq.52')).context_links)}`;
}, /^1 kept, 0 left, 1 button; stored (\[\]|null)$/);
console.log(`${failed} failed; page errors: ${errors.join(' | ') || 'none'}`);
await b.close();
process.exit(failed || errors.length ? 1 : 0);
