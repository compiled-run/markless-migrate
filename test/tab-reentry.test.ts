import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeReentry } from '../src/check/reentry-compare.ts';
import { observeReentry } from '../src/check/reentry.ts';
import { runCheck } from '../src/check/run.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A month of days as a roving-tabindex grid: arrows move the focused day, PageUp shows the month before and renders the grid again.
// `lost` drops the tab stop on that render, so Tab coming back passes over the grid. A toolbar beside it moves with arrows only.
const calendar = (lost: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Calendar</title><style>body{margin:0;font:16px sans-serif}button{margin:2px}</style></head><body><main>
<h1>Calendar</h1>
<div role="toolbar" aria-label="Format" id="bar"><button tabindex="0">Bold</button><button tabindex="-1">Italic</button><button tabindex="-1">Underline</button></div>
<button id="prev" aria-label="Previous month">&lsaquo;</button>
<h2 id="caption"></h2>
<div role="grid" aria-labelledby="caption" id="grid"></div>
<button>After the calendar</button>
</main>
<script>
let month = 5, day = 3, stop = true;
const render = (focus) => {
	caption.textContent = 'Month ' + month;
	grid.innerHTML = '<div role="row">' + Array.from({ length: 7 }, (_, i) => '<span role="gridcell"><button tabindex="' + (stop && i + 1 === day ? 0 : -1) + '">Day ' + (i + 1) + '</button></span>').join('') + '</div>';
	if (focus) grid.querySelectorAll('button')[day - 1].focus();
};
grid.addEventListener('keydown', (e) => {
	const keys = { ArrowRight: () => (day = Math.min(7, day + 1)), ArrowLeft: () => (day = Math.max(1, day - 1)), PageUp: () => { month--; ${lost ? 'stop = false;' : ''} }, Home: () => (day = 1), End: () => (day = 7) };
	if (!keys[e.key]) return;
	e.preventDefault();
	keys[e.key]();
	render(true);
});
prev.onclick = () => { month--; render(false); };
bar.addEventListener('keydown', (e) => {
	const items = [...bar.querySelectorAll('button')];
	const at = items.indexOf(document.activeElement);
	const to = e.key === 'ArrowRight' ? Math.min(items.length - 1, at + 1) : e.key === 'ArrowLeft' ? Math.max(0, at - 1) : at;
	if (to === at) return;
	items.forEach((b, i) => (b.tabIndex = i === to ? 0 : -1));
	items[to].focus();
});
render(false);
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

async function reentry(old: string, next: string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const row = await observeReentry(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS[0]!);
	return { row, ...judgeReentry('/', row) };
}

test('a port whose grid loses its tab stop when PageUp renders it again is red: Tab back passes over the grid', async () => {
	const { row, failures, reentry: summary } = await reentry(calendar(false), calendar(true));
	assert.deepEqual(row.widgets.map((w) => `${w.role} ${w.name} ${w.how} ${w.arrow}`), ['toolbar Format roving tabindex ArrowRight', 'grid Month 5 roving tabindex ArrowRight']);
	const red = failures.map((f) => `${f.check} | ${f.expected} | ${f.actual}`);
	assert.equal(failures.length, 1, JSON.stringify(red));
	assert.equal(failures[0]!.check, 'focus leaving and re-entering grid "Month 5" after PageUp');
	assert.equal(failures[0]!.dimension, 'a11y');
	assert.equal(failures[0]!.expected, 'old: after Shift+Tab, focus on button "Previous month": ‹ (in main); after Tab, on button "Day 3" (in grid "Month 4")');
	assert.equal(failures[0]!.actual, 'new: after Shift+Tab, focus on button "Previous month": ‹ (in main); after Tab, on button "After the calendar" (in main)');
	// The arrow is compared on both widgets and PageUp on the grid; the toolbar answers neither PageUp nor End, and is listed with why.
	assert.equal(summary.compared, 3, JSON.stringify(summary));
	assert.deepEqual(summary.notCompared, ['PageUp, Shift+Tab and Tab from the tab stop of toolbar "Format": the old page does not answer PageUp', 'End, Shift+Tab and Tab from the tab stop of toolbar "Format": the old page does not answer End']);
});

test('the same widgets answered alike on both sides are no difference', async () => {
	const { failures, reentry: summary } = await reentry(calendar(false), calendar(false));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.equal(summary.compared, 3, JSON.stringify(summary));
});

test('check on the whole route reports the grid that loses its tab stop as an a11y row', async () => {
	const [a, b] = await Promise.all([serve(calendar(false)), serve(calendar(true))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, reentry: true });
	const red = report.routes.flatMap((r) => r.failures).filter((f) => !f.accepted && f.check.startsWith('focus leaving and re-entering'));
	assert.equal(red.length, 1, JSON.stringify(report.routes.flatMap((r) => r.failures).map((f) => f.check)));
	assert.equal(report.routes[0]!.reentry!.compared, 3, JSON.stringify(report.routes[0]!.reentry));
});
