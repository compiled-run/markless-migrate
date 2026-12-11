// A drawing editor's page: choosing a tool inserts its properties panel into an empty container and sets the canvas
// cursor, while a script sizes the canvas for the window; one menu opens in place inside the styled editor, another is
// portaled to the end of the body.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>.editor .wrap [role=menu] { background: white; }</style></head><body><header class="top"><button type="button" id="radix-3" aria-haspopup="menu" aria-expanded="false" data-state="closed">Help</button></header><main class="editor">
<div class="tools"><button id="lock" aria-pressed="false">Lock</button><button aria-pressed="true">Pick</button><button aria-pressed="false">Box</button><button aria-pressed="false">Pen</button></div>
<div class="props"></div>
<canvas class="board" aria-label="Board"></canvas>
<div class="wrap"><button type="button" id="radix-1" aria-haspopup="menu" aria-expanded="false" data-state="closed">Menu</button></div>
<button type="button" id="radix-2" aria-haspopup="menu" aria-expanded="false" data-state="closed">Share</button>
</main><script>
const canvas = document.querySelector('canvas');
canvas.style.width = innerWidth + 'px';
canvas.style.height = innerHeight + 'px';
const panels = { Pick: '', Box: '<section class="panel"><h3>Stroke</h3><button>Thin</button></section>', Pen: '<section class="panel"><h3>Ink</h3></section>' };
const tools = [...document.querySelectorAll('.tools button:not(#lock)')];
for (const t of tools) t.addEventListener('click', () => {
	for (const o of tools) o.setAttribute('aria-pressed', String(o === t));
	document.querySelector('.props').innerHTML = panels[t.textContent];
	canvas.style.cursor = t.textContent === 'Pick' ? '' : 'crosshair';
});
const lock = document.getElementById('lock');
lock.addEventListener('click', () => lock.setAttribute('aria-pressed', String(lock.getAttribute('aria-pressed') !== 'true')));
const items = { 'radix-1': ['Open', 'Save'], 'radix-2': ['Copy link', 'Email'], 'radix-3': ['Shortcuts', 'About'] };
const guard = () => Object.assign(document.createElement('span'), { tabIndex: 0 });
const close = () => {
	for (const w of document.querySelectorAll('[data-radix-popper-content-wrapper]')) w.remove();
	for (const g of document.querySelectorAll('[data-radix-focus-guard]')) g.remove();
	for (const b of document.querySelectorAll('[aria-haspopup=menu]')) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('data-state', 'closed'); b.removeAttribute('aria-controls'); }
};
document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
document.addEventListener('pointerdown', (event) => {
	const t = event.target.closest('[aria-haspopup=menu]');
	if (event.target.closest('[role=menu]')) return;
	close();
	if (!t) return;
	const start = guard();
	const end = guard();
	start.setAttribute('data-radix-focus-guard', '');
	end.setAttribute('data-radix-focus-guard', '');
	document.body.prepend(start);
	document.body.append(end);
	t.setAttribute('aria-expanded', 'true');
	t.setAttribute('data-state', 'open');
	t.setAttribute('aria-controls', t.id + '-c');
	const w = document.createElement('div');
	w.setAttribute('data-radix-popper-content-wrapper', '');
	w.style.cssText = 'position: fixed; left: 0px; top: 0px; transform: translate(10px, 40px)';
	w.innerHTML = '<div role="menu" id="' + t.id + '-c" aria-labelledby="' + t.id + '" data-state="open" data-radix-menu-content="" tabindex="-1">' + items[t.id].map((i) => '<div role="menuitem" tabindex="-1">' + i + '</div>').join('') + '</div>';
	if (t.id !== 'radix-2') t.after(w);
	else document.body.append(w);
});
</script></body></html>`;

let server: Server;
let origin: string;
let app: string;
let page: string;
let layers: string[];
let outside: string[];
// The files served layers are fetched from (public/_converted/layers/<hash>/index.html).
let served: string[];
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'inserted-panel-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inserted-panel', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const dir = join(app, 'components', 'converted', 'layers');
	layers = await Promise.all((await readdir(dir).catch(() => [])).map((f) => readFile(join(dir, f), 'utf8')));
	outside = await Promise.all(['document.tsrx', join('components', 'converted', 'body-extras.tsrx')].map((f) => readFile(join(app, f), 'utf8').catch(() => '')));
	const files = join(app, 'public', '_converted', 'layers');
	served = await Promise.all((await readdir(files, { recursive: true }).catch(() => [] as string[])).filter((f) => f.endsWith('.html')).map((f) => readFile(join(files, f), 'utf8')));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test("the panel a tool's choice inserts into an empty container is written for that tool's state, and a toggle beside the tools still switches", () => {
	const tools = /<div class="props">(.*?)<\/div>/s.exec(page)?.[1] ?? '';
	const box = /@if \((rg\d+) === 1\) \{ <><section class="panel"><h3>Stroke<\/h3><button>Thin<\/button><\/section><\/> \}/.exec(tools);
	assert.ok(box, `Box's panel in its state: ${tools}`);
	assert.match(tools, new RegExp(`@if \\(${box[1]} === 2\\) \\{ <><section class="panel"><h3>Ink</h3></section></> \\}`), "Pen's panel in its state");
	assert.doesNotMatch(tools, new RegExp(`${box[1]} === 0`), 'Pick shows no panel');
	assert.match(page, /<button id="lock" aria-pressed=\{(tg\d+) \? "true" : "false"\}[^>]*onClick=\{\(\) => \{ \1 = !\1; \}\}/, 'Lock is a toggle of its own');
});

