// How fast the app feels, in about a minute: medians of what a person does, timed in the page itself, from the click to the
// frame that shows the result.
//   node deploy/atomic-crm/speed.mjs https://<the port's address>       asks for the password (or GATE=user:password)
//   node deploy/atomic-crm/speed.mjs http://127.0.0.1:47380              the same on this machine (cloudflare-local.sh start)
//   node deploy/atomic-crm/speed.mjs --demo                              page changes only, on the original's public demo
// It signs in as the made-up administrator and writes to the made-up data: a deal is renamed and named back, a card moved and
// moved back. The demo is only read, a dozen clicks. The demo keeps its data in the browser: no server and no database
// answer there, so it shows what the original's page changes cost without any network, not what its real set-up would.
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))('playwright');
const demo = process.argv.includes('--demo');
const origin = demo ? 'https://marmelab.com/atomic-crm-demo' : process.argv[2]?.replace(/\/$/, '');
if (!origin) {
	console.error('usage: speed.mjs <address> | --demo');
	process.exit(1);
}
let gate = process.env.GATE;
if (!demo && !gate && (await fetch(origin)).status === 401) {
	const ask = createInterface({ input: process.stdin, output: process.stderr });
	gate = `any:${await ask.question('Password of the deployment: ')}`;
	ask.close();
}
// A plain header: with httpCredentials Playwright switches the browser's cache off, which a visitor has (CACHE=off: as it was
// measured until 22 December 2026).
const credentials = !gate ? {} : process.env.CACHE === 'off' ? { httpCredentials: { username: gate.split(':')[0], password: gate.split(':').slice(1).join(':') } } : { extraHTTPHeaders: { authorization: `Basic ${btoa(gate)}` } };
const options = { viewport: { width: 1280, height: 800 }, ...credentials };
const browser = await chromium.launch();
const started = Date.now();
const times = new Map();
const refused = { rate: 0, failed: 0, asked: 0 };
const add = (what, ms) => times.set(what, [...(times.get(what) ?? []), ms]);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const watch = (page) => {
	page.on('response', (res) => {
		if (!res.url().startsWith(origin)) return;
		if (!/\/(build|assets|img|logos)\//.test(res.url())) refused.asked++;
		if (res.status() === 429) refused.rate++;
		else if (res.status() >= 500) refused.failed++;
	});
	return page;
};

/** Runs `act`, and answers the milliseconds from its first press to the frame after `shown` (a function of the page) holds. */
async function timed(page, act, shown, arg) {
	await page.evaluate(([source, value]) => {
		const holds = new Function(`return (${source})`)();
		window.__timed = new Promise((done) => {
			let start;
			const begin = (event) => (start ??= event.timeStamp);
			for (const type of ['click', 'pointerup']) addEventListener(type, begin, { capture: true, once: true });
			const look = () => {
				if (start !== undefined && holds(value)) requestAnimationFrame(() => done(performance.now() - start));
				else requestAnimationFrame(look);
			};
			look();
		});
	}, [shown.toString(), arg]);
	await act();
	return page.evaluate(() => Promise.race([window.__timed, new Promise((_, no) => setTimeout(() => no(new Error('not shown after 15 s')), 15_000))]));
}

/** What opens after a press, watched frame by frame until nothing in it changes for a second: when it was there, when each of its
 * parts was, when the last of it came, and how often it changed height or content on the way. Its opening animation counts for
 * nothing: heights are the layout's. */
async function watched(page, act, [region, address], parts) {
	await page.evaluate(([where, there, names]) => {
		const tests = Object.entries(names).map(([name, source]) => [name, new Function(`return (${source})`)()]);
		window.__watched = new Promise((done) => {
			const out = { first: 0, last: 0, jumps: 0, steps: 0, parts: {}, frames: [] };
			let [start, was, height] = [undefined, '', 0];
			addEventListener('click', (event) => (start ??= event.timeStamp), { capture: true, once: true });
			const began = performance.now();
			const look = () => {
				const now = performance.now();
				const el = start === undefined || !location.pathname.startsWith(there) ? null : [...document.querySelectorAll(where)].find((e) => e.getClientRects().length);
				if (el) {
					const at = Math.round(now - start);
					const text = el.innerText.replace(/\s+/g, ' ');
					const pictures = [...el.querySelectorAll('img')].filter((i) => i.getClientRects().length && i.complete && i.naturalWidth).length;
					const is = `${el.offsetHeight} high, ${el.scrollHeight} inside, ${text.length} characters, ${pictures} pictures`;
					if (!out.first) out.first = at;
					else if (is !== was) {
						out.steps++;
						if (el.offsetHeight !== height) out.jumps++;
					}
					if (is !== was) {
						out.last = at;
						out.frames.push([at, is]);
					}
					[was, height] = [is, el.offsetHeight];
					for (const [name, test] of tests) if (!(name in out.parts) && test(el, text)) out.parts[name] = at;
				}
				if ((out.first && now - start - out.last > 1000) || now - began > 12_000) done(out);
				else requestAnimationFrame(look);
			};
			look();
		});
	}, [region, address, parts]);
	await act();
	return page.evaluate(() => window.__watched);
}
const has = (words) => `(el, text) => ${words}.test(text)`;
const DEAL = { title: `(el) => Boolean(el.querySelector('h2')?.textContent.trim())`, details: has('/Stage \\S/'), contacts: `(el) => Boolean(el.querySelector('a[href*="/contacts/"]'))`, description: has('/Description \\S/'), notes: has('/added a note/') };
const opened = [];
/** Its last part counts, not its first. */
async function opens(page, what, act, region, parts) {
	const seen = await watched(page, act, region, parts);
	add(`${what}, complete`, seen.last);
	opened.push([what, seen]);
	if (process.env.FRAMES) console.log(what, JSON.stringify(seen, null, 1));
}

const seen = `(selector) => [...document.querySelectorAll(selector)].some((e) => e.getClientRects().length)`;
const SECTIONS = {
	Contacts: ['/contacts', 'a[href*="/contacts/"][href$="/show"]'],
	Companies: ['/companies', 'a[href*="/companies/"][href$="/show"]'],
	Deals: ['/deals', '[data-rfd-draggable-id]'],
	Dashboard: ['/', 'a[href*="/contacts/"][href$="/show"]'],
};
/** The section asked for is the page, and its first rows stand in it. */
const shownSection = `([path, selector]) => {
	const at = location.hash ? location.hash.slice(1).split('?')[0] : location.pathname.replace('/atomic-crm-demo', '');
	return (at.replace(/\\/$/, '') || '/') === path && (${seen})(selector);
}`;
const go = (page, name) => timed(page, () => page.getByRole('link', { name, exact: true }).first().click(), shownSection, SECTIONS[name]);
const TOUR = ['Contacts', 'Companies', 'Deals', 'Dashboard'];

async function pageChanges(page) {
	for (const name of TOUR) {
		await pause(1800);
		add('page change, after a pause', await go(page, name));
	}
	for (const name of [...TOUR, ...TOUR]) add('page change, at once', await go(page, name));
}

try {
	const context = await browser.newContext(options);
	const page = watch(await context.newPage());
	page.setDefaultTimeout(20_000);
	if (demo) {
		await page.goto(`${origin}/`);
		await page.getByRole('link', { name: 'Contacts', exact: true }).first().waitFor();
		await page.waitForFunction(new Function('value', `return (${shownSection})(value)`), SECTIONS.Dashboard);
		await pageChanges(page);
	} else {
		await page.goto(`${origin}/login`);
		await page.getByLabel('Email').fill('janedoe@atomic.dev');
		await page.getByLabel('Password').fill('atomic-crm-demo');
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((url) => !/login/.test(url.href));
		const storageState = await context.storageState();

		// A browser that has nothing kept but the session.
		for (const path of ['/', '/contacts', '/deals']) {
			const fresh = await browser.newContext({ ...options, storageState });
			const first = watch(await fresh.newPage());
			await first.goto(`${origin}${path}`, { waitUntil: 'load' });
			const { shown, answered } = await first.evaluate(() => new Promise((done) => {
				new PerformanceObserver((list) => done({ shown: list.getEntries().at(-1).startTime, answered: performance.getEntriesByType('navigation')[0].responseStart })).observe({ type: 'largest-contentful-paint', buffered: true });
			}));
			add('first load, the largest part shown', shown);
			add('first load, the server\'s first byte', answered);
			await fresh.close();
		}
		await page.goto(`${origin}/`);
		await pageChanges(page);

		const dialog = '[role="dialog"]';
		// Each on a page of its own: after a short look at the list, then pressed as soon as the list is there.
		for (const [look, at] of [['after a short look', 1500], ['at once', 0]]) {
			for (const nth of [1, 9]) {
				await page.goto(`${origin}/deals`, { waitUntil: 'commit' });
				const card = page.locator('[data-rfd-draggable-id]').nth(nth);
				await card.waitFor();
				await pause(at);
				await opens(page, `a deal's dialog, ${look}`, () => card.click(), [dialog, '/'], DEAL);
			}
		}
		await page.goto(`${origin}/contacts`);
		await pause(1500);
		await opens(page, "a contact's page, after a short look", () => page.locator(SECTIONS.Contacts[1]).nth(3).click(), ['main', '/contacts/'], { notes: has('/added a note/') });
		await opens(page, 'the task dialog', () => page.getByRole('button', { name: /add task/i }).first().click(), [dialog, '/'], { form: has('/Description/') });
		await page.goto(`${origin}/companies`);
		await pause(1500);
		await opens(page, "a company's page, after a short look", () => page.locator(SECTIONS.Companies[1]).nth(3).click(), ['main', '/companies/'], {});
		await page.goto(`${origin}/contacts`);
		await pause(1200);
		const field = page.locator('input[name="q"]').first();
		await field.click();
		await page.keyboard.type('kimberly', { delay: 90 });
		add('search, from Enter to the rows', await page.evaluate(() => {
			window.__timed = new Promise((done) => {
				let start;
				addEventListener('keydown', (event) => (start ??= event.timeStamp), { capture: true, once: true });
				const look = () => (start !== undefined && document.querySelectorAll('a[href*="/contacts/"][href$="/show"]').length === 1 ? done(performance.now() - start) : requestAnimationFrame(look));
				look();
			});
		}).then(() => page.keyboard.press('Enter')).then(() => page.evaluate(() => window.__timed)));
		await field.fill('');
		await page.keyboard.press('Enter');
		await pause(800);

		await go(page, 'Deals');
		for (let i = 0; i < 2; i++) {
			await pause(500);
			await page.locator('[data-rfd-draggable-id]').nth(i).click();
			const edit = page.locator(dialog).getByRole('link', { name: /edit/i }).or(page.locator(dialog).getByRole('button', { name: /^edit/i })).first();
			await edit.click();
			const name = page.locator(dialog).getByLabel(/^Name/);
			await name.waitFor();
			const old = await name.inputValue();
			for (const text of [`${old} (timed)`, old]) {
				if (text === old) {
					await page.locator('[data-rfd-draggable-id]', { hasText: `${old} (timed)` }).click();
					await edit.click();
					await name.waitFor();
				}
				await name.fill(text);
				add('save a deal, until the board shows it', await timed(page, () => page.locator(dialog).getByRole('button', { name: 'Save', exact: true }).click(), `(text) => [...document.querySelectorAll('[data-rfd-draggable-id]')].some((e) => e.getClientRects().length && e.textContent.includes(text) && (text.endsWith('(timed)') || !e.textContent.includes('(timed)')))`, text));
				await pause(700);
				if (await page.locator(dialog).count()) await page.keyboard.press('Escape');
				await page.locator(dialog).waitFor({ state: 'detached' });
			}
		}

		const column = (stage) => page.locator(`[data-rfd-droppable-id="${stage}"]`);
		for (const [from, to] of [['opportunity', 'won'], ['won', 'opportunity']]) {
			// A board of its own for each move, so that every one starts from the same state.
			await page.goto(`${origin}/deals`);
			await column(to).waitFor();
			await pause(1500);
			const card = column(from).locator('[data-rfd-draggable-id]').first();
			const id = await card.getAttribute('data-rfd-draggable-id');
			const [box, target] = [await card.boundingBox(), await column(to).boundingBox()];
			let open = 0;
			let last = 0;
			const saves = (request) => request.method() === 'PATCH';
			const began = (request) => saves(request) && open++;
			const ended = (request) => saves(request) && (open--, (last = Date.now()));
			page.on('request', began);
			page.on('requestfinished', ended);
			page.on('requestfailed', ended);
			await page.mouse.move(box.x + 20, box.y + 10);
			await page.mouse.down();
			await page.mouse.move(box.x + 40, box.y + 30, { steps: 5 });
			await page.mouse.move(target.x + 30, target.y + 10, { steps: 12 });
			let dropped;
			add('move a deal, until the card stands there', await timed(page, () => ((dropped = Date.now()), page.mouse.up()), `([to, id]) => Boolean(document.querySelector('[data-rfd-droppable-id="' + to + '"] [data-rfd-draggable-id="' + id + '"]'))`, [to, id]));
			await pause(300);
			for (let i = 0; i < 100 && open > 0; i++) await pause(50);
			add('move a deal, until all is saved', last - dropped);
			for (const [type, listener] of [['request', began], ['requestfinished', ended], ['requestfailed', ended]]) page.off(type, listener);
		}

		await go(page, 'Contacts');
		for (const name of ['Cold', 'Warm', 'Hot']) {
			await pause(700);
			const button = page.getByRole('button', { name: new RegExp(`^${name}\\b`) }).first();
			const before = await page.locator('main, body').first().evaluate((e) => [...e.querySelectorAll('a[href*="/contacts/"][href$="/show"]')].map((a) => a.getAttribute('href')).join());
			add('filter contacts', await timed(page, () => button.click(), `(before) => { const now = [...document.querySelectorAll('a[href*="/contacts/"][href$="/show"]')].map((a) => a.getAttribute('href')).join(); return now !== '' && now !== before; }`, before));
			// The next filter starts from the whole list.
			await button.click();
		}
	}
} catch (error) {
	// What was measured before it is still worth reading.
	console.error(`STOPPED: ${error.message.split('\n').slice(0, 4).join(' ')}`);
	process.exitCode = 1;
} finally {
	await browser.close();
}

const median = (list) => [...list].sort((a, b) => a - b)[(list.length - 1) >> 1];
console.log(`\n${origin}\n${'what'.padEnd(44)}median    fastest  slowest  times`);
for (const [what, list] of times) console.log(`${what.padEnd(44)}${`${Math.round(median(list))} ms`.padEnd(10)}${String(Math.round(Math.min(...list))).padEnd(9)}${String(Math.round(Math.max(...list))).padEnd(9)}${list.length}`);
if (opened.length) console.log('\nwhat opens, in ms after the press: when it is there, each part, the last change; how often it changed height, and content, on the way');
for (const [what, { first, last, jumps, steps, parts }] of opened) console.log(`${what.padEnd(44)}there ${first}; ${Object.entries(parts).map(([name, at]) => `${name} ${at}`).join(', ') || '-'}; complete ${last}; ${jumps} jumps, ${steps} changes`);
console.log(`\n${((Date.now() - started) / 1000).toFixed(0)} s, ${demo ? 'read only' : `${refused.asked} requests the Worker answered`}${refused.rate ? `; ${refused.rate} REFUSED BY THE RATE LIMIT (429): the figures above are not to be trusted` : ''}${refused.failed ? `; ${refused.failed} FAILED (5xx)` : ''}`);
if (demo) console.log('The demo answers from data in the browser: no server or database is asked, so these are its best case, not a like-for-like race.');
