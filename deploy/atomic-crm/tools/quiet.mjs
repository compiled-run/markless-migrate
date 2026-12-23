// Presses that change nothing, or change something softly, both sides: the tab one is on already (what was loaded into it stays, and
// nothing is asked for again), a press that something else stopped (the page stays), and the theme's menu, which changes its colours
// as it fades.
//   node deploy/atomic-crm/tools/quiet.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';
import { HOSTS } from './pictures.mjs';

const origin = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:47360';
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', origin]];
const browser = await launch();
/** Data asked for, or a page of the port, by the press alone: not what is asked ahead of the links that come into view. */
const reads = async (page, of, act) => {
	const seen = [];
	const see = (r) => ['fetch', 'xhr'].includes(r.resourceType()) && of.test(r.url()) && seen.push(r.url());
	page.on('request', see);
	await act();
	await page.waitForTimeout(1200);
	page.off('request', see);
	return seen.length;
};
const CASES = {
	'the tab one is on: what "Load more activity" brought stays': async (page, at) => {
		await page.goto(`${at}/companies/52/show`);
		const rows = page.locator('main').getByText(/12\/\d+\/2026|11\/\d+\/2026|10\/\d+\/2026/);
		await page.getByText('Load more activity').click();
		await page.waitForTimeout(1500);
		const before = await rows.count();
		await page.getByRole('tab', { name: 'Activity' }).click();
		await page.waitForTimeout(1200);
		return `${before} lines, then ${await rows.count()}`;
	},
	'the tab one is on: nothing is asked for': async (page, at) => {
		await page.goto(`${at}/companies/52/show`);
		await page.waitForTimeout(2500);
		await page.getByRole('tab', { name: /contacts/ }).click();
		await page.waitForTimeout(3000);
		const asked = await reads(page, /fragment\/companies\/52|contacts_summary/, () => page.getByRole('tab', { name: /contacts/ }).click());
		return `${asked} requests, ${new URL(page.url().replace('/#', '')).pathname}`;
	},
	'a press on a link that something else stopped': async (page, at) => {
		await page.goto(`${at}/contacts`);
		await page.waitForTimeout(2500);
		await page.evaluate(() => addEventListener('click', (event) => (event.preventDefault(), event.stopImmediatePropagation()), true));
		await page.locator('main a[href*="/contacts/"][href$="/show"]').first().click();
		await page.waitForTimeout(800);
		return `${new URL(page.url().replace('/#', '')).pathname}, ${await page.getByRole('button', { name: /Sort by/ }).filter({ visible: true }).count()} list`;
	},
	"the theme's menu changes its colours as it fades": async (page, at) => {
		await page.goto(`${at}/companies/52/show`);
		await page.waitForTimeout(2000);
		await page.getByRole('button', { name: 'Toggle theme' }).click();
		await page.waitForTimeout(500);
		await page.evaluate(() => {
			globalThis.colours = new Set();
			const look = () => {
				const menu = document.querySelector('[data-slot="dropdown-menu-content"][data-closed]');
				if (menu) globalThis.colours.add(getComputedStyle(menu).backgroundColor);
				requestAnimationFrame(look);
			};
			look();
		});
		await page.getByRole('menuitem', { name: 'Dark' }).click();
		await page.waitForTimeout(600);
		const n = await page.evaluate(() => globalThis.colours.size);
		return n > 3 ? 'softly' : `${n} colours`;
	},
};
let apart = 0;
for (const [what, run] of Object.entries(CASES)) {
	const ends = [];
	for (const [, at] of SIDES) {
		const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
		await context.route(HOSTS, (route) => route.abort());
		const page = await context.newPage();
		await page.goto(`${at}/login`);
		await page.getByLabel('Email').fill('janedoe@atomic.dev');
		await page.getByLabel('Password').fill('atomic-crm-demo');
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((url) => !/login/.test(url.href));
		await page.waitForTimeout(800);
		await page.goto('about:blank');
		ends.push(await run(page, at).catch((error) => error.message.split('\n')[0]));
		await context.close();
	}
	const same = ends[0] === ends[1];
	if (!same) apart++;
	console.log(same ? `same  ${what} (${ends[0]})` : `APART ${what}\n      original: ${ends[0]}\n      port:     ${ends[1]}`);
}
await browser.close();
process.exitCode = apart ? 1 : 0;
