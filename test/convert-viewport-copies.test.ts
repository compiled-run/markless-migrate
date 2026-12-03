// A page whose script mounts another header below 600 px: the port holds both, each shown by CSS at its own widths.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { convert } from '../src/convert/index.ts';
import { body, parseDocument } from '../src/convert/dom.ts';
import { learnBreakpoint, viewportDiff, viewportsDiffer } from '../src/convert/viewport-copies.ts';

const DESKTOP = '<nav class="bar"><a href="/docs">Docs</a><input id="q" aria-label="Find"><button type="button" class="tool" aria-pressed="false">Pen</button></nav>';
const PHONE = '<div class="mobile-bar"><button type="button" aria-controls="drawer">Menu</button><div id="drawer"><label for="q">Search</label><input id="q"></div><button type="button" class="tool" aria-pressed="false">Pen</button></div>';

// `live` re-renders when the width crosses 600 px; otherwise the page reads its width once, at load.
const page = (live: boolean) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Notes</title><style>body { margin: 0 } .bar, .mobile-bar { display: flex }</style></head><body>
<div id="app"><header id="top"></header><main class="main"><h1>Notes</h1><p id="hint"></p></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => {
	document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)};
	document.querySelector('main').className = q.matches ? 'main main--phone' : 'main';
	document.getElementById('hint').textContent = q.matches ? 'Tap a note.' : 'Click a note.';
};
document.addEventListener('click', (event) => {
	const tool = event.target.closest('.tool');
	if (tool) tool.setAttribute('aria-pressed', tool.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
});
${live ? "q.addEventListener('change', render);" : ''}
render();
</script></body></html>`;

const serve = (html: string): Promise<{ server: Server; origin: string }> =>
	new Promise((done) => {
		const server = createServer((req, res) => {
			const path = new URL(req.url ?? '/', 'http://x').pathname;
			res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});

async function convertApp(origin: string, name: string): Promise<{ app: string; page: string; css: string }> {
	const app = await mkdtemp(join(tmpdir(), name));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name, private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	const report = await convert({ old: origin, app, only: ['/'] });
	const out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const css: string[] = [];
	const read = async (dir: string): Promise<void> => {
		for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
			if (entry.isDirectory()) await read(join(dir, entry.name));
			else if (entry.name.endsWith('.css')) css.push(await readFile(join(dir, entry.name), 'utf8'));
		}
	};
	await read(join(app, 'public'));
	return { app, page: out, css: css.join('\n') };
}

let server: Server;
let app: string;
let out: string;
let css: string;
before(async () => {
	const served = await serve(page(true));
	server = served.server;
	({ app, page: out, css } = await convertApp(served.origin, 'viewport-copies-'));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test('a header the script mounts only below 600 px is written beside the desktop one, each marked with the widths it shows at', () => {
	assert.match(out, /<nav class="bar" data-mm-media="\(min-width: 600px\)">/, out);
	assert.match(out, /<div class="mobile-bar" data-mm-media="\(max-width: 599\.98px\)">/, out);
	assert.ok(out.indexOf('class="mobile-bar"') < out.indexOf('class="bar"'), 'the phone header is where the phone page mounted it');
	assert.equal(out.split('<h1>Notes</h1>').length, 2, 'what both pages show is written once');
	assert.doesNotMatch(out, /main--phone|Tap a note/, 'a class or text that differs is not a copy');
});

test('each copy is hidden by CSS where its widths do not apply', () => {
	assert.ok(css.includes('@media not all and (min-width: 600px) { [data-mm-media="(min-width: 600px)"] { display: none !important; } }'), css);
	assert.ok(css.includes('@media not all and (max-width: 599.98px) { [data-mm-media="(max-width: 599.98px)"] { display: none !important; } }'), css);
});

test("the phone copy's ids that the desktop markup holds too are its own, with its references following", () => {
	assert.match(out, /<input id="q" aria-label="Find"/);
	assert.match(out, /<label for="q-mobile">Search<\/label><input id="q-mobile"/, out);
	assert.match(out, /aria-controls="drawer"[^>]*>Menu/, 'an id only the copy holds keeps its name');
});

test('the toggle captured on the desktop markup is bound on the same control of the phone copy', () => {
	const pens = out.split('>Pen</button>').slice(0, -1).map((before) => before.slice(before.lastIndexOf('<button')));
	assert.equal(pens.length, 2, out);
	const state = /aria-pressed=\{(\w+) \? "true" : "false"\}/.exec(pens[0]!)?.[1];
	assert.ok(state, out);
	assert.equal(pens[1], pens[0], 'both copies take the same binding');
});

test('the page with both copies compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('the breakpoint is found by loading the page at each width when it does not render again on resize', { timeout: 120_000 }, async () => {
	const { server: once, origin } = await serve(page(false));
	const browser = await chromium.launch();
	const dir = await mkdtemp(join(tmpdir(), 'viewport-reload-'));
	try {
		const settled: Record<string, string> = {};
		for (const [name, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]] as const) {
			const context = await browser.newContext({ viewport: { width, height } });
			const p = await context.newPage();
			await p.goto(`${origin}/`);
			settled[name] = await p.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`);
			await context.close();
		}
		const learned = await learnBreakpoint(browser, origin, '/', dir, settled);
		assert.equal(learned.mode, 'reload');
		assert.equal(learned.desktopFrom, 600);
		assert.ok(learned.probes <= 13, `${learned.probes} probes`);
	} finally {
		await browser.close();
		once.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test('attribute, class and text differences alone are no subtree, and a page that shows the same subtrees learns nothing', () => {
	const a = body(parseDocument('<main class="a" style="width: 1280px"><h1>One</h1><ul><li>x</li><li>y</li></ul><div class="wide"><p>Hi</p></div></main>'));
	const b = body(parseDocument('<main class="a a--narrow" style="width: 390px"><h1>Two</h1><ul><li>x</li><li>z</li></ul><div class="narrow"><p>Hello</p></div></main>'));
	assert.deepEqual(viewportDiff(a, b), { desktop: [], phone: [] });
	assert.equal(viewportsDiffer({ desktop: '<main><p>Hi</p></main>', mobile: '<main class="m"><p>Hey</p></main>' }), false);
	assert.equal(viewportsDiffer({ desktop: '<main><nav><a href="/">Home</a></nav></main>', mobile: '<main><details><summary>Menu</summary></details></main>' }), true);
});
