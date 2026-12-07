import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeLongPress } from '../src/check/long-press-compare.ts';
import { observeLongPress } from '../src/check/long-press.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// Two areas that open a context menu on a right click. `held` also opens the first one's menu when a touch is held still on it for 700 ms, as a library does where a held touch fires no contextmenu; the second answers a right click only.
const page = (held: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Board</title><style>
body{margin:0;font:16px sans-serif} .area{margin:24px;padding:40px;border:1px dashed #888;user-select:none;-webkit-touch-callout:none}
[role=menu]{position:fixed;top:20px;left:20px;background:#fff;border:1px solid #888;padding:8px} [role=menuitem]{display:block;padding:6px}
</style></head><body><main><h1>Board</h1>
<div class="area" id="card">Right click the card</div>
<div class="area" id="desk">Right click the desk</div>
<p>Nothing else here.</p></main>
<script>
const open = (label, items) => {
	for (const m of document.querySelectorAll('[role=menu]')) m.remove();
	const m = document.createElement('div');
	m.setAttribute('role', 'menu');
	m.setAttribute('aria-label', label);
	m.innerHTML = items.map((i) => '<div role="menuitem" tabindex="-1">' + i + '</div>').join('');
	document.body.append(m);
};
card.addEventListener('contextmenu', (e) => { e.preventDefault(); open('Card', ['Copy', 'Move']); });
desk.addEventListener('contextmenu', (e) => { e.preventDefault(); open('Desk', ['Paste']); });
${held ? `let timer;
const stop = () => clearTimeout(timer);
card.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; stop(); timer = setTimeout(() => open('Card', ['Copy', 'Move']), 700); });
for (const t of ['pointermove', 'pointerup', 'pointercancel']) card.addEventListener(t, stop);` : ''}
</script></body></html>`;

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(body: string): Promise<string> {
	const server = createServer((req, res) => {
		if (new URL(req.url ?? '/', 'http://x').pathname !== '/') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

async function held(old: string, next: string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const row = await observeLongPress(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS);
	return { row, ...judgeLongPress('/', row) };
}

test('a port that opens the context menu on a right click but not for a held finger is red; what the original answers only on a right click is not compared', async () => {
	const { row, failures, longPress } = await held(page(true), page(false));
	assert.equal(row.held.length, 2, JSON.stringify(row));
	assert.ok(row.held.every((h) => h.rightClick.layers > 0), JSON.stringify(row));
	const red = failures.map((f) => `${f.check}: ${f.expected} / ${f.actual}`);
	assert.equal(failures.length, 1, JSON.stringify(red));
	assert.ok(red[0]!.startsWith('hold a finger on clickable "Right click the card" at android: old: opens menuitem "Copy", menuitem "Move"'), JSON.stringify(red));
	assert.ok(red[0]!.endsWith('new: nothing opens'), JSON.stringify(red));
	assert.equal(failures[0]!.dimension, 'behaviour');
	assert.equal(longPress.compared, 1, JSON.stringify(longPress));
	assert.ok(longPress.notCompared.some((n) => n.startsWith('clickable "Right click the desk"') && n.includes('not when a finger is held')), JSON.stringify(longPress));
});

test('the same held finger answered alike on both sides is no difference', async () => {
	const { failures, longPress } = await held(page(true), page(true));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.equal(longPress.compared, 1, JSON.stringify(longPress));
});

test('check on the whole route reports the dead long press as a behaviour row', async () => {
	const [a, b] = await Promise.all([serve(page(true)), serve(page(false))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: VIEWPORTS, browser, concurrency: 1, longPress: true });
	const red = report.routes.flatMap((r) => r.failures).filter((f) => !f.accepted && f.check.startsWith('hold a finger on'));
	assert.equal(red.length, 1, JSON.stringify(report.routes.flatMap((r) => r.failures).map((f) => f.check)));
	assert.equal(report.routes[0]!.longPress!.compared, 1, JSON.stringify(report.routes[0]!.longPress));
});
