// A page whose script gives its root an extra class below 600 px, beside the other header it mounts there: the look that
// class gives is the phone's from the first paint, with no script, and never the desktop's.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { convert } from '../src/convert/index.ts';
import { widthClassCss } from '../src/convert/width-classes.ts';

const PAGE = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Notes</title><style>body { margin: 0 } .bar, .mobile-bar { display: flex; height: 40px } .app--phone .main { padding-top: 64px } .app--wide .main { max-width: 900px }</style></head><body>
<div id="app" class="app"><header id="top"></header><main class="main"><h1>Notes</h1><p>Groceries</p></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => {
	document.getElementById('top').innerHTML = q.matches ? '<div class="mobile-bar"><button type="button">Menu</button></div>' : '<nav class="bar"><a href="/docs">Docs</a></nav>';
	document.getElementById('app').className = q.matches ? 'app app--phone' : 'app app--wide';
};
q.addEventListener('change', render);
render();
</script></body></html>`;

let server: Server;
let app: string;
let out: string;
let css: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
		res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'width-classes-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'width-classes', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const sheets: string[] = [];
	for (const entry of await readdir(join(app, 'public'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.css')) sheets.push(await readFile(join(app, 'public', entry), 'utf8'));
	css = sheets.join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test('the root keeps its desktop classes and names the classes each width alone gives it', () => {
	const root = /<div id="app"[^>]*>/.exec(out)?.[0];
	assert.ok(root, out);
	assert.match(root, /class="app app--wide"/, root);
	assert.match(root, /data-mm-phone-class="app--phone"/, root);
	assert.match(root, /data-mm-desktop-class="app--wide"/, root);
});

test('with no script, each width shows the look its own class gives, as the old page does', { timeout: 60_000 }, async () => {
	const root = /<div id="app"[^>]*>/.exec(out)![0].replace(/ on\w+=\{[^}]*\}/g, '');
	const browser = await chromium.launch();
	try {
		for (const [width, height] of [[390, 844], [1280, 800]] as const) {
			const look = async (html: string, script: boolean) => {
				const context = await browser.newContext({ viewport: { width, height }, javaScriptEnabled: script });
				const p = await context.newPage();
				await p.setContent(html);
				const style = await p.evaluate(() => {
					const s = getComputedStyle(document.querySelector('.main')!);
					return { paddingTop: s.paddingTop, maxWidth: s.maxWidth };
				});
				await context.close();
				return style;
			};
			const old = await look(PAGE, true);
			const port = await look(`<!doctype html><style>${css}</style><body>${root}<main class="main"><h1>Notes</h1></main></div></body>`, false);
			assert.deepEqual(port, old, `at ${width} px`);
		}
	} finally {
		await browser.close();
	}
});

test('a rule naming a class one width alone gives keeps its place and specificity, and matches the marked element only at that width', () => {
	const css = '.a .x { color: red } @media print { .w.y { top: 0 } } .z { left: 0 }';
	assert.equal(
		widthClassCss(css, [{ desktopFrom: 600, phone: new Set(['a']), desktop: new Set(['w']) }]),
		'.a .x { color: red } @media (max-width: 599.98px) { [data-mm-phone-class~="a"] .x { color: red } } @media print { .w:not(:where([data-mm-desktop-class~="w"])).y { top: 0 } @media (min-width: 600px) { .w.y { top: 0 } } } .z { left: 0 }',
	);
});
