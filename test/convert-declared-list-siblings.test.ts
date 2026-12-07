// An editor whose root holds two canvases and a layer of controls, and beside them one tag per item in view that the
// page's script adds. The site declares the tags as a list with the root as its container: the root's own children
// are kept as the page writes them, where they were, and only the tags become a keyed @for over the items a part
// supplies. The converted page is compiled and its mmlist handler and render run as the browser runs them.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { ListPlan, type CapturedList, type DeclaredList } from '../src/convert/declared-lists.ts';
import { attr, body, elementChildren, find, parseDocument, textContent, walk, type Element, type Node } from '../src/convert/dom.ts';
import { convert } from '../src/convert/index.ts';
import { emitChildren } from '../src/convert/tsrx.ts';

const UI = `<div class="ui-layer"><div class="toolbar" role="toolbar" aria-label="Tools"><button type="button" id="add-tag" class="tool">Add tag</button><button type="button" id="zoom-in" class="tool" aria-label="Zoom in">+</button><button type="button" id="zoom-out" class="tool" aria-label="Zoom out">-</button></div><label class="field">Name <input id="tag-name" class="name" value="Note"></label><select id="tag-color" aria-label="Color"><option value="red">Red</option><option value="blue">Blue</option></select><p class="status" id="status">Ready</p></div>`;
const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .editor-root { position: relative; width: 640px; height: 400px } canvas { position: absolute; inset: 0; pointer-events: none } .ui-layer { position: relative } .tag { position: absolute }</style></head><body><main class="app">
<div class="editor-root"><canvas class="a" width="640" height="400"></canvas><canvas class="b" width="640" height="400"></canvas>${UI}</div>
</main><script>
const root = document.querySelector('.editor-root');
const name = document.getElementById('tag-name');
const status = document.getElementById('status');
let n = 0;
document.getElementById('add-tag').addEventListener('click', () => {
	n += 1;
	root.insertAdjacentHTML('beforeend', '<div class="tag" id="tag-' + n + '" style="left: ' + n * 40 + 'px; top: ' + n * 20 + 'px">' + name.value + ' ' + n + '</div>');
	status.textContent = n + ' tags';
});
</script></body></html>`;

const add = { action: 'click' as const, target: { role: 'button', name: 'Add tag', nth: 0 } };
const LISTS: DeclaredList[] = [{ name: 'tags', steps: [add, add], container: '.editor-root', row: '.tag', key: 'id', fields: { label: { text: ':scope' }, id: { attr: 'id' }, style: { attr: 'style' } } }];

type Graph = { read: (id: string) => unknown; write: (w: { graphNodeId: string; value: unknown }) => void };
type Symbol = (context: { event?: unknown; graph: Graph; arm?: number }) => { arm: number; html: string } | undefined;

let server: Server;
let app: string;
let page: string;
let onMmlist: Symbol;
let render: Symbol;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'declared-list-siblings-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'declared-list-siblings', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'lists.json'), JSON.stringify(LISTS));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	// The page as Markless compiles it: the mmlist handler and the render of the page's markup with its rows.
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
	// What the compiled modules import from @markless/web, resolved where the compiler resolves it.
	const fromCompiler = createRequire(createRequire(import.meta.url).resolve('@markless/compiler'));
	const web = (specifier: string) => pathToFileURL(fromCompiler.resolve(specifier)).href;
	const load = async (source: string) => (await import(`data:text/javascript;base64,${Buffer.from(source.replace(/from "(@markless\/web\/[^"]+)"/g, (_, s: string) => `from ${JSON.stringify(web(s))}`)).toString('base64')}`)) as Record<string, unknown>;
	const { marklessRenderData } = (await load(compiled.publicRenderModule.renderDataModuleSource)) as { marklessRenderData: { interactions: { eventName: string; symbolIds: string[] }[] } };
	const handler = marklessRenderData.interactions.find((i) => i.eventName === 'mmlist')!.symbolIds[0];
	const symbol = async (m: { symbolId: string; exportName: string; source: string }) => (await load(m.source))[m.exportName] as Symbol;
	const modules = compiled.symbolModules.modules;
	onMmlist = await symbol(modules.find((m) => m.symbolId === handler)!);
	const branches = await Promise.all(modules.filter((m) => m.kind === 'branch-update').map(symbol));
	render = (context) => branches.map((b) => b(context)).find((r) => r?.html.includes('editor-root'));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

// Markup compared by what it says: tag, attributes in name order, text.
const canon = (n: Node): string => {
	if (n.nodeName === '#text') return textContent(n);
	if (!('tagName' in n)) return '';
	const el = n as Element;
	const attrs = [...el.attrs].sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => ` ${a.name}="${a.value}"`).join('');
	return `<${el.tagName}${attrs}>${el.childNodes.map(canon).join('')}</${el.tagName}>`;
};
const rootIn = (html: string) => find(body(parseDocument(html)), (el) => attr(el, 'class') === 'editor-root')!;
const OLD = rootIn(PAGE);

/** The editor root as the compiled page renders it once a part dispatched mmlist with these items. */
function shown(items: { key: string; id?: string; label?: string; style?: string }[]): Element {
	const values = new Map<string, unknown>();
	const graph: Graph = { read: (id) => values.get(id) ?? [], write: (w) => void values.set(w.graphNodeId, w.value) };
	onMmlist({ event: { detail: { name: 'tags', items } }, graph });
	const out = render({ graph, arm: 0 });
	assert.ok(out, 'the page markup renders');
	return rootIn(out.html);
}

