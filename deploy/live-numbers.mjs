// What a visitor of a port and of its original's own live site gets, both read the same way, in turns, medians:
//   node deploy/live-numbers.mjs <original origin> <port origin> <route> <out.json> [--runs 9]
// - JavaScript downloaded and run at load (desktop, a new visitor, 3 s after load; run is the checker's own count, executedBytes).
//   The site's own files and other hosts' are kept apart: an original's analytics are not the port's gain.
// - First and largest paint on a slow phone: 412x823, processor 4x slower, 1.6 Mbit/s with 150 ms (Lighthouse's slow 4G), applied.
// - First press on that phone: the header's menu button tapped the moment it is painted, and again on another load 2 s after load;
//   the time until the menu is drawn open. A tap nothing answers within 8 s is counted as lost, never left out.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { executedBytes } from '../src/check/capture.ts';

const [original, port, route, out] = process.argv.slice(2);
const runs = Number(process.argv[process.argv.indexOf('--runs') + 1]) || 9;
if (!out) throw new Error('usage: live-numbers.mjs <original origin> <port origin> <route> <out.json> [--runs 9]');
const MENU = 'button[aria-label="Toggle navigation menu"], button[aria-label="Toggle navigation bar"]';
// The menu is open once something inside it that was not shown is: vite.dev's button says so, Docusaurus's drawer slides in.
const OPEN = 'button[aria-label="Toggle navigation menu"][aria-expanded="true"], .navbar-sidebar--show .navbar-sidebar';
const LOST = 8000;
const sides = { original, port };
const browser = await chromium.launch();

async function visit(side, phone, use) {
	const context = await browser.newContext(phone ? { viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36' } : { viewport: { width: 1280, height: 800 } });
	try {
		const page = await context.newPage();
		const cdp = await context.newCDPSession(page);
		if (phone) {
			await cdp.send('Network.enable');
			await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
		}
		return await use(page, cdp, new URL(route, sides[side]).href);
	} finally {
		await context.close();
	}
}

const weight = (side) =>
	visit(side, false, async (page, cdp, url) => {
		const own = new URL(url).origin;
		const kinds = new Map();
		const got = { own: 0, others: 0, files: 0 };
		await cdp.send('Network.enable');
		cdp.on('Network.responseReceived', ({ requestId, response }) => /javascript/.test(response.mimeType) && kinds.set(requestId, new URL(response.url).origin === own));
		cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
			if (!kinds.has(requestId)) return;
			got[kinds.get(requestId) ? 'own' : 'others'] += encodedDataLength;
			got.files++;
		});
		await page.coverage.startJSCoverage({ resetOnNavigation: false, reportAnonymousScripts: true });
		await page.goto(url, { waitUntil: 'load' });
		await page.waitForTimeout(3000);
		const ran = { own: 0, others: 0 };
		for (const entry of await page.coverage.stopJSCoverage()) ran[/^https?:/.test(entry.url) && new URL(entry.url).origin !== own ? 'others' : 'own'] += executedBytes(entry.source ?? '', entry.functions);
		return { downloaded: got.own, downloadedOthers: got.others, files: got.files, run: ran.own, runOthers: ran.others };
	});

const paint = (side) =>
	visit(side, true, async (page, _, url) => {
		await page.addInitScript(() => {
			window.lcpAt = 0;
			new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.lcpAt = entry.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
		});
		await page.goto(url, { waitUntil: 'load', timeout: 60000 });
		await page.waitForTimeout(3000);
		return page.evaluate(() => ({ fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, lcp: window.lcpAt, load: performance.getEntriesByType('navigation')[0].loadEventEnd }));
	});

/** Taps the menu button where it is; the page itself notes when the finger came down and the frame that shows the menu. */
const press = (side, early) =>
	visit(side, true, async (page, cdp, url) => {
		await page.addInitScript(([menu, open]) => {
			const shown = (el) => { const box = el?.getBoundingClientRect(); return Boolean(box && box.width && box.right > 0 && box.left < innerWidth && el.checkVisibility()); };
			addEventListener('pointerdown', () => (window.downAt ??= performance.now()), true);
			const look = () => {
				if (window.menuAt === undefined && performance.getEntriesByName('first-contentful-paint').length && shown(document.querySelector(menu))) window.menuAt = performance.now();
				if (window.downAt !== undefined && shown(document.querySelector(open))) return void (window.openAt = performance.now());
				requestAnimationFrame(look);
			};
			requestAnimationFrame(look);
		}, [MENU, OPEN]);
		await page.goto(url, { waitUntil: early ? 'commit' : 'load', timeout: 60000 });
		await page.waitForFunction(() => window.menuAt !== undefined, undefined, { timeout: 60000, polling: 'raf' });
		if (!early) await page.waitForTimeout(2000);
		const box = await page.locator(MENU).first().boundingBox();
		const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await page.waitForFunction(() => window.openAt !== undefined, undefined, { timeout: LOST }).catch(() => {});
		return page.evaluate(() => ({ painted: window.menuAt, took: window.openAt === undefined ? null : window.openAt - window.downAt }));
	});

const median = (values) => { const v = values.filter((x) => typeof x === 'number').sort((a, b) => a - b); return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null; };
const raw = { original: { weight: [], paint: [], early: [], settled: [] }, port: { weight: [], paint: [], early: [], settled: [] } };
for (let i = 0; i < runs; i++)
	for (const side of i % 2 ? ['port', 'original'] : ['original', 'port']) {
		if (i < 3) raw[side].weight.push(await weight(side));
		raw[side].paint.push(await paint(side));
		raw[side].early.push(await press(side, true));
		raw[side].settled.push(await press(side, false));
	}
await browser.close();
const summary = Object.fromEntries(Object.entries(raw).map(([side, r]) => {
	const of = (list, key) => Math.round(median(list.map((one) => one[key])) ?? -1);
	const lost = (list) => list.filter((one) => one.took === null).length;
	return [side, { downloaded: of(r.weight, 'downloaded'), downloadedOthers: of(r.weight, 'downloadedOthers'), run: of(r.weight, 'run'), runOthers: of(r.weight, 'runOthers'), fcp: of(r.paint, 'fcp'), lcp: of(r.paint, 'lcp'), load: of(r.paint, 'load'), menuPainted: of(r.early, 'painted'), earlyPress: of(r.early, 'took'), earlyLost: lost(r.early), press: of(r.settled, 'took'), lost: lost(r.settled) }];
}));
writeFileSync(out, `${JSON.stringify({ date: new Date().toISOString(), route, runs, sides, summary, raw }, null, '\t')}\n`);
console.log(route);
console.table(summary);
