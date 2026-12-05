// A drawing editor's page with two dialogs a menu opens. Export image holds two switches and, only in a browser without a
// native save dialog (no `showSaveFilePicker`), a file name field whose value the script sets as a controlled input. Open
// asks for confirmation only when something is drawn; on an empty canvas it opens nothing. The site declares the field's
// state as one that loads without those globals, and the confirmation as a state that continues from the drawing.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .modal { position: fixed; inset: 0 } .name { width: 30ch }</style></head><body><main class="editor">
<canvas class="board" aria-label="Board" width="600" height="400" style="display: block; width: 600px; height: 400px"></canvas>
<div class="props"></div>
<button type="button" class="tool">Box</button>
<div class="bar"><button type="button" id="menu" aria-haspopup="menu" aria-expanded="false">Menu</button></div>
</main><script>
const canvas = document.querySelector('canvas');
const props = document.querySelector('.props');
const menu = document.getElementById('menu');
let from;
let drawn = false;
canvas.addEventListener('pointerdown', (event) => (from = { x: event.clientX, y: event.clientY }));
canvas.addEventListener('pointerup', (event) => {
	if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10) {
		drawn = true;
		props.innerHTML = '<section class="selected"><h3>Selection</h3><button type="button">Delete</button></section>';
	}
	from = undefined;
});
const close = () => {
	document.querySelector('[role=menu]')?.remove();
	menu.setAttribute('aria-expanded', 'false');
};
const modal = (html) => {
	const root = document.createElement('div');
	root.className = 'modal';
	root.innerHTML = html;
	document.body.append(root);
	return root;
};
let projectName = 'Untitled-' + new Date().toISOString().slice(0, 10);
const exportImage = () => {
	const root = modal('<div role="dialog" aria-label="Export image"><h2>Export image</h2><div class="preview"><canvas width="20" height="20"></canvas><div class="filename"></div></div>'
		+ '<label><input type="checkbox" role="switch" checked>Background</label><label><input type="checkbox" role="switch">Dark mode</label><button type="button">Save</button></div>');
	// A native save dialog names the file itself: the field is for the browsers that lack one.
	if (!('showSaveFilePicker' in window)) {
		const input = document.createElement('input');
		input.type = 'text';
		input.className = 'name';
		// As a controlled input is rendered: its value is the state's, kept as the value attribute too.
		input.defaultValue = projectName;
		input.addEventListener('input', () => (projectName = input.defaultValue = input.value));
		root.querySelector('.filename').append(input);
	}
};
const open = () => {
	if (!drawn) return;
	modal('<div role="alertdialog" aria-label="Load from file"><h2>Load from file</h2><p>Loading will replace what is drawn.</p><button type="button">Cancel</button><button type="button">Load</button></div>');
};
menu.addEventListener('click', () => {
	if (menu.getAttribute('aria-expanded') === 'true') return close();
	menu.setAttribute('aria-expanded', 'true');
	menu.insertAdjacentHTML('afterend', '<div role="menu"><div role="menuitem" tabindex="-1">Open</div><div role="menuitem" tabindex="-1">Export image</div></div>');
	const [openItem, exportItem] = document.querySelectorAll('[role=menuitem]');
	// Each item closes the menu first and acts a frame later, as a menu that unmounts before its action runs.
	openItem.addEventListener('click', () => (close(), requestAnimationFrame(open)));
	exportItem.addEventListener('click', () => (close(), requestAnimationFrame(exportImage)));
});
</script></body></html>`;

const menuItem = (name: string) => [
	{ action: 'click' as const, target: { role: 'button', name: 'Menu', nth: 0 } },
	{ action: 'click' as const, target: { role: 'menuitem', name, nth: 0 } },
];

const STATES: DeclaredState[] = [
	{ name: 'export-open', steps: menuItem('Export image') },
	{ name: 'export-open-no-save-picker', without: ['showSaveFilePicker'], steps: menuItem('Export image') },
	{ name: 'shape-drawn', steps: [{ action: 'click', target: { role: 'button', name: 'Box', nth: 0 } }, { action: 'drag', from: { x: 100, y: 100 }, to: { x: 250, y: 200 } }] },
	{ name: 'open-confirm', after: 'shape-drawn', steps: menuItem('Open') },
	{ name: 'open-empty', steps: menuItem('Open') },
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
	app = await mkdtemp(join(tmpdir(), 'dialog-fields-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'dialog-fields', private: true, type: 'module', dependencies: {} }));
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
/** The markup written after the page root, shown only in the state `v`. */
const layerOf = (v: string) => {
	const open = `@if (${v}) { <>`;
	const at = page.indexOf(open, page.indexOf('</main>'));
	return at < 0 ? undefined : page.slice(at + open.length, page.indexOf('</> }', at));
};

test('the dialog a browser with a native save dialog gets holds its switches and no file name field', () => {
	const dialog = layerOf(stateOf('export-open') ?? 'none');
	assert.ok(dialog, page);
	assert.match(dialog, /<input checked role="switch" type="checkbox" \/>Background/);
	assert.match(dialog, /<input role="switch" type="checkbox" \/>Dark mode/);
	assert.doesNotMatch(dialog, /class="name"/);
});

test('a state that loads without the save dialog writes the controlled file name field next to the switches', () => {
	const dialog = layerOf(stateOf('export-open-no-save-picker') ?? 'none');
	assert.ok(dialog, page);
	const date = new RegExp(`<div class="filename"><input class="name" type="text" value="Untitled-\\d{4}-\\d{2}-\\d{2}" /></div>`);
	assert.match(dialog, date, 'the field is written with the value the script gave it');
	assert.match(dialog, /<input checked role="switch" type="checkbox" \/>Background/);
	assert.match(dialog, /<input role="switch" type="checkbox" \/>Dark mode/);
});

test('the confirmation a menu item opens only once something is drawn is written after the page root, in its own state', () => {
	const v = stateOf('open-confirm');
	assert.ok(v && v !== stateOf('shape-drawn'), page);
	assert.equal(layerOf(v), '<div class="modal"><div aria-label="Load from file" role="alertdialog"><h2>Load from file</h2><p>Loading will replace what is drawn.</p><button type="button">Cancel</button><button type="button">Load</button></div></div>');
	assert.equal(page.split('<h2>Load from file</h2>').length, 2, 'the confirmation is written once');
	assert.equal(page.split('<h3>Selection</h3>').length, 2, 'the drawing it continues from is written once, by its own state');
});

test('the same menu item on an empty canvas opens nothing, so it has no state of its own', () => {
	assert.equal(stateOf('open-empty'), undefined);
});

test('the page with its declared states compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('the globals a state loads without are checked when read', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'dialog-fields-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		const steps = menuItem('Export image');
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', without: [], steps }]));
		await assert.rejects(readDeclaredStates(dir), /not a list of window globals/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', without: 'showSaveFilePicker', steps }]));
		await assert.rejects(readDeclaredStates(dir), /not a list of window globals/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', without: ['showSaveFilePicker'], steps }, { name: 'b', after: 'a', steps }]));
		await assert.rejects(readDeclaredStates(dir), /loads without other window globals/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', without: ['showSaveFilePicker'], steps }, { name: 'b', after: 'a', without: ['showSaveFilePicker'], steps }]));
		assert.equal((await readDeclaredStates(dir)).length, 2);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
