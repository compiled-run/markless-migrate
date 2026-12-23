// Pictures of whole pages on both sides, and where they differ. It only reads.
//   node deploy/atomic-crm/tools/pixels.mjs [--phone] [--member] [--width=1280] [route...]      port: NEW=http://127.0.0.1:47360
// The window is made as tall as the page and left to settle before the picture: a full-page picture makes it taller itself, on
// which the original draws its data again, and is taken before that is done.
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { launch } from './browser.mjs';
import { HOSTS } from './pictures.mjs';

const args = process.argv.slice(2);
const phone = args.includes('--phone');
const width = Number(args.find((a) => a.startsWith('--width='))?.slice(8) ?? (phone ? 390 : 1280));
const given = args.filter((a) => !a.startsWith('--'));
const ROUTES = phone
	? ['/', '/contacts', '/contacts/17/show', '/contacts/17/show?tab=tasks', '/contacts/319/notes/189', '/companies/52/show', '/tasks', '/settings', '/changelog']
	: ['/', '/contacts', '/contacts/17/show', '/contacts/17', '/contacts/create', '/companies', '/companies/52/show', '/companies/52', '/companies/create', '/deals', '/deals/1/show', '/deals/create', '/sales', '/sales/2', '/sales/create', '/settings', '/profile', '/changelog'];
const who = args.includes('--member') ? 'anibal.corkery37@hotmail.com' : 'janedoe@atomic.dev';
const SIDES = [['original', process.env.OLD ?? 'http://localhost:47350/#'], ['port', process.env.NEW ?? 'http://127.0.0.1:47360']];
// The edges of a few letters fall on another half pixel now and then.
const ENOUGH = 100;

const browser = await launch();
const pages = {};
for (const [side, origin] of SIDES) {
	const context = await browser.newContext({ viewport: { width, height: 800 } });
	await context.route(HOSTS, (route) => route.abort());
	const page = await context.newPage();
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill(who);
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((url) => !/login/.test(url.href));
	await page.waitForTimeout(1500);
	pages[side] = page;
}
const take = async (page, address) => {
	await page.setViewportSize({ width, height: 800 });
	await page.goto('about:blank');
	await page.goto(address);
	await page.waitForTimeout(2500);
	await page.mouse.move(2, 2);
	await page.setViewportSize({ width, height: await page.evaluate(() => Math.max(800, document.documentElement.scrollHeight)) });
	await page.waitForTimeout(2500);
	return PNG.sync.read(await page.screenshot({ animations: 'disabled' }));
};
let apart = 0;
for (const route of given.length ? given : ROUTES) {
	const [a, b] = await Promise.all(SIDES.map(([side, origin]) => take(pages[side], origin + route)));
	if (a.width !== b.width || a.height !== b.height) {
		apart++;
		console.log(`APART ${route}: ${a.width}x${a.height}, the port ${b.width}x${b.height}`);
		continue;
	}
	const diff = new PNG({ width: a.width, height: a.height });
	const count = pixelmatch(a.data, b.data, diff.data, a.width, a.height, { threshold: 0.1, diffMask: true });
	const rows = [];
	for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (diff.data[(y * a.width + x) * 4 + 3]) { rows.push(y); break; }
	if (count > ENOUGH) apart++;
	console.log(`${count > ENOUGH ? 'APART' : 'same '} ${route}: ${count} pixels${count ? `, y ${rows[0]} to ${rows.at(-1)}` : ''}`);
}
console.log(`${apart} apart`);
await browser.close();
process.exitCode = apart ? 1 : 0;
