// A page whose context menus only the right mouse button opens: one a right click on its canvas inserts in place at the
// pointer, one a right click on a control portals to the end of the body. The site declares both in lib/site/states.json.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { describeStep } from '../src/check/journeys-compare.ts';
import { perform } from '../src/check/journeys.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';
import { convert } from '../src/convert/index.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>body { margin: 0 } .layer { position: absolute; inset: 0; pointer-events: none } .ctx { position: absolute; pointer-events: auto } .note-menu { position: fixed }</style></head><body><main class="editor" style="position: relative">
<canvas class="board" aria-label="Board" width="600" height="400" style="display: block; width: 600px; height: 400px"></canvas>
<div class="layer"></div>
<button type="button" class="note">Note</button>
</main><script>
document.querySelector('canvas').addEventListener('contextmenu', (event) => {
	event.preventDefault();
	document.querySelector('.layer').innerHTML = '<div class="ctx" style="top: ' + event.clientY + 'px; left: ' + event.clientX + 'px"><ul class="ctx-menu"><li><button type="button">Paste</button></li><li><button type="button">Select all</button></li></ul></div>';
});
document.querySelector('.note').addEventListener('contextmenu', (event) => {
	event.preventDefault();
	const menu = document.createElement('div');
	menu.className = 'note-menu';
	menu.setAttribute('role', 'menu');
	menu.innerHTML = '<div role="menuitem" tabindex="-1">Duplicate</div><div role="menuitem" tabindex="-1">Delete note</div>';
	document.body.append(menu);
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'canvas-menu', steps: [{ action: 'rightclick', at: { x: 200, y: 150 } }] },
	{ name: 'note-menu', steps: [{ action: 'rightclick', target: { role: 'button', name: 'Note', nth: 0 } }] },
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
	app = await mkdtemp(join(tmpdir(), 'declared-right-click-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'declared-right-click', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

// A state whose markup the pointer places sets its values before it turns on.
const stateOf = (name: string) => new RegExp(`if \\(name === "${name}"\\) (?:\\{ if \\(values\\) \\{ .*? \\} )?(ds\\d+) = on`).exec(page)?.[1];

test('a right click at a point on the canvas captures the menu it inserts where it mounted, placed by state the part sets from the pointer, only in its state', () => {
	const v = stateOf('canvas-menu');
	assert.ok(v, page);
	const layer = /<div class="layer">(.*?)<\/div>\{" "\}<button/s.exec(page)?.[1] ?? '';
	assert.ok(layer.startsWith(`@if (${v}) { <><div class="ctx"`), page);
	assert.ok(layer.endsWith('</> }'), layer);
	assert.match(layer, new RegExp(`<div class="ctx" style=\\{"top: " \\+ ${v}v0 \\+ "; left: " \\+ ${v}v1 \\+ ";"\\}>`), 'the menu is placed by the values the pointer moved in a second capture');
	assert.match(page, new RegExp(`let ${v}v0 = state\\("150px"\\);`), 'it starts where the old page put it for the captured click');
	assert.match(page, new RegExp(`let ${v}v1 = state\\("200px"\\);`));
	assert.match(layer, /<ul class="ctx-menu"><li><button type="button">Paste<\/button><\/li>/);
	assert.equal(page.split('Select all').length, 2, 'the menu is written once');
});

test('a right click on a control captures the menu it portals to the end of the body, after the page root, only in its state', () => {
	const v = stateOf('note-menu');
	assert.ok(v, page);
	const at = page.indexOf(`@if (${v}) { <><div class="note-menu" role="menu">`);
	assert.ok(at > page.indexOf('</main>'), page);
	assert.equal(page.split('Delete note').length, 2, 'the menu is written once');
});

test('the page with its right-click states compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('a right click at a point is checked for shape when read', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'declared-right-click-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
		assert.deepEqual(await readDeclaredStates(dir), STATES);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', steps: [{ action: 'rightclick', at: { x: 1 } }] }]));
		await assert.rejects(readDeclaredStates(dir), /a right click at a point/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("check's replay presses the right button on a step's target", async () => {
	const browser = await chromium.launch();
	try {
		const tab = await browser.newPage();
		await tab.setContent(PAGE);
		const step = { action: 'rightclick', target: { role: 'button', name: 'Note', nth: 0 } } as const;
		assert.equal(describeStep(step), 'right-click button "Note"');
		await perform(tab, step);
		assert.deepEqual(await tab.getByRole('menuitem').allTextContents(), ['Duplicate', 'Delete note']);
	} finally {
		await browser.close();
	}
});
