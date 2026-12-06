// A drawing editor's page: choosing Draw or Shape inserts the same compact panel, whose Background and Stroke triggers each
// open a popover. With Draw on, a hint lies over the Stroke trigger, so it cannot be tapped there; with Shape on it can. The
// Stroke trigger is used with Shape on, so each state's panel opens its popover.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { parseFragment } from 'parse5';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';
import { attr, elementChildren, type Element as Tree } from '../src/convert/dom.ts';

const PANEL = '<div class="panel"><button type="button" class="trigger" title="Background" aria-haspopup="dialog" aria-expanded="false" aria-controls="radix-:r1:" data-state="closed">B</button><button type="button" class="trigger" title="Stroke" aria-haspopup="dialog" aria-expanded="false" aria-controls="radix-:r2:" data-state="closed">S</button></div>';
const POPS: Record<string, string> = {
	Background: '<div class="pop" role="dialog" id="radix-:r1:" data-state="open"><button type="button">Red</button><button type="button">Blue</button></div>',
	Stroke: '<div class="pop" role="dialog" id="radix-:r2:" data-state="open"><p>Stroke width</p><p>Stroke style</p></div>',
};

const html = `<!doctype html><html lang="en"><head><title>Draw</title><style>body { margin: 0 } .tools { height: 40px } .panel { position: absolute; top: 60px; left: 0 } .trigger { width: 40px; height: 40px } .hint { position: fixed; top: 50px; left: 40px; width: 200px; height: 60px; background: #ffd }</style></head><body>
<main><div class="tools"><button type="button" class="draw">Draw</button><button type="button" class="shape">Shape</button></div><div class="slot"></div></main><script>
const POPS = ${JSON.stringify(POPS)};
const closeAll = () => {
	document.querySelector('.pop')?.remove();
	for (const t of document.querySelectorAll('.trigger')) {
		t.setAttribute('aria-expanded', 'false');
		t.setAttribute('data-state', 'closed');
	}
};
document.addEventListener('click', (event) => {
	const tool = event.target.closest('.draw, .shape');
	if (tool) {
		closeAll();
		document.querySelector('.slot').innerHTML = ${JSON.stringify(PANEL)} + (tool.classList.contains('draw') ? '<div class="hint">Drag to draw</div>' : '');
		return;
	}
	const trigger = event.target.closest('.trigger');
	if (!trigger) return;
	const open = trigger.getAttribute('aria-expanded') === 'true';
	closeAll();
	if (open) return;
	trigger.setAttribute('aria-expanded', 'true');
	trigger.setAttribute('data-state', 'open');
	document.body.insertAdjacentHTML('beforeend', POPS[trigger.title]);
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && closeAll());
</script></body></html>`;

// Draw is declared first, so the panel the two states share is first looked in with Draw on.
const STATES: DeclaredState[] = [
	{ name: 'drawing', steps: [{ action: 'click', target: { role: 'button', name: 'Draw', nth: 0 } }] },
	{ name: 'shaping', steps: [{ action: 'click', target: { role: 'button', name: 'Shape', nth: 0 } }] },
];

let server: Server;
let app: string;
let page: string;
let layers: string[];
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
		res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'inserted-elsewhere-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inserted-elsewhere', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const dir = join(app, 'components', 'converted', 'layers');
	layers = await Promise.all((await readdir(dir).catch(() => [] as string[])).map((f) => readFile(join(dir, f), 'utf8')));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

/** Every element of a piece of markup, parsed. */
function elements(markup: string): Tree[] {
	const out: Tree[] = [];
	const walk = (el: Tree) => {
		out.push(el);
		for (const c of elementChildren(el)) walk(c);
	};
	for (const c of elementChildren(parseFragment(markup) as unknown as Tree)) walk(c);
	return out;
}

/** The text an element holds. */
const text = (el: Tree): string => (el as unknown as { childNodes: { nodeName: string; value?: string }[] }).childNodes.map((n) => (n.nodeName === '#text' ? (n.value ?? '') : text(n as unknown as Tree))).join('');

/** The layers each copy of a trigger opens: the key it names, and what the layer of that key holds. */
function opens(title: string): { key: string | undefined; holds: string }[] {
	const copies = elements(page).filter((el) => el.tagName === 'button' && attr(el, 'title') === title);
	assert.ok(copies.length, `the ${title} trigger is on the page: ${page}\n${lines.join('\n')}`);
	return copies.map((el) => {
		const key = attr(el, 'data-mm-key');
		const layer = key === undefined ? undefined : layers.flatMap(elements).find((l) => attr(l, 'data-mm-layer') === key);
		return { key, holds: layer ? text(layer) : '' };
	});
}

test('a trigger another state covers is used with a state that shows the same panel, so every copy of it opens its popover', () => {
	for (const copy of opens('Stroke')) {
		assert.ok(copy.key, `the Stroke trigger names a layer: ${page}\n${lines.join('\n')}`);
		assert.ok(copy.holds.includes('Stroke width') && copy.holds.includes('Stroke style'), `the Stroke trigger opens its popover: ${copy.holds}`);
	}
	assert.ok(!lines.some((l) => l.includes('not used:') && l.includes('could not click')), `the covered trigger is not left unused: ${lines.join('\n')}`);
});

test('a trigger its first state can use is still used there, and opens its popover', () => {
	for (const copy of opens('Background')) {
		assert.ok(copy.key, `the Background trigger names a layer: ${page}\n${lines.join('\n')}`);
		assert.ok(copy.holds.includes('Red') && copy.holds.includes('Blue'), `the Background trigger opens its popover: ${copy.holds}`);
	}
});

test('the page with both triggers compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	for (const [filename, source] of [['pages/index.tsrx', page], ...layers.map((l, i) => [`components/converted/layers/layer-${i}.tsrx`, l])] as const) {
		const result = await compileTsrxModule({ filename, source, symbols: [] });
		assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], filename);
	}
});
