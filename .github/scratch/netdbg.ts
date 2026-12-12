// Scratch only: why the port's first click never answers in the slow-network runs on a hosted runner.
import { chromium, firefox } from 'playwright';
import { networkRun, AUTO_CONTROL } from '../../src/check/slow-network.ts';
import { NETWORK_PROFILES } from '../../src/check/throttle.ts';
for (const port of [4561, 4560]) {
	const r = (await networkRun(`http://127.0.0.1:${port}/`, NETWORK_PROFILES['slow-4g']!, 'chromium', { timeoutMs: 30_000 })) as unknown as Record<string, unknown>;
	console.log('networkRun', port, JSON.stringify({ fc: r.firstClick, answered: r.answered, clicks: r.clicks, load: r.load, error: r.error }));
}
for (const bt of [chromium, firefox]) {
	const b = await bt.launch();
	const ctx = await b.newContext({ viewport: { width: 1350, height: 940 } });
	await ctx.addInitScript(() => {
		const w = window as unknown as { __log: string[] };
		w.__log = [];
		const t0 = performance.now();
		const at = () => Math.round(performance.now() - t0);
		new MutationObserver((rs) => {
			for (const r of rs) {
				const el = r.target as Element;
				w.__log.push(`${at()} ${el.tagName}.${String((el as HTMLElement).className).slice(0, 30)} ${r.attributeName}: ${r.oldValue} -> now ${el.getAttribute(r.attributeName!)}`);
			}
		}).observe(document, { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['aria-expanded', 'aria-selected', 'data-state', 'open', 'aria-pressed'] });
		addEventListener('click', (e) => w.__log.push(`${at()} click trusted=${e.isTrusted} target=${(e.target as Element).tagName}.${String((e.target as HTMLElement).className).slice(0, 40)}`), true);
		addEventListener('error', (e) => w.__log.push(`${at()} error ${e.message}`));
	});
	const p = await ctx.newPage();
	p.on('console', (m) => m.type() === 'error' && console.log('  console', m.text().slice(0, 200)));
	p.on('pageerror', (e) => console.log('  pageerror', e.message.slice(0, 200)));
	if (bt === chromium) {
		const cdp = await ctx.newCDPSession(p);
		await cdp.send('Network.enable');
		await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
	}
	void p.goto('http://127.0.0.1:4561/').catch(() => {});
	const t = Date.now();
	let clicks = 0;
	const control = p.locator(AUTO_CONTROL).first();
	while (Date.now() - t < 20_000) {
		const s = Date.now();
		const box = await control.boundingBox({ timeout: 250 }).catch(() => null);
		if (box && box.width > 0) {
			if (clicks < 3 || clicks % 10 === 0) console.log('  click', clicks, Date.now() - t, await control.evaluate((e) => e.outerHTML.slice(0, 120)).catch(() => '?'));
			await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2).catch(() => {});
			clicks++;
		}
		await p.waitForTimeout(Math.max(0, 250 - (Date.now() - s)));
	}
	const log = (await p.evaluate(() => (window as unknown as { __log: string[] }).__log).catch(() => [])) as string[];
	console.log(bt.name(), 'clicks', clicks, 'log', log.length);
	for (const l of log.filter((l) => !l.includes(' click ')).slice(0, 40)) console.log('   ', l);
	console.log('  clicks logged', log.filter((l) => l.includes(' click ')).slice(0, 6).join(' | '));
	await b.close();
}
