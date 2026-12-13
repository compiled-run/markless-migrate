// A use's result is read once what it started has come to rest, so two recordings of one route from nothing hold the
// same thing whatever the machine's speed: the reuse audit of run 49036467520 found charts read mid-redraw, a tooltip
// placed from a trigger still sliding in, a page loaded again because its closing was judged mid-close, and a chart's
// first tooltip read before recharts drew it.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { VIEWPORTS } from '../src/check/types.ts';
import { inView, readAfterMove } from '../src/convert/charts.ts';
import { bodyHash, captureReveals, undo } from '../src/convert/reveal.ts';
import { atRest, trackSettle } from '../src/convert/settle.ts';
import { choose } from '../src/convert/inserted.ts';

const pages: Record<string, string> = {
	// A chart whose data the use changes redraws for 1.2 s, by animation frames, as recharts does.
	'/redraw': `<!doctype html><html><body><main><button aria-expanded="false" id="open">Last 7 days</button></main>
<script>
document.getElementById('open').addEventListener('click', (e) => {
	e.target.setAttribute('aria-expanded', 'true');
	const card = document.createElement('div');
	card.setAttribute('role', 'dialog');
	card.innerHTML = '<svg width="200" height="20"><rect width="0" height="10"></rect></svg>';
	document.body.append(card);
	const rect = card.querySelector('rect');
	const start = performance.now();
	const step = (now) => {
		const t = Math.min(1, (now - start) / 1200);
		rect.setAttribute('width', String(Math.round(120 * t)));
		if (t < 1) requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
});
</script></body></html>`,
	// A sheet that slides in, and a tooltip a script places beside its trigger when the trigger is first laid out, as
	// floating-ui does from its first ResizeObserver call.
	'/slide': `<!doctype html><html><head><style>
@keyframes in { from { transform: translateX(-300px); } to { transform: none; } }
.sheet { position: fixed; left: 40px; top: 0; width: 200px; animation: in 800ms linear; }
.tip { position: fixed; left: 0; top: 0; }
</style></head><body><main><button aria-expanded="false" id="open">Menu</button></main>
<script>
document.getElementById('open').addEventListener('click', (e) => {
	e.target.setAttribute('aria-expanded', 'true');
	const sheet = document.createElement('div');
	sheet.setAttribute('role', 'dialog');
	sheet.className = 'sheet';
	sheet.innerHTML = '<a id="item" href="#a">Dashboard</a>';
	const tip = document.createElement('div');
	tip.className = 'tip';
	tip.setAttribute('role', 'tooltip');
	tip.textContent = 'Dashboard';
	document.body.append(sheet, tip);
	new ResizeObserver(() => {
		tip.style.transform = 'translate(' + Math.round(document.getElementById('item').getBoundingClientRect().right) + 'px, 0px)';
	}).observe(document.getElementById('item'));
});
</script></body></html>`,
	// A panel that Escape closes by fading it out for 500 ms in script, then taking it away.
	'/close': `<!doctype html><html><body><main><p>Page</p></main>
<script>
document.addEventListener('keydown', (e) => {
	const panel = document.getElementById('panel');
	if (e.key !== 'Escape' || !panel) return;
	const start = performance.now();
	const step = (now) => {
		const t = Math.min(1, (now - start) / 500);
		panel.style.opacity = String(1 - t);
		if (t < 1) requestAnimationFrame(step);
		else panel.remove();
	};
	requestAnimationFrame(step);
});
</script></body></html>`,
	// A menu whose opening locks the page's scroll, and a chart that redraws its sectors as they were.
	'/redraw-same': `<!doctype html><html><body><main><button aria-expanded="false" id="open">Currency</button><svg id="chart"><g class="sector"><path d="M0 0L5 5"></path></g></svg></main>
<script>
document.getElementById('open').addEventListener('click', (e) => {
	e.target.setAttribute('aria-expanded', 'true');
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	menu.textContent = 'USD';
	document.body.append(menu);
	const chart = document.getElementById('chart');
	const sector = chart.firstElementChild;
	sector.remove();
	setTimeout(() => chart.append(sector.cloneNode(true)), 50);
});
</script></body></html>`,
	// A chart that draws its clip for a few frames on load, then runs its animation in script for 1.2 s, each frame a
	// scheduler slice (a MessageChannel message, as React's) that leaves the document as it is, and then puts its plain
	// layer in place of the animated one: recharts on /examples/dashboard, still 1.4 s with no change before the swap.
	'/load-swap': `<!doctype html><html><body><main><button aria-expanded="false" id="open">Theme</button><svg id="chart"><g id="layer" clip-path="url(#c)"><path d="M0 0L5 5"></path></g><clipPath id="c"><rect width="0" height="10"></rect></clipPath></svg></main>
<script>
document.getElementById('open').addEventListener('click', (e) => {
	e.target.setAttribute('aria-expanded', 'true');
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	menu.textContent = 'Neutral';
	document.body.append(menu);
});
const channel = new MessageChannel();
channel.port1.onmessage = () => {};
const rect = document.querySelector('#c rect');
const start = performance.now();
const step = (now) => {
	const t = now - start;
	if (t < 100) rect.setAttribute('width', String(Math.round(t)));
	if (t < 1300) {
		channel.port2.postMessage(null);
		return void requestAnimationFrame(step);
	}
	const layer = document.getElementById('layer');
	const plain = document.createElementNS('http://www.w3.org/2000/svg', 'g');
	plain.append(...layer.childNodes);
	layer.replaceWith(plain);
};
requestAnimationFrame(step);
</script></body></html>`,
	// A row of cards that scrolls sideways, scrolled so the chart's surface is cut off 30 px on the left.
	'/scroller': `<!doctype html><html><body style="margin:0"><div id="row" style="width:400px;overflow-x:auto;overflow-y:hidden"><div style="width:1600px;height:120px;position:relative"><svg class="recharts-surface" width="285" height="100" style="position:absolute;left:600px;top:10px;background:#eee"></svg></div></div>
<script>document.getElementById('row').scrollLeft = 630;</script></body></html>`,
	// A control whose page takes 2.5 s of its main thread to handle the press, as a chart given 90 days of data does on a
	// slow machine.
	'/busy-press': `<!doctype html><html><body><button id="range">Last 3 months</button>
<script>
document.getElementById('range').addEventListener('click', (e) => {
	const end = performance.now() + 2500;
	while (performance.now() < end);
	e.target.setAttribute('aria-pressed', 'true');
});
</script></body></html>`,
	// A chart that draws by frames from load, and a script that holds the main thread 2.5 s 100 ms in (a client hydrating on a
	// slow machine): the chart draws 1 s more after it, then its drawn layer is swapped in.
	'/busy-draw': `<!doctype html><html><body><svg id="chart"><g id="layer"><rect width="0" height="10"></rect></g></svg>
<script>
const rect = document.querySelector('rect');
let drawn = 0;
const step = () => {
	drawn += 16;
	rect.setAttribute('width', String(drawn % 200));
	if (drawn < 1600) return requestAnimationFrame(step);
	const plain = document.createElementNS('http://www.w3.org/2000/svg', 'g');
	plain.id = 'plain';
	document.getElementById('layer').replaceWith(plain);
};
requestAnimationFrame(step);
setTimeout(() => {
	const end = performance.now() + 2500;
	while (performance.now() < end);
}, 100);
</script></body></html>`,
	// A chart probe whose tooltip shows 30 ms after the pointer's first move, a timer and a frame later.
	'/probe': `<!doctype html><html><body><div id="chart"></div>
<script>
let visible = false;
window.__mmc = {
	move() {
		if (!visible) setTimeout(() => requestAnimationFrame(() => (visible = true)), 30);
	},
	read() {
		return { visible };
	},
};
</script></body></html>`,
};

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((request, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(pages[new URL(request.url ?? '/', 'http://x').pathname] ?? ''));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.close();
});

