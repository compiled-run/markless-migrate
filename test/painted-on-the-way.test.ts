import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { checkProbes } from '../src/check/probes.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS, type Failure } from '../src/check/types.ts';

const page = (body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Sketch</title><style>body{margin:0;font:16px sans-serif}#canvas{position:relative;width:1280px;height:600px;background:#f4f4f4}#shape{position:absolute;left:200px;top:150px;width:120px;height:80px}</style></head><body><main>${body}</main></body></html>`;

// A canvas with one selected shape that its button removes; `flash` puts a welcome panel over the whole view for two frames first, as a port whose empty-document state is true for a moment.
const shapes = (flash: 'none' | 'port' | 'both') =>
	page(`<h1>Sketch</h1><div id="canvas"><button id="shape" aria-pressed="true">Shape 1</button></div><p id="count">1 shape</p>
<script>
shape.onclick = () => {
	shape.remove();
	count.textContent = '0 shapes';
	${flash === 'none' ? '' : `const welcome = document.createElement('section');
	welcome.setAttribute('aria-label', 'Welcome');
	welcome.style.cssText = 'position:fixed;inset:0;background:#fff;display:grid;place-items:center';
	welcome.textContent = 'Welcome to Sketch: start a new drawing';
	document.body.append(welcome);
	requestAnimationFrame(() => requestAnimationFrame(() => welcome.remove()));`}
};
</script>`);

// A right-click menu over a canvas; `jump` paints it at the top left corner first and puts it at the pointer two frames later, `slide` slides it in from 40 px above on both sides.
const canvasMenu = (how: 'place' | 'jump' | 'slide') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Board</title><style>body{margin:0;font:16px sans-serif}#cm{position:fixed;width:180px;background:#fff;border:1px solid #888}#cm div{padding:8px}@keyframes in{from{transform:translateY(-40px);opacity:.2}to{transform:none;opacity:1}}.slide{animation:in .25s ease-out}</style></head><body><main><div id="area" style="margin:200px 0 0 300px;width:500px;height:300px;border:1px dashed">Right click here</div></main>
<div id="cm" role="menu" hidden><div role="menuitem">Copy</div><div role="menuitem">Paste</div><div role="menuitem">Bring to front</div></div>
<script>
const close = () => { cm.hidden = true; cm.classList.remove('slide'); };
area.oncontextmenu = (e) => {
	e.preventDefault();
	cm.hidden = false;
	const place = () => { cm.style.left = e.clientX + 'px'; cm.style.top = e.clientY + 'px'; };
	${how === 'jump' ? "cm.style.left = '0px'; cm.style.top = '0px'; requestAnimationFrame(() => requestAnimationFrame(place));" : how === 'slide' ? "place(); cm.classList.add('slide');" : 'place();'}
};
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
addEventListener('click', (e) => { if (!cm.contains(e.target)) close(); });
for (const i of cm.children) i.onclick = close;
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

const painted = (failures: readonly Failure[]) => failures.filter((f) => !f.accepted && /painted on the way/.test(`${f.expected} ${f.actual}`));

async function journeys(old: string, next: string): Promise<Failure[]> {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1 });
	return report.routes.flatMap((r) => r.failures);
}

async function probes(old: string, next: string): Promise<Failure[]> {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	return (await checkProbes(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS[0]!)).failures;
}

test('a port that flashes a whole-view panel for two frames when a step removes the selected shape is red on the click and on the keys, where the old page goes straight to the result', async () => {
	const red = painted(await journeys(shapes('none'), shapes('port')));
	const click = red.find((f) => f.check === 'click button "Shape 1"');
	assert.ok(click, JSON.stringify(red.map((f) => f.check)));
	assert.match(click.actual, /region "Welcome" shown at \(0, 0\) 1280x\d+ and gone at the result/);
	assert.match(click.expected, /paints nothing on the way/);
	assert.ok(red.some((f) => /^press (Enter|Space) on button "Shape 1"/.test(f.check) && f.dimension === 'a11y'), JSON.stringify(red.map((f) => f.check)));
});

test('a right-click menu the port paints at the top left corner before it moves to the pointer is red at the right click, though it settles where the old one does', async () => {
	const red = painted(await probes(canvasMenu('place'), canvasMenu('jump')));
	const opened = red.find((f) => /^context menu probe of area "Right click here": .*\(step 1 of \d+: right-click it\)$/.test(f.check));
	assert.ok(opened, JSON.stringify(red.map((f) => f.check)));
	assert.match(opened.actual, /menu "Copy Paste Bring to front" painted at \(0, 0\) 18\dx\d+ before it settles at \(\d+, \d+\) 18\dx\d+/);
});

test('what both pages paint on the way alike, a panel shown for two frames and a menu sliding in, is no difference', async () => {
	const [flash, slide, same] = await Promise.all([journeys(shapes('both'), shapes('both')), probes(canvasMenu('slide'), canvasMenu('slide')), probes(canvasMenu('jump'), canvasMenu('jump'))]);
	assert.deepEqual(painted(flash).map((f) => f.check), []);
	assert.deepEqual(painted(slide).map((f) => f.check), []);
	assert.deepEqual(painted(same).map((f) => f.check), []);
});
