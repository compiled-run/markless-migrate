import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { followUpGestures, judgeDrawing } from '../src/check/drawing-compare.ts';
import { observeDrawing } from '../src/check/drawing.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A line editor on a canvas (`saveAfterMs`: the scene is stored that long after the gesture, a debounced save; below 0, never): a drag draws a line of many points, which is then selected with handles on its first, middle and last point and a dashed box with corner handles; a handle drags its point, the line drags it whole, Escape lets go, and the scene is stored. `dead` paints the same handles but a press on one does nothing.
const lines = (dead: boolean, saveAfterMs = 0) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Lines</title><style>body{margin:0}canvas{display:block}</style></head><body><main><canvas id="c" width="1280" height="720" aria-label="Lines"></canvas></main>
<script>
const g = c.getContext('2d');
const scene = JSON.parse(localStorage.getItem('lines') ?? '[]');
let selected = -1, mode = null, moved = false;
const ends = (l) => [0, Math.floor(l.length / 2), l.length - 1];
const render = () => {
	g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
	g.lineWidth = 4; g.strokeStyle = '#222'; g.setLineDash([]);
	for (const l of scene) { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
	const l = scene[selected];
	if (!l) return;
	const xs = l.map((p) => p[0]), ys = l.map((p) => p[1]);
	const [x0, y0, x1, y1] = [Math.min(...xs) - 10, Math.min(...ys) - 10, Math.max(...xs) + 10, Math.max(...ys) + 10];
	g.lineWidth = 1; g.strokeStyle = '#36f'; g.setLineDash([4, 4]); g.strokeRect(x0, y0, x1 - x0, y1 - y0); g.setLineDash([]);
	g.fillStyle = '#36f';
	for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) g.fillRect(x - 4, y - 4, 8, 8);
	g.fillStyle = '#fff';
	for (const i of ends(l)) { g.fillRect(l[i][0] - 5, l[i][1] - 5, 10, 10); g.strokeRect(l[i][0] - 5, l[i][1] - 5, 10, 10); }
};
const near = (l, x, y) => l.some(([px, py], i) => i && Math.hypot(...[0, 1].map((k) => [px, py][k] - l[i - 1][k])) > 0 && Math.abs((x - l[i - 1][0]) * (py - l[i - 1][1]) - (y - l[i - 1][1]) * (px - l[i - 1][0])) / Math.hypot(px - l[i - 1][0], py - l[i - 1][1]) < 6 && x >= Math.min(px, l[i - 1][0]) - 6 && x <= Math.max(px, l[i - 1][0]) + 6);
let last;
c.onpointerdown = (e) => {
	const [x, y] = [e.offsetX, e.offsetY];
	last = [x, y]; moved = false;
	const l = scene[selected];
	const handle = l ? ends(l).find((i) => Math.abs(l[i][0] - x) <= 6 && Math.abs(l[i][1] - y) <= 6) : undefined;
	if (handle !== undefined) { ${dead ? 'return;' : 'mode = { point: handle }; return;'} }
	if (l && near(l, x, y)) { mode = 'move'; return; }
	selected = -1; mode = 'draw'; scene.push([[x, y]]); render();
};
c.onpointermove = (e) => {
	if (!mode) return;
	const [x, y] = [e.offsetX, e.offsetY];
	const l = mode === 'draw' ? scene[scene.length - 1] : scene[selected];
	if (mode === 'draw') l.push([x, y]);
	else if (mode === 'move') l.forEach((p) => { p[0] += x - last[0]; p[1] += y - last[1]; });
	else l[mode.point] = [x, y];
	last = [x, y]; moved = true;
	render();
	if (mode === 'draw') { g.lineWidth = 4; g.strokeStyle = '#222'; }
};
c.onpointerup = () => {
	if (mode === 'draw') { if (scene[scene.length - 1].length > 1) selected = scene.length - 1; else scene.pop(); }
	if (mode && moved) ${saveAfterMs < 0 ? '' : saveAfterMs ? `{ clearTimeout(window.saving); window.saving = setTimeout(() => localStorage.setItem('lines', JSON.stringify(scene)), ${saveAfterMs}); }` : `localStorage.setItem('lines', JSON.stringify(scene));`}
	mode = null; render();
};
addEventListener('keydown', (e) => { if (e.key === 'Escape') { selected = -1; render(); } });
render();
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

async function drawing(old: string, next: string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const row = await observeDrawing(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS[0]!);
	return { row, ...judgeDrawing('/', VIEWPORTS[0]!, row) };
}

test("a port whose line's point handles do nothing when dragged is red on each handle's drag, though it draws the same line", async () => {
	const { row, failures, drawing: verdict } = await drawing(lines(false), lines(true));
	assert.equal(verdict?.verdict, 'same', JSON.stringify(verdict));
	const red = failures.map((f) => `${f.check}: ${f.actual}`);
	for (const end of ['start', 'end', 'middle']) assert.ok(red.some((f) => f.includes(`then drag the drawn path's ${end}: drag from`) && f.includes('nothing happens')), JSON.stringify({ red, tried: row.tried }));
	assert.ok(failures.every((f) => f.dimension === 'behaviour' && f.expected.includes('and the page stores it')), JSON.stringify(failures));
	assert.ok(verdict!.followUps!.gestures > 3 && verdict!.followUps!.differs === failures.length, JSON.stringify(verdict!.followUps));
	assert.ok(!red.some((f) => f.includes('selection\'s top left corner')), 'a corner the old page does nothing with is not compared');
});

test('the same line editor on both sides is no difference, with every gesture the old page answers compared', async () => {
	const { failures, drawing: verdict } = await drawing(lines(false), lines(false));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.ok(verdict!.followUps!.compared >= 3, JSON.stringify(verdict!.followUps));
});

test('a port that stores the scene 700 ms after each gesture (a debounced save) stores it as the old page does: the timers the gesture set are waited for', async () => {
	const { failures, drawing: verdict } = await drawing(lines(false), lines(false, 700));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.ok(verdict!.followUps!.compared >= 3, JSON.stringify(verdict!.followUps));
});

test('a port that never stores the scene stays red on the gestures the old page stores, after the timers are waited for', async () => {
	const { failures } = await drawing(lines(false), lines(false, -1));
	assert.ok(failures.length >= 3 && failures.every((f) => f.actual === 'new: the canvas changes alike, but nothing is stored'), JSON.stringify(failures.map((f) => f.actual)));
});

test("the gestures come from the drag and the selection's pixels: a handle near a drag end is pressed at its middle, and a drag stays on the canvas", () => {
	const box = { x: 0, y: 0, width: 100, height: 100 };
	const mask = new Uint8Array(100 * 100);
	for (let y = 20; y < 30; y++) for (let x = 60; x < 70; x++) mask[y * 100 + x] = 1;
	const gestures = followUpGestures({ box, from: { x: 30, y: 30 }, to: { x: 62, y: 22 } }, { width: 100, mask, around: { x: 60, y: 20, width: 10, height: 10 } });
	const end = gestures.find((g) => g.what === "drag the drawn path's end");
	assert.deepEqual(end?.from, { x: 65, y: 25 });
	for (const g of gestures) for (const p of [g.from, ...(g.to ? [g.to] : [])]) assert.ok(p.x >= 2 && p.y >= 2 && p.x <= 97 && p.y <= 97, JSON.stringify(g));
});
