// Presses on a list that follow each other quickly, and what stays the same element while the list changes: the same on both sides.
// The original is the one without what the port leaves out (local.sh old-without-left-out).
//   node deploy/atomic-crm/tools/list-presses.mjs [http://127.0.0.1:47360]
// `WAIT` ms are added to every answer, 60 where nothing is said, and 150 more to the port's pages.
import { launch } from './browser.mjs';

const port = process.argv[2] ?? 'http://127.0.0.1:47360';
const old = process.env.OLD ?? 'http://localhost:47351/#';
const WAIT = Number(process.env.WAIT ?? 60);
const browser = await launch();

async function side(origin) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: 'UTC' });
	const page = await context.newPage();
	page.setDefaultTimeout(10_000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await context.route(/\/(rest|api|_markless)\//, async (route) => {
		// The port's page comes after its rows, which it shows by themselves (lib/list-ahead.ts).
		const page = /\/_markless\//.test(route.request().url()) && !route.request().headers()['x-atomic-only-rows'];
		await new Promise((ok) => setTimeout(ok, page ? WAIT + 150 : WAIT));
		await route.continue().catch(() => {});
	});
	const open = async (path, stored) => {
		await page.evaluate((stored) => {
			for (const key of Object.keys(localStorage)) if (/listParams|selectedIds/.test(key)) localStorage.removeItem(key);
			for (const [key, value] of Object.entries(stored ?? {})) localStorage.setItem(`RaStoreCRM.${key}.listParams`, JSON.stringify(value));
		}, stored);
		await page.goto('about:blank');
		await page.goto(origin + path);
		await page.locator('nav[aria-label="pagination"] li').first().waitFor();
		await page.waitForTimeout(1500);
	};
	const settled = () => page.waitForTimeout(1200 + 6 * WAIT);
	const address = () => decodeURIComponent(page.url().replace(origin, ''));
	const range = () => page.evaluate(() => document.querySelector('nav[aria-label="pagination"]').previousElementSibling.textContent.trim());
	/** Presses these one after another, `gap` ms apart, wherever they then are. */
	const quick = (names, gap) =>
		page.evaluate(
			async ([names, gap]) => {
				for (const name of names) {
					[...document.querySelectorAll('main button, main nav a')].find((el) => (el.getAttribute('aria-label') ?? el.textContent).trim() === name)?.click();
					await new Promise((ok) => setTimeout(ok, gap));
				}
			},
			[names, gap],
		);
	const link = (name) => page.locator('header').getByRole('link', { name, exact: true }).click();
	return { page, open, settled, address, range, quick, link };
}

