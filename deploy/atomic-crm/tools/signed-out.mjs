// The pages of a visitor who is not signed in, both sides: what is said to a screen reader and shown after a wrong password, after
// an empty form, and after an address for a new password; where the address of the first sign-up leads once there is a user; and a file that is not there, which only the port is asked for.
//   node deploy/atomic-crm/tools/signed-out.mjs [http://127.0.0.1:47360]
import { launch } from './browser.mjs';

const origin = process.argv.slice(2).find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:47360';
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', origin]];
const browser = await launch();
let failed = 0;
const say = (ok, what, more = '') => (ok || failed++, console.log(`${ok ? 'same ' : 'APART'} ${what}${more ? `: ${more}` : ''}`));
/** Every text that came into a region which says its changes. */
const listen = () => {
	globalThis.said = [];
	const region = (node) => {
		const el = (node instanceof Element ? node : node.parentElement)?.closest('[aria-live], [role=status], [role=alert]');
		return el && el.getAttribute('aria-live') !== 'off' ? el : null;
	};
	new MutationObserver((all) => {
		for (const r of all) for (const n of r.type === 'characterData' ? [r.target] : r.addedNodes) {
			const text = n.textContent?.replace(/\s+/g, ' ').trim();
			if (text && region(n) && !globalThis.said.includes(text)) globalThis.said.push(text);
		}
	}).observe(document.body, { subtree: true, childList: true, characterData: true });
};
const CASES = {
	'a wrong password': ['/login', async (page) => { await page.getByLabel('Email').fill('janedoe@atomic.dev'); await page.getByLabel('Password').fill('not this one'); await page.getByRole('button', { name: 'Sign in' }).click(); }],
	'an empty form': ['/login', async (page) => page.getByRole('button', { name: 'Sign in' }).click()],
	'only the address': ['/login', async (page) => { await page.getByLabel('Email').fill('janedoe@atomic.dev'); await page.getByRole('button', { name: 'Sign in' }).click(); }],
	'an empty address for a new password': ['/forgot-password', async (page) => page.locator('button[type=submit]').click()],
};
for (const [what, [path, act]] of Object.entries(CASES)) {
	const got = {};
	for (const [side, at] of SIDES) {
		const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
		await page.goto(at + path);
		await page.locator('button[type=submit]').waitFor();
		await page.waitForTimeout(1200);
		await page.evaluate(listen);
		await act(page);
		await page.waitForTimeout(1500);
		got[side] = JSON.stringify([await page.evaluate(() => globalThis.said), (await page.locator('body').innerText()).replace(/\s+/g, ' ').trim(), new URL(page.url()).hash.replace(/^#/, '') || new URL(page.url()).pathname]);
		await page.context().close();
	}
	say(got.original === got.port, what, got.original === got.port ? '' : `\n  original ${got.original}\n  port     ${got.port}`);
}
{
	const got = [];
	for (const [, at] of SIDES) {
		const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
		await page.goto(`${at}/sign-up`);
		await page.locator('button[type=submit]').waitFor();
		await page.waitForTimeout(800);
		got.push(`${new URL(page.url()).hash.replace(/^#/, '') || new URL(page.url()).pathname} ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').trim()}`);
		await page.context().close();
	}
	say(got[0] === got[1], '/sign-up with a user there', got[0] === got[1] ? '' : `\n  original ${got[0]}\n  port     ${got[1]}`);
}
for (const path of ['/config.js', '/nothing.png']) {
	const { status } = await fetch(origin + path, { redirect: 'manual' });
	say(status === 404, `${path}, which is not there`, status === 404 ? '' : String(status));
}
console.log(`${failed} apart`);
await browser.close();
process.exit(failed ? 1 : 0);
