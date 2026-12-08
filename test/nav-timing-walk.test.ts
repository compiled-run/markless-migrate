import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { chooseSteps, measureNavTiming } from '../src/check/nav-timing.ts';
import { navRows } from '../src/check/nav-timing-verdicts.ts';

// An in-place router over the same pages, whose /gamma page covers itself with a layer 800 ms after it shows (a dialog that
// opens on its own a moment after load): a link pressed at once on /gamma is followed, a link pressed once the page has
// settled lands on the layer. In the order the walk tries links, /alpha then /gamma come first.
const router = `
const show = () => { if (location.pathname === '/gamma') setTimeout(() => document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;z-index:9"></div>'), 800); };
show();
document.addEventListener('click', async (e) => {
	const a = e.target.closest('a[href]');
	if (!a) return;
	e.preventDefault();
	const page = await fetch(new URL(a.href).pathname + '.data').then((r) => r.json());
	history.pushState(null, '', a.href);
	document.querySelector('main').innerHTML = '<h2>' + page.title + '</h2><p>' + page.title + ' body</p>';
	show();
});`;

function site(): Server {
	return createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path.endsWith('.data')) return void setTimeout(() => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ title: path.slice(1, -5) })), 50);
		const links = ['alpha', 'beta', 'gamma'].map((n) => `<li><a href="/${n}">${n}</a></li>`).join('');
		const name = path.slice(1) || 'home';
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html><body><header><h1>Site</h1></header><aside><ul>${links}</ul></aside><main><h2>${name}</h2><p>${name} body</p></main><script>${router}</script></body></html>`);
	});
}

const servers: Server[] = [];
const origins: string[] = [];
before(async () => {
	for (let i = 0; i < 2; i++) {
		const server = site();
		await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
		servers.push(server);
		origins.push(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
	}
});
after(() => {
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

const cell = { browser: 'chromium', profile: 'fast', mode: 'dwell-250' } as const;

test('the walk presses each link after the page has settled, as a measured run does, so it never keeps a link a layer opened later covers', async () => {
	const browser = await chromium.launch();
	try {
		for (let i = 0; i < 3; i++) {
			const steps = await chooseSteps(browser, origins[0]!, '/home', cell);
			assert.deepEqual(steps.map((s) => `${s.target} ${s.kind}`), ['/alpha first', '/beta first', '/alpha revisit'], 'the same links every time, none pressed from /gamma');
		}
	} finally {
		await browser.close();
	}
});

test('the same site on both sides gets every row checked: no press the original cannot make', async () => {
	const timing = await measureNavTiming({ old: origins[0]!, new: origins[1]! }, '/home', { cells: [cell], runs: 7, layouts: 1 });
	const rows = navRows(timing);
	assert.deepEqual(rows.map((r) => r.verdict === 'not checked'), [false, false], JSON.stringify(rows));
});