const CASES = [
	...[20, 50, 100, 200].flatMap((gap) => [
		[`contacts: Next twice, ${gap} ms apart`, async (s) => (await s.open('/contacts'), await s.quick(['Go to next page', 'Go to next page'], gap), await s.settled(), [s.address(), await s.range()])],
		[`companies: Next twice, ${gap} ms apart`, async (s) => (await s.open('/companies'), await s.quick(['Go to next page', 'Go to next page'], gap), await s.settled(), [s.address(), await s.range()])],
		[`contacts: a status and a tag, ${gap} ms apart`, async (s) => (await s.open('/contacts'), await s.quick(['Cold Cold', 'influencer'], gap), await s.settled(), [s.address(), await s.range()])],
		[`companies: a size and a sector, ${gap} ms apart`, async (s) => (await s.open('/companies'), await s.quick(['1 employee', 'Industrials'], gap), await s.settled(), [s.address(), await s.range()])],
	]),
	['a number, then another before the first is there', async (s) => (await s.open('/contacts'), await s.quick(['5', '20'], 30), await s.settled(), [s.address(), await s.range()])],
	['a filter, then page 3 at once', async (s) => (await s.open('/contacts'), await s.quick(['Cold Cold'], 200 + 2 * WAIT), await s.quick(['3'], 0), await s.settled(), [s.address(), await s.range()])],
	[
		'a filter: the pager and its select are the same elements, the numbers that stay too',
		async (s) => {
			await s.open('/contacts');
			await s.page.evaluate(() => {
				const pager = document.querySelector('nav[aria-label="pagination"]');
				window.were = { pager, list: pager.querySelector('ul'), select: pager.parentElement.querySelector('[role="combobox"]'), one: [...pager.querySelectorAll('a')].find((a) => a.textContent === '1') };
			});
			await s.quick(['Cold Cold'], 0);
			await s.settled();
			return s.page.evaluate(() => Object.fromEntries(Object.entries(window.were).map(([name, el]) => [name, el.isConnected])));
		},
	],
	[
		'rows per page: chosen, the select has the focus',
		async (s) => {
			await s.open('/contacts');
			await s.page.locator('main [role="combobox"]').click();
			await s.page.getByRole('option', { name: '10', exact: true }).click();
			await s.settled();
			return [s.address(), await s.range(), await s.page.evaluate(() => document.activeElement.getAttribute('role') + document.activeElement.textContent)];
		},
	],
	[
		'the list as it comes has the plain address, from its link and typed',
		async (s) => {
			const plain = { filter: {}, order: 'DESC', page: 1, perPage: 25, sort: 'last_seen' };
			await s.open('/companies', { contacts: plain });
			await s.link('Contacts');
			await s.settled();
			const linked = s.address();
			await s.open('/contacts', { contacts: plain });
			return [linked, s.address()];
		},
	],
	['a list left on page 2 comes back to it', async (s) => (await s.open('/companies', { contacts: { filter: {}, order: 'DESC', page: 2, perPage: 25, sort: 'last_seen' } }), await s.link('Contacts'), await s.settled(), [s.address(), await s.range()])],
	[
		'an open menu is read right after its button',
		async (s) => {
			await s.open('/contacts');
			const read = async (selector) => {
				await s.page.locator(selector).click();
				await s.page.waitForTimeout(400);
				const lines = (await s.page.locator('body').ariaSnapshot()).split('\n').map((line) => line.trim().replace(/:$/, ''));
				const at = lines.findIndex((line) => /\[expanded\]/.test(line));
				const named = await s.page.evaluate((selector) => {
					const id = document.querySelector(selector).getAttribute('aria-controls');
					return document.getElementById(id)?.getAttribute('role');
				}, selector);
				await s.page.keyboard.press('Escape');
				await s.page.waitForTimeout(400);
				return [lines.slice(at, at + 4), named, await s.page.evaluate(() => document.querySelectorAll('[aria-owns]:not([aria-owns=""])').length)];
			};
			return [await read('main [role="combobox"]'), await read('main [data-slot="dropdown-menu-trigger"]')];
		},
	],
	[
		'the bar of ticked contacts comes before the pager',
		async (s) => {
			await s.open('/contacts');
			await s.page.getByRole('checkbox').first().click();
			await s.page.waitForTimeout(500);
			return s.page.evaluate(() => {
				const bar = [...document.querySelectorAll('main span')].find((el) => /selected$/.test(el.textContent));
				return Boolean(bar.compareDocumentPosition(document.querySelector('nav[aria-label="pagination"]')) & Node.DOCUMENT_POSITION_FOLLOWING);
			});
		},
	],
	['no picture of an empty list in a list that has rows', async (s) => (await s.open('/contacts'), s.page.evaluate(() => document.querySelectorAll('img[src*="empty.svg"]').length))],
];

const [a, b] = [await side(old), await side(port)];
let bad = 0;
for (const [name, run] of CASES) {
	const said = [];
	for (const s of [a, b]) said.push(JSON.stringify(await run(s).catch((error) => `failed: ${error.message.split('\n')[0]}`)));
	const same = said[0] === said[1] && !said[0].includes('failed:');
	if (!same) bad++;
	console.log(`${same ? 'same ' : 'APART'} ${name}${same ? '' : `\n      original ${said[0]}\n      port     ${said[1]}`}`);
}
await browser.close();
console.log(`list-presses: ${CASES.length - bad} the same, ${bad} apart`);
process.exit(bad ? 1 : 0);
