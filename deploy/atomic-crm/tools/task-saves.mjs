// A task ticked, ticked twice in a row (the second press does nothing while the first is being saved), ticked off again and postponed, really saved (the port only), with 300 ms added to every
// request: what is asked for after the press, when the page last changes, and that it then is as a new load shows it.
//   node deploy/atomic-crm/tools/task-saves.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv[2] ?? 'http://127.0.0.1:47360';
const DELAY = 300;
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? `: ${more}` : ''}`));
/** The lists as a person sees them: groups, rows, ticks. */
const lists = () => [...document.querySelectorAll('[data-task-group]')].filter((g) => g.checkVisibility()).map((g) => `${g.querySelector('p')?.innerText ?? ''}: ${[...g.querySelectorAll('[data-task-rows] > *')].filter((r) => r.checkVisibility()).map((r) => `${r.querySelector('[role=checkbox]').getAttribute('aria-checked') === 'true' ? '[x]' : '[ ]'} ${r.innerText.replace(/\s+/g, ' ')}`).join(' / ')}${[...g.querySelectorAll('[data-more]')].some((m) => m.checkVisibility()) ? ' +' : ''}`).join('\n');
for (const [route, phone] of [['/', false], ['/contacts/319/show', false], ['/contacts/319/show?tab=tasks', true], ['/tasks', true]]) {
	const context = await browser.newContext(phone ? { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true } : { viewport: { width: 1400, height: 900 } });
	await context.request.post(`${origin}/api/auth/login`, { data: { email: 'janedoe@atomic.dev', password: 'atomic-crm-demo' } });
	const page = await context.newPage();
	const errors = [];
	page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
	await page.goto(origin + route);
	await page.waitForTimeout(1500);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: DELAY, downloadThroughput: -1, uploadThroughput: -1 });
	let asked = [];
	page.on('request', (r) => /\/(api|_markless\/fragment)/.test(r.url()) && asked.push(`${r.method()} ${r.url().replace(origin, '').split('?')[0]}`));
	const run = async (what, act, saves, most, last, steps = 1) => {
		await page.evaluate((source) => {
			const look = new Function(`return (${source})()`);
			let was = look();
			let t0;
			window.__changes = [];
			for (const type of ['pointerdown']) addEventListener(type, () => (t0 ??= performance.now()), { capture: true, once: true });
			const frame = () => {
				const now = look();
				if (now !== was && t0 !== undefined) window.__changes.push(Math.round(performance.now() - t0));
				was = now;
				window.__frame = requestAnimationFrame(frame);
			};
			frame();
		}, lists.toString());
		asked = [];
		await act();
		await page.waitForTimeout(DELAY * 6 + 600);
		const changes = await page.evaluate(() => (cancelAnimationFrame(window.__frame), window.__changes));
		const wrote = asked.filter((a) => !a.startsWith('GET')).length;
		// The router fetches pages ahead again once a save is answered: those are not the page's own.
		const own = asked.filter((a) => a.startsWith('GET /api')).length;
		say(wrote === saves && own <= most, `${phone ? 'phone ' : ''}${route}: ${what}, asks for nothing it need not`, `${wrote} saved, ${own} read`);
		say(changes.length <= steps && (changes.at(-1) ?? 0) < last, `${phone ? 'phone ' : ''}${route}: ${what}, in one step, done once the save is answered`, changes.join(', ') || 'no change');
		const shown = await page.evaluate(lists);
		const fresh = await context.newPage();
		await fresh.goto(page.url());
		await fresh.waitForTimeout(900);
		const loaded = await fresh.evaluate(lists);
		await fresh.close();
		say(loaded === shown, `${phone ? 'phone ' : ''}${route}: ${what}, as a new load shows it`, loaded === shown ? '' : `\n  shown\n${shown}\n  loaded\n${loaded}`);
	};
	const box = page.locator('[data-task-rows] [role=checkbox]:visible').first();
	const press = phone ? () => box.tap() : () => box.click();
	await run('a task ticked', press, 1, 0, 620);
	await run('ticked off again', press, 1, 0, 620);
	await run('pressed twice in a row', async () => { await press(); await page.waitForTimeout(80); await box.dispatchEvent('click'); }, 1, 0, 620);
	await run('ticked off again', press, 1, 0, 620);
	for (const [menu, name] of [[0, 'Postpone to tomorrow'], [0, 'Postpone to next week']]) {
		const actions = page.getByRole('button', { name: 'task actions' }).nth(menu);
		await (phone ? actions.tap() : actions.click());
		await page.waitForTimeout(350);
		await run(name, () => { const item = page.getByRole('menuitem', { name }); return phone ? item.tap() : item.click(); }, 1, 0, 620);
	}
	say(!errors.length, `${phone ? 'phone ' : ''}${route}: no error in the page`, errors.join(' | '));
	await context.close();
}
console.log(failed ? `${failed} failed` : 'all as it must be');
await browser.close();
process.exit(failed ? 1 : 0);
