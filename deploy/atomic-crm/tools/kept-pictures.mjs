// Whether what stays on screen through a page change stays as it is: every frame of each change, on both sides, is
// looked at for a picture that was there and is blank, back to its initials, or another element. Requests wait `--delay`
// (100 ms; try 800). With --frames each change is also filmed and the header's pictures compared from frame to frame.
//   node deploy/atomic-crm/tools/kept-pictures.mjs [--delay=100] [--frames]
import { launch } from './browser.mjs';
import { showPictures } from './pictures.mjs';

const DELAY = Number(process.argv.find((a) => a.startsWith('--delay='))?.slice(8) ?? 100);
const FILM = process.argv.includes('--frames');
const SIDES = [['old', process.env.OLD ?? 'http://localhost:47351/#'], ['new', process.env.NEW ?? 'http://127.0.0.1:47360']];
const browser = await launch();
const rows = new Map();
for (const [side, origin] of SIDES) {
	const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
	await showPictures(context, DELAY);
	const page = await context.newPage();
	page.setDefaultTimeout(9000);
	await page.goto(`${origin}/login`);
	await page.getByLabel('Email').fill('janedoe@atomic.dev');
	await page.getByLabel('Password').fill('atomic-crm-demo');
	await page.getByRole('button', { name: 'Sign in' }).click();
	await page.waitForURL((u) => !/login/.test(u.href));
	await page.waitForTimeout(2500 + DELAY * 4);
	const cdp = await context.newCDPSession(page);
	await cdp.send('Network.enable');
	await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: DELAY, downloadThroughput: -1, uploadThroughput: -1 });
	const tab = (name) => page.locator('header').getByRole('link', { name, exact: true }).first();
	const STEPS = [['Contacts', () => tab('Contacts').click()], ['Companies', () => tab('Companies').click()], ['Deals', () => tab('Deals').click()], ['a deal opens', () => page.locator('[data-rfd-draggable-id]').first().click()], ['it closes', () => page.keyboard.press('Escape')], ['Contacts again', () => tab('Contacts').click()], ['a filter', () => page.getByRole('button', { name: 'Warm' }).click()], ['Dashboard', () => tab('Dashboard').click()], ['Contacts once more', () => tab('Contacts').click()]];
	for (const [name, act] of STEPS) {
		const film = [];
		const shoot = async ({ data, sessionId }) => (film.push(data), await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}));
		if (FILM) {
			cdp.on('Page.screencastFrame', shoot);
			await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
		}
		await page.evaluate((wait) => {
			const seen = (el) => { const r = el.getBoundingClientRect(); return el.checkVisibility() && r.width > 8 && r.top < innerHeight && r.bottom > 0; };
			const all = () => [...document.querySelectorAll('img')].filter(seen);
			const before = new Map(all().map((i) => [i, i.src]));
			const header = [...document.querySelectorAll('header img')].filter(seen);
			const where = header.map((i) => i.getBoundingClientRect()).map((r) => [Math.round(r.x), Math.round(r.y)]);
			const loadedBefore = new Set([...before.values()]);
			const out = { frames: 0, headerGone: 0, headerNew: 0, blank: 0, initials: 0, fresh: new Set() };
			window.__kept = new Promise((done) => {
				const t = performance.now();
				const f = () => {
					out.frames++;
					const now = [...document.querySelectorAll('header img')].filter(seen);
					if (now.length < header.length) out.headerGone++;
					if (now.some((i) => !header.includes(i))) out.headerNew++;
					for (const i of all()) {
						if (!before.has(i)) out.fresh.add(i);
						if (!i.complete || !i.naturalWidth) out.blank++;
					}
					// a picture this page has shown, now as its initials
					for (const i of document.querySelectorAll('[data-slot="avatar"] img[hidden]')) if (loadedBefore.has(i.src) && seen(i.parentElement)) out.initials++;
					if (performance.now() - t < wait) requestAnimationFrame(f);
					else done({ ...out, fresh: out.fresh.size, kept: [...before.keys()].filter((i) => i.isConnected).length, before: before.size, where });
				};
				requestAnimationFrame(f);
			});
		}, 1500 + DELAY * 4);
		await act();
		const r = await page.evaluate(() => window.__kept);
		if (FILM) {
			await cdp.send('Page.stopScreencast');
			cdp.off('Page.screencastFrame', shoot);
			r.film = await page.evaluate(async ([shots, where]) => {
				const read = async (data) => {
					const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
					const canvas = new OffscreenCanvas(image.width, image.height);
					const g = canvas.getContext('2d');
					g.drawImage(image, 0, 0);
					return where.map(([x, y]) => g.getImageData(x, y, 24, 24).data.join());
				};
				const looks = [];
				for (const s of shots) looks.push(await read(s));
				return `${shots.length} frames filmed, header pictures change ${looks.filter((l, i) => i && l.join() !== looks[i - 1].join()).length} times`;
			}, [film, r.where]).catch((e) => `film: ${e.message.split('\n')[0]}`);
		}
		(rows.get(name) ?? rows.set(name, {}).get(name))[side] = r;
		await page.waitForTimeout(300);
	}
	await context.close();
}
await browser.close();
let bad = 0;
const line = (r) => `${r.headerGone || r.headerNew ? `header picture gone in ${r.headerGone}, another in ${r.headerNew} of ${r.frames} frames` : 'header kept'}; blank ${r.blank}; back to initials ${r.initials}; ${r.fresh} new pictures${r.film ? `; ${r.film}` : ''}`;
for (const [name, { old, new: neu }] of rows) {
	if (neu.headerGone || neu.headerNew || neu.blank || neu.initials) bad++;
	console.log(`${name}\n  original: ${line(old)}\n  port:     ${line(neu)}`);
}
console.log(`${rows.size - bad} of ${rows.size} page changes keep every picture (${DELAY} ms added to every request)`);
process.exit(bad ? 1 : 0);
