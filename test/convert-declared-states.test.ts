// A drawing editor's page whose markup only scripted input shows: a drag on the canvas inserts the selection's panel,
// and a menu item opens a dialog portaled to the end of the body. The site declares both states in lib/site/states.json.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .selected { color: red } .modal { position: fixed }</style></head><body><main class="editor">
<canvas class="board" aria-label="Board" width="600" height="400" style="display: block; width: 600px; height: 400px"></canvas>
<div class="props"></div>
<button type="button" class="tool">Box</button>
<div class="bar"><button type="button" id="menu" aria-haspopup="menu" aria-expanded="false">Menu</button></div>
</main><script>
const canvas = document.querySelector('canvas');
const props = document.querySelector('.props');
const menu = document.getElementById('menu');
let from;
canvas.addEventListener('pointerdown', (event) => (from = { x: event.clientX, y: event.clientY }));
canvas.addEventListener('pointerup', (event) => {
	if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10) props.innerHTML = '<section class="selected"><h3>Selection</h3><button type="button">Delete</button></section>';
	from = undefined;
});
const close = () => {
	document.querySelector('[role=menu]')?.remove();
	menu.setAttribute('aria-expanded', 'false');
};
menu.addEventListener('click', () => {
	if (menu.getAttribute('aria-expanded') === 'true') return close();
	menu.setAttribute('aria-expanded', 'true');
	menu.insertAdjacentHTML('afterend', '<div role="menu"><div role="menuitem" tabindex="-1">Export image</div></div>');
	document.querySelector('[role=menuitem]').addEventListener('click', () => {
		close();
		const root = document.createElement('div');
		root.className = 'modal';
		root.innerHTML = '<div role="dialog" aria-label="Export image"><h2>Export image</h2><button type="button">Save</button></div>';
		document.body.append(root);
	});
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'shape-selected', steps: [{ action: 'click', target: { role: 'button', name: 'Box', nth: 0 } }, { action: 'drag', from: { x: 100, y: 100 }, to: { x: 250, y: 200 } }] },
	{
		name: 'export-open',
		steps: [
			{ action: 'click', target: { role: 'button', name: 'Menu', nth: 0 } },
			{ action: 'click', target: { role: 'menuitem', name: 'Export image', nth: 0 } },
		],
	},
];

let server: Server;
let origin: string;
let app: string;
let page: string;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'declared-states-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'declared-states', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const stateOf = (name: string) => new RegExp(`if \\(name === "${name}"\\) (ds\\d+) = on;`).exec(page)?.[1];

test('the page root takes each declared state from the mmstate event a part dispatches', () => {
	assert.match(page, /let ds\d+ = state\(false\);/);
	assert.match(page, /<main class="editor"[^>]*onMmstate=\{\(event\) => \{ const \{ name, on \} = \(event as CustomEvent<\{ name: string; on: boolean \}>\)\.detail;/);
	assert.ok(stateOf('shape-selected') && stateOf('export-open') && stateOf('shape-selected') !== stateOf('export-open'), page);
});

test('the panel a drag on the canvas inserts is written where it mounted, shown only in its state', () => {
	const v = stateOf('shape-selected')!;
	const props = /<div class="props">(.*?)<\/div>/s.exec(page)?.[1] ?? '';
	assert.match(props, new RegExp(`^@if \\(${v}\\) \\{ <><section class="selected"><h3>Selection</h3><button type="button">Delete</button></section></> \\}$`), props);
	assert.equal(page.split('Delete').length, 2, 'the panel is written once');
	assert.doesNotMatch(page, /data-markless-migrate-/, "the marks a replayed step leaves are not the page's");
});

test('the dialog a menu item opens is written after the page root, at the end of the body, shown only in its state', () => {
	const v = stateOf('export-open')!;
	const at = page.indexOf(`@if (${v}) { <><div class="modal"><div aria-label="Export image" role="dialog"><h2>Export image</h2><button type="button">Save</button></div></div></> }`);
	assert.ok(at > page.indexOf('</main>'), page);
	assert.equal(page.split('<h2>Export image</h2>').length, 2, 'the dialog is written once');
});

test('the page with its declared states compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('declared states are checked for shape when read', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'declared-states-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		assert.deepEqual(await readDeclaredStates(dir), []);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', steps: [{ action: 'drag', from: { x: 1 } }] }]));
		await assert.rejects(readDeclaredStates(dir), /neither a drag/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([STATES[0], STATES[0]]));
		await assert.rejects(readDeclaredStates(dir), /declared twice/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
