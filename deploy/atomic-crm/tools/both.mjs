// What the tools that go through both sides share: signs in on each, holds back every write as a check does (answered with nothing),
// plays the cases, and says where the port's steps differ. Used by contact-show.mjs, notices.mjs and board-menu.mjs, board-menu.mjs.
import { launch } from './browser.mjs';

const SIDES = [process.env.OLD ?? 'http://localhost:47350/#', process.argv[2] ?? 'http://127.0.0.1:47360'];

/** `cases`: name to `async ({ page, go, say, writes }) => {}`; what `say` is given is compared, in order. */
export async function both(cases) {
	const only = process.argv[3]?.split(',');
	const names = Object.keys(cases).filter((name) => !only || only.includes(name));
	const browser = await launch();
	const said = [];
	for (const at of SIDES) {
		const context = await browser.newContext({ viewport: { width: 1264, height: 768 } });
		const page = await context.newPage();
		await page.goto(`${at}/login`);
		await page.locator('input[name=email]').fill('janedoe@atomic.dev');
		await page.locator('input[name=password]').fill('atomic-crm-demo');
		await page.waitForTimeout(400);
		await page.getByRole('button', { name: 'Sign in' }).click();
		await page.waitForURL((u) => !/login/.test(u.href));
		const writes = [];
		// Every one: the rows, the functions (a new user), the files. Not the session's own, nor the search, which only reads.
		await context.route((u) => !/\/token$|global_search/.test(u.pathname), (route) => {
			const request = route.request();
			if (!['PATCH', 'POST', 'PUT', 'DELETE'].includes(request.method())) return route.continue();
			writes.push(`${request.method()} ${request.postData() ?? ''}`);
			return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
		});
		page.on('pageerror', (error) => writes.push(`error: ${error.message}`));
		const all = {};
		for (const name of names) {
			const steps = (all[name] = []);
			const go = async (path) => {
				await page.goto('about:blank');
				await page.goto(at + path);
				await page.waitForTimeout(1500);
				writes.length = 0;
			};
			await cases[name]({ page, go, writes, say: (...words) => steps.push(words.map((w) => (typeof w === 'string' ? w : JSON.stringify(w))).join(' ')) }).catch((error) => steps.push(`stopped: ${error.message.split('\n')[0]}`));
		}
		said.push(all);
	}
	await browser.close();
	let steps = 0;
	let apart = 0;
	for (const name of names) {
		const [old, port] = said.map((all) => all[name]);
		for (let i = 0; i < Math.max(old.length, port.length); i++) {
			steps++;
			if (old[i] === port[i] && !old[i].startsWith('stopped')) continue;
			apart++;
			console.log(`${name}, step ${i + 1}\n  original: ${old[i]}\n  port:     ${port[i]}`);
		}
	}
	console.log(`${names.length} cases, ${steps} steps, ${apart} apart`);
	process.exit(apart ? 1 : 0);
}