const revealed = async (route: string) => {
	const dir = await mkdtemp(join(tmpdir(), 'read-at-rest-'));
	try {
		return (await captureReveals(browser, origin, route, join(dir, route.slice(1)), [VIEWPORTS[0]!])).reveals.flatMap((r) => r.added.map((a) => a.html));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
};

test('a chart the use gave other data is read once it is drawn, not part way', async () => {
	const html = await revealed('/redraw');
	assert.deepEqual(html, ['<div role="dialog"><svg width="200" height="20"><rect width="120" height="10"></rect></svg></div>']);
});

test("a tooltip placed from a trigger in a sheet sliding in is placed where the trigger comes to rest", async () => {
	const html = await revealed('/slide');
	const tip = html.find((h) => h.includes('role="tooltip"'));
	// The trigger at rest: the sheet at 40 px, the link as wide as its text; measured mid-slide it is left of that.
	const rest = await (async () => {
		const page = await browser.newPage();
		try {
			await page.setContent('<div style="position: fixed; left: 40px; top: 0; width: 200px"><a id="item" href="#a">Dashboard</a></div>');
			return Math.round(await page.evaluate(() => document.getElementById('item')!.getBoundingClientRect().right));
		} finally {
			await page.close();
		}
	})();
	assert.ok(tip, `a tooltip was revealed: ${JSON.stringify(html)}`);
	assert.ok(tip.includes(`translate(${rest}px, 0px)`), `placed at ${rest} px: ${tip}`);
});

test('a chart that redraws its sectors unchanged during a use is not what the use revealed', async () => {
	assert.deepEqual(await revealed('/redraw-same'), ['<div role="menu">USD</div>']);
});

test('a page whose script still animates with no change to the document is not at rest until the animation ends', async () => {
	const context = await browser.newContext();
	try {
		await context.addInitScript(trackSettle);
		const page = await context.newPage();
		await page.goto(`${origin}/load-swap`);
		await page.waitForFunction(() => document.querySelector('#c rect')?.getAttribute('width') !== '0');
		assert.equal(await atRest(page), true);
		assert.equal(await page.evaluate(() => document.getElementById('layer') === null), true, 'the plain layer is in place once at rest');
	} finally {
		await context.close();
	}
});

test('a page whose closing runs past the undo\'s settle is judged put back once its closing comes to rest', async () => {
	const context = await browser.newContext();
	try {
		const page = await context.newPage();
		await page.goto(`${origin}/close`);
		const baseline = await bodyHash(page);
		await page.evaluate(() => {
			const panel = document.createElement('div');
			panel.id = 'panel';
			panel.textContent = 'Open';
			document.body.append(panel);
		});
		assert.equal(await undo(page, undefined, baseline), true);
	} finally {
		await context.close();
	}
});

test("a chart probe reads the tooltip the pointer's first move shows a timer and a frame later", async () => {
	const context = await browser.newContext();
	try {
		await context.addInitScript(trackSettle);
		const page = await context.newPage();
		await page.goto(`${origin}/probe`);
		const read = await page.locator('#chart').evaluate(readAfterMove, [5, 5, 12] as const);
		assert.equal(read.visible, true);
	} finally {
		await context.close();
	}
});

test('a chart cut off by a row that scrolls sideways is brought wholly into the window before it is probed', async () => {
	const context = await browser.newContext({ viewport: { width: 400, height: 300 } });
	try {
		const page = await context.newPage();
		await page.goto(`${origin}/scroller`);
		const surface = page.locator('svg.recharts-surface');
		const hit = () => surface.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + 2, r.top + 50) === el; });
		assert.equal(await hit(), false, 'the fixture starts cut off');
		await inView(surface);
		const box = await surface.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.left, r.right, innerWidth]; });
		assert.ok(box[0]! >= 0 && box[1]! <= box[2]!, `wholly in the window: ${box}`);
		assert.equal(await hit(), true);
	} finally {
		await context.close();
	}
});