test("the root keeps both canvases and the whole layer of controls as the old page wrote them, the tags' @for after them", () => {
	const root = page.slice(page.indexOf('<div class="editor-root"'));
	const kept = OLD.childNodes.map((n) => canon(n)).join('');
	const forAt = root.indexOf('@for (const item of ');
	assert.ok(forAt > root.indexOf('<p class="status" id="status">Ready</p></div>'), 'the @for comes after the layer of controls, where the rows were');
	assert.match(root.slice(forAt), /^@for \(const item of ml\d+; key item\.key\) \{ <div class="tag" id=\{item\.f1\} style=\{item\.f2\} data-mm-item=\{item\.key\} data-mm-of="tags">\{item\.f0\}<\/div> \}<\/div>/);
	assert.doesNotMatch(page, /2 tags/, 'the layer is the page as loaded, not as the steps left it');
	assert.deepEqual(elementChildren(shown([])).map((el) => canon(el)).join(''), kept, 'no tag: the root is the old page as loaded');
});

test("a part's mmlist renders zero, one and two tags after the root's own children", () => {
	const fixed = elementChildren(OLD).map((el) => canon(el));
	for (const items of [[], [{ key: 'tag-7', id: 'tag-7', label: 'Note 7', style: 'left: 10px' }], [{ key: 'tag-7', id: 'tag-7', label: 'Note 7', style: 'left: 10px' }, { key: 'tag-9', id: 'tag-9', label: 'Todo', style: 'left: 90px' }]]) {
		const kids = elementChildren(shown(items));
		assert.deepEqual(kids.slice(0, fixed.length).map((el) => canon(el)), fixed, `${items.length} tags: both canvases and the layer, in order`);
		const tags = kids.slice(fixed.length);
		assert.deepEqual(
			tags.map((el) => [attr(el, 'class'), attr(el, 'id'), attr(el, 'style'), textContent(el)]),
			items.map((i) => ['tag', i.id, i.style, i.label]),
		);
	}
	const ids = [...walk(shown([{ key: 'a', id: 'tag-a', label: 'A' }]))].map((el) => attr(el, 'id')).filter(Boolean);
	assert.deepEqual(ids, ['add-tag', 'zoom-in', 'zoom-out', 'tag-name', 'tag-color', 'status', 'tag-a'], 'every element the script looks up is there');
});

// A capture of a container whose rows sit among children of its own, as readList records it.
const capture = (container: string): CapturedList => ({
	name: 'tags',
	chain: [{ tag: 'div', cls: 'root' }],
	container,
	cut: '.tag',
	row: '<div class="tag" data-mm-list="[{&quot;field&quot;:&quot;label&quot;}]">Note 1</div>',
	rows: [{ values: { label: 'Note 1' } }],
	atLoad: false,
});
const write = (html: string, list: CapturedList): string => {
	const doc = parseDocument(html);
	const lists = new ListPlan();
	const emit = (fragment: Parameters<typeof emitChildren>[0], bind: (el: Element) => ReturnType<ListPlan['bind']>) => emitChildren(fragment, { bind });
	lists.add('/', body(doc), [list], emit);
	return emitChildren(body(doc), { bind: (el) => lists.bind(el) });
};
const FOR = '@for (const item of ml0; key item.key) { <div class="tag" data-mm-item={item.key} data-mm-of="tags">{item.f0}</div> }';

test('rows between, before or after the children of its own are written where they were, each own child kept in its place', () => {
	const ui = '<div class="ui"><button id="go">Go</button></div>';
	const between = write(`<div class="root"><canvas class="a"></canvas><div class="tag">Old</div>${ui}</div>`, capture(`<canvas class="a"></canvas><mm-list-rows></mm-list-rows>${ui}`));
	assert.ok(between.includes(`<canvas class="a"></canvas>${FOR}<div class="ui"><button id="go">Go</button></div></div>`), between);
	assert.doesNotMatch(between, /Old/, "the page's own row is the @for's");
	const first = write(`<div class="root"><canvas class="a"></canvas>${ui}</div>`, capture(`<mm-list-rows></mm-list-rows><canvas class="a"></canvas>${ui}`));
	assert.ok(first.includes(`>${FOR}<canvas class="a"></canvas><div class="ui">`), first);
	const last = write(`<div class="root"><canvas class="a"></canvas>${ui}</div>`, capture(`<canvas class="a"></canvas>${ui}<mm-list-rows></mm-list-rows>`));
	assert.ok(last.includes(`<div class="ui"><button id="go">Go</button></div>${FOR}</div>`), last);
	const onlyRows = write('<div class="root"><div class="tag">Old</div></div>', capture('<p class="head">Tags</p><mm-list-rows></mm-list-rows>'));
	assert.match(onlyRows, /><p class="head">Tags<\/p>\s*@for /, "a container holding nothing but rows in the page is written as captured");
	assert.doesNotMatch(onlyRows, /Old/);
});

test('a list declared with pick false gives its container no mmpick handler, so presses on its own children stay its own', () => {
	const ui = '<div class="ui"><button id="go">Go</button></div>';
	const page = `<div class="root"><canvas class="a"></canvas>${ui}</div>`;
	const rows = `<canvas class="a"></canvas>${ui}<mm-list-rows></mm-list-rows>`;
	const picked = write(page, capture(rows));
	assert.match(picked, /<div class="root" onClick=\{[^]*mmpick[^]*onKeyDown=\{/, 'by default the container answers a click or Enter on a row');
	const own = write(page, { ...capture(rows), pick: false });
	assert.doesNotMatch(own, /mmpick|onClick|onKeyDown/, own);
	assert.ok(own.includes(`<div class="ui"><button id="go">Go</button></div>${FOR}</div>`), 'the rows are written as before');
});