test('a size the page script set on the canvas for the window is not written as a tool state; the cursor a tool sets is', () => {
	const canvas = /<canvas class="board" aria-label="Board"[^>]*>/.exec(page)?.[0] ?? '';
	assert.match(canvas, /style=\{rg\d+ === 0 \? "" : rg\d+ === 1 \? "cursor: crosshair;" : "cursor: crosshair;"\}/, canvas);
	assert.doesNotMatch(canvas, /width|height/, canvas);
});

test("a menu the old page opened inside a styled container it loaded with is served as a file, mounted inside a copy of that container at the end of the body; one it portaled to the body is a layer there", () => {
	const all = [page, ...outside, ...layers, ...served];
	assert.equal(all.filter((source) => source.includes('>Open<')).length, 1, "Menu's items are written once");
	assert.doesNotMatch(page, />Open</, "Menu's items are not in the page's markup");
	assert.ok(served.some((html) => html.includes('>Open<')), "Menu's items are in a served file");
	const shell = [...outside, ...layers].find((source) => /<template data-mm-layer-src=/.test(source) && /<div class="wrap"[^>]*data-mm-ancestor/.test(source));
	assert.ok(shell, `Menu's shell is under a copy of its container: ${layers.join('\n')}`);
	assert.match(shell!, /<div class="wrap"[^>]*data-mm-ancestor[^>]*><div data-radix-popper-content-wrapper=""[^>]*hidden data-mm-layer="[^"]+"/, 'the copy holds the hidden layer');
	assert.doesNotMatch(page, /Copy link/, "Share's menu is not in the page's markup");
	assert.equal(layers.filter((source) => source.includes('Copy link') && /data-mm-layer=/.test(source)).length, 1, "Share's menu is a layer");
	assert.equal(all.filter((source) => source.includes('Shortcuts')).length, 1, "Help's menu is written once");
	assert.ok(served.some((html) => html.includes('>Shortcuts<')), "Help's menu is in a served file");
	assert.ok([...outside, ...layers].some((source) => /<header class="top"[^>]*data-mm-ancestor[^>]*>(?:(?!<\/header>).)*data-mm-layer=/s.test(source)), "Help's shell is under a copy of its header");
});