test('an idle page is at rest after the rest frames alone, however often a recorder asks', async () => {
	const context = await browser.newContext();
	try {
		await context.addInitScript(trackSettle);
		const page = await context.newPage();
		await page.goto(`${origin}/close`);
		await page.evaluate(() => {
			const w = window as unknown as { __frames: number };
			w.__frames = 0;
			const tick = () => {
				w.__frames++;
				requestAnimationFrame(tick);
			};
			requestAnimationFrame(tick);
		});
		const before = await page.evaluate(() => (window as unknown as { __frames: number }).__frames);
		assert.equal(await atRest(page), true);
		const frames = (await page.evaluate(() => (window as unknown as { __frames: number }).__frames)) - before;
		// The choices recorder asks once per option: a wait of 100 ms (6 frames) each was 15 % more time over two routes.
		assert.ok(frames <= 5, `${frames} frames`);
	} finally {
		await context.close();
	}
});

test("a control whose page is slow to handle the press is used, not refused at the 2 s budget for finding it", async () => {
	const context = await browser.newContext();
	try {
		const page = await context.newPage();
		await page.goto(`${origin}/busy-press`);
		await page.evaluate(() => {
			(window as unknown as { __mmLoadSig: Map<Element, [string, number]> }).__mmLoadSig = new Map([[document.getElementById('range')!, ['button|Last 3 months', 0]]]);
		});
		// /examples/dashboard's "Last 3 months" was refused this way on one of two recordings (record-twice, run 49092863529).
		await choose(page, { sig: 'button|Last 3 months', nth: 0 });
		assert.equal(await page.getAttribute('#range', 'aria-pressed'), 'true');
	} finally {
		await context.close();
	}
});

test('a page whose main thread a script holds past the cap is at rest once it has drawn, not at the cap', async () => {
	const context = await browser.newContext();
	try {
		await context.addInitScript(trackSettle);
		const page = await context.newPage();
		await page.goto(`${origin}/busy-draw`);
		// /examples/dashboard with the CPU slowed 4 times: hydrating held the page 2.5 s, atRest reached its 3 s cap while the
		// chart still drew, and the chart's swap landed in a later use on one recording and not the other (record-twice,
		// run 49108657627).
		assert.equal(await atRest(page), true);
		assert.equal(await page.locator('#plain').count(), 1);
	} finally {
		await context.close();
	}
});
