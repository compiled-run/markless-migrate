import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeLayerDrag } from '../src/check/layer-drag-compare.ts';
import { observeLayerDrag } from '../src/check/layer-drag.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A page with a drawer attached to the bottom edge that follows the finger (damped upward) and closes when dragged down past a quarter of its height, and a centred dialog that does not move. `dead` keeps the drawer still.
const page = (dead: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Drawer</title><style>
body{margin:0;font:16px sans-serif}
#drawer{position:fixed;left:0;right:0;bottom:0;height:320px;background:#fff;border-top:1px solid #888;touch-action:none}
#info{position:fixed;left:40px;right:40px;top:200px;height:200px;background:#fff;border:1px solid #888}
</style></head><body><main>
<h1>Drawer</h1>
<button id="pull" aria-haspopup="dialog" aria-expanded="false">Open drawer</button>
<button id="more" aria-haspopup="dialog" aria-expanded="false">More info</button>
</main>
<div id="drawer" role="dialog" aria-label="Settings" hidden><h2>Settings</h2><p>Drag me</p><button id="shut">Close</button></div>
<div id="info" role="dialog" aria-label="About" hidden><h2>About</h2><p>This one stays put.</p></div>
<script>
const show = (el, by, on) => { el.hidden = !on; by.setAttribute('aria-expanded', String(on)); };
pull.onclick = () => show(drawer, pull, true);
more.onclick = () => show(info, more, true);
shut.onclick = () => show(drawer, pull, false);
let startY = null, dy = 0;
${dead ? '' : `drawer.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; startY = e.clientY; dy = 0; drawer.setPointerCapture(e.pointerId); });
drawer.addEventListener('pointermove', (e) => { if (startY === null) return; dy = e.clientY - startY; drawer.style.transform = 'translateY(' + (dy > 0 ? dy : -Math.sqrt(-dy) * 2) + 'px)'; });
const end = () => { if (startY === null) return; startY = null; drawer.style.transform = ''; if (dy > drawer.offsetHeight / 4) show(drawer, pull, false); dy = 0; };
drawer.addEventListener('pointerup', end);
drawer.addEventListener('pointercancel', end);`}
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

const phone = VIEWPORTS.find((v) => v.isMobile)!;

async function drags(old: string, next: string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const row = await observeLayerDrag(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', phone);
	return { row, ...judgeLayerDrag('/', row) };
}

test('a port whose drawer does not follow the finger is red on each drag the original follows; a dialog the original keeps still is not compared', async () => {
	const { row, failures, layerDrag } = await drags(page(false), page(true));
	const red = failures.map((f) => `${f.check}: ${f.expected} / ${f.actual}`);
	assert.deepEqual(row.layers.map((l) => [l.layer, l.edge]), [['dialog "Settings"', 'bottom'], ['dialog "About"', undefined]], JSON.stringify(row.layers));
	assert.ok(red.some((f) => f.startsWith('drag dialog "Settings" down 128 px with a finger at mobile (opened by tapping button "Open drawer", attached to the bottom edge)') && f.includes('old: moves by (0, 64) px midway, closes once released') && f.endsWith('new: does not move midway, stays open once released')), JSON.stringify(red));
	assert.ok(red.some((f) => f.startsWith('drag dialog "Settings" up') && f.includes('stays open once released') && f.endsWith('new: does not move midway, stays open once released')), JSON.stringify(red));
	assert.equal(failures.length, 2, JSON.stringify(red));
	assert.ok(failures.every((f) => f.dimension === 'behaviour' && f.viewport === 'mobile'), JSON.stringify(failures));
	assert.equal(layerDrag.compared, 2, JSON.stringify(layerDrag));
	assert.ok(layerDrag.notCompared.length === 2 && layerDrag.notCompared.every((n) => n.startsWith('drag dialog "About"') && n.endsWith('the old layer does not move while dragged')), JSON.stringify(layerDrag.notCompared));
});

test('the same drawer dragged alike on both sides is no difference', async () => {
	const { failures, layerDrag } = await drags(page(false), page(false));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.equal(layerDrag.compared, 2, JSON.stringify(layerDrag));
});

test('check on the whole route reports the drawer that does not follow as behaviour rows', async () => {
	const [a, b] = await Promise.all([serve(page(false)), serve(page(true))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, layerDrag: true });
	const red = report.routes.flatMap((r) => r.failures).filter((f) => !f.accepted && f.check.startsWith('drag dialog "Settings"'));
	assert.equal(red.length, 2, JSON.stringify(report.routes.flatMap((r) => r.failures).map((f) => f.check)));
	assert.equal(report.routes[0]!.layerDrag!.compared, 2, JSON.stringify(report.routes[0]!.layerDrag));
});
