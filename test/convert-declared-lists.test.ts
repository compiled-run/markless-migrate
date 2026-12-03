// A page whose script computes its lists: a search box renders scored results grouped by kind, and a list of saved
// items is shown at load. The site declares both in lib/site/lists.json; the rows become a keyed @for over page state.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { readDeclaredLists, type DeclaredList } from '../src/convert/declared-lists.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Search</title><style>body { margin: 0 } .row.active { background: #eef } .group-title { font-weight: bold }</style></head><body><main class="app">
<input type="search" class="q" aria-label="Search" placeholder="Search">
<div class="panel"><div class="results"></div></div>
<ul class="saved"><li class="saved-item" title="first"><span class="title">Apple pie</span></li><li class="saved-item"><span class="title">Plum tart</span></li></ul>
</main><script>
const ITEMS = [
	{ name: 'Apple', kind: 'Fruit', icon: '<svg class="i" viewBox="0 0 2 2"><circle r="1"></circle></svg>', key: 'A' },
	{ name: 'Apricot', kind: 'Fruit', icon: '<svg class="i" viewBox="0 0 2 2"><circle r="1"></circle></svg>' },
	{ name: 'Rapini', kind: 'Vegetable', icon: '<svg class="i" viewBox="0 0 2 2"><rect width="2" height="2"></rect></svg>' },
	{ name: 'Grape', kind: 'Fruit', icon: '<svg class="i" viewBox="0 0 2 2"><circle r="1"></circle></svg>' },
];
const input = document.querySelector('.q');
const results = document.querySelector('.results');
input.addEventListener('input', () => {
	const q = input.value.toLowerCase();
	const scored = ITEMS.map((item) => ({ item, at: item.name.toLowerCase().indexOf(q) })).filter((s) => q && s.at >= 0).sort((a, b) => a.at - b.at || a.item.name.length - b.item.name.length);
	const groups = [];
	for (const s of scored) (groups.find((g) => g.kind === s.item.kind) ?? (groups.push({ kind: s.item.kind, rows: [] }), groups[groups.length - 1])).rows.push(s);
	let first = true;
	results.innerHTML = groups.map((g) => '<section class="group"><h4 class="group-title">' + g.kind + '</h4>' + g.rows.map(({ item, at }) => {
		const row = '<div class="row' + (first ? ' active' : '') + '" title="' + item.name + '"><span class="icon">' + item.icon + '</span><span class="label">' + item.name.slice(0, at) + '<b>' + item.name.slice(at, at + q.length) + '</b>' + item.name.slice(at + q.length) + '</span>' + (item.key ? '<kbd class="key">' + item.key + '</kbd>' : '') + '</div>';
		first = false;
		return row;
	}).join('') + '</section>').join('');
});
</script></body></html>`;

const LISTS: DeclaredList[] = [
	{
		name: 'search-results',
		steps: [{ action: 'fill', target: { role: 'searchbox', name: 'Search', nth: 0 }, value: 'ap' }],
		container: '.results',
		group: { element: '.group', heading: '.group-title' },
		row: '.row',
		fields: { label: { text: '.label' }, match: { text: '.label > b' }, class: { attr: 'class' }, title: { attr: 'title' }, icon: { markup: '.icon', by: 'title' }, shortcut: { markup: '.key', by: 'title' } },
	},
	{ name: 'saved', container: '.saved', row: '.saved-item', key: 'title', fields: { title: { text: '.title' }, tip: { attr: 'title' } } },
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
	app = await mkdtemp(join(tmpdir(), 'declared-lists-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'declared-lists', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'lists.json'), JSON.stringify(LISTS));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const results = () => page.slice(page.indexOf('<div class="results"'), page.indexOf('<ul class="saved"'));
const PICK = (name: string) => `const row = (event.target as Element).closest("[data-mm-of=\\"${name}\\"]"); if (row) row.dispatchEvent(new CustomEvent("mmpick", { bubbles: true, detail: { name: "${name}", key: row.getAttribute("data-mm-item") } }));`;
const listOf = (name: string) => /(ml\d+) = (?:\(items|groups)/.exec(page.slice(page.indexOf(`if (name === "${name}")`)))?.[1];
const ITEM = '{ key: string; group?: string; "class"?: string | null; "title"?: string | null; "icon"?: string; "label"?: readonly string[]; "match"?: string; "shortcut"?: string; }';
const ROW = '{ key: string; group: string; f0?: string; f1?: string; f2?: string; f3_0: string; f3_1: string; f4: string; f5?: string; }';

test('the page root takes each list from the mmlist event a part dispatches', () => {
	assert.match(page, /<main class="app"[^>]*onMmlist=\{\(event\) => \{ const \{ name, items \} = \(event as CustomEvent<\{ name: string; items: unknown \}>\)\.detail;/);
	assert.ok(listOf('search-results') && listOf('saved') && listOf('search-results') !== listOf('saved'), page);
});

test('the handler turns each item into a row of plain properties, what it leaves out filled in', () => {
	assert.ok(
		page.includes(
			`(items as ${ITEM}[]).map((item: ${ITEM}) => ({ key: item.key, group: item.group ?? "", f0: item["class"] === undefined ? "row" : (item["class"] ?? undefined), f1: item["title"] === undefined ? "Apple" : (item["title"] ?? undefined), f2: item["icon"], f3_0: item["label"]?.[0] ?? "", f3_1: item["label"]?.[1] ?? "", f4: item["match"] ?? "", f5: item["shortcut"] }))`,
		),
		'an attribute an item leaves out takes the value most rows showed; null removes it',
	);
	assert.match(page, /if \(last && last\.group === row\.group\) last\.items\.push\(row\); else groups\.push\(\{ key: `\$\{groups\.length\}:\$\{row\.group\}`, group: row\.group, items: \[row\] \}\);/, 'consecutive items of one group are one group');
});

test('search results the steps showed are a keyed @for of groups and rows, starting empty', () => {
	const v = listOf('search-results')!;
	assert.ok(page.includes(`let ${v} = state([] as { key: string; group: string; items: ${ROW}[] }[]);`), page);
	const shown = results();
	assert.ok(shown.startsWith(`<div class="results" onClick={(event) => { ${PICK('search-results')} }} onKeyDown={(event) => { if (event.key === "Enter") { ${PICK('search-results')} } }}>@for (const g of ${v}; key g.key) { <section class="group"><h4 class="group-title">{g.group}</h4>@for (const item of g.items; key item.key) { <div class={item.f0} title={item.f1} data-mm-item={item.key} data-mm-of="search-results">`), shown);
	assert.doesNotMatch(shown, /<b>ap<\/b>|>ricot</, 'no captured row is written as a row');
	assert.doesNotMatch(shown.slice(shown.indexOf('@for')), /onClick|onKeyDown/, 'rows hold no handlers, so Markless can build the rows that arrive later');
	assert.ok(shown.includes('<span class="label">{item.f3_0}<b>{item.f4}</b>{item.f3_1}</span>'), 'the text around the match is one property per gap');
	assert.doesNotMatch(shown, /data-mm-list/, 'the capture marks are not written');
});

test('a markup field shows the markup the old page showed for the row its by field names', () => {
	const shown = results();
	assert.ok(shown.includes('@if (item.f2 === "Apple" || item.f2 === "Apricot" || item.f2 === "Grape") { <><span class="icon"><svg class="i" viewBox="0 0 2 2"><circle r="1"></circle></svg></span></> } @else { @if (item.f2 === "Rapini") { <><span class="icon"><svg class="i" viewBox="0 0 2 2"><rect height="2" width="2"></rect></svg></span></> } }'), shown);
	assert.ok(shown.includes('@if (item.f5 === "Apple") { <><kbd class="key">A</kbd></> }'), 'markup only some rows have is shown for those');
});

test('rows the old page shows at load are the first items, keyed by the declared field', () => {
	const v = listOf('saved')!;
	const declared = new RegExp(`let ${v} = state\\((\\[.*?\\]) as `).exec(page)?.[1];
	assert.deepEqual(JSON.parse(declared ?? 'null'), [
		{ key: 'Apple pie', group: '', f0: 'first', f1: 'Apple pie' },
		{ key: 'Plum tart', group: '', f1: 'Plum tart' },
	]);
	assert.ok(page.includes(`}}>@for (const item of ${v}; key item.key) { <li class="saved-item" title={item.f0} data-mm-item={item.key} data-mm-of="saved"><span class="title">{item.f1}</span></li> }</ul>`), page);
	assert.doesNotMatch(page, /<span class="title">Plum tart/, 'the captured rows are data, not markup');
});

test('the page with its lists compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('declared lists are checked for shape when read', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'declared-lists-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		assert.deepEqual(await readDeclaredLists(dir, []), []);
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([LISTS[1], LISTS[1]]));
		await assert.rejects(readDeclaredLists(dir, []), /declared twice/);
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ ...LISTS[1], after: 'palette-open' }]));
		await assert.rejects(readDeclaredLists(dir, []), /not a declared state/);
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ ...LISTS[0], fields: { icon: { markup: '.icon', by: 'nothing' } } }]));
		await assert.rejects(readDeclaredLists(dir, []), /not a text or attribute field/);
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ ...LISTS[1], fields: { key: { text: '.title' } } }]));
		await assert.rejects(readDeclaredLists(dir, []), /items hold for themselves/);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

// A find box a declared state inserts beside the editor's own children, in a parent the phone width gives a child of its own.
const EDITOR = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Editor</title><style>body { margin: 0 } .hit { padding: 2px }</style></head><body><main class="editor">
<div class="stage"><div class="tools"><button type="button" class="find-button">Find</button></div><canvas width="300" height="200"></canvas></div>
</main><script>
const WORDS = ['alpha', 'beta', 'gamma', 'delta'];
const stage = document.querySelector('.stage');
const phone = () => {
	const bar = document.querySelector('.phone-bar');
	if (innerWidth < 600 && !bar) stage.insertAdjacentHTML('afterbegin', '<div class="phone-bar"><button type="button" aria-label="Tools"></button></div>');
	if (innerWidth >= 600 && bar) bar.remove();
};
phone();
addEventListener('resize', phone);
document.querySelector('.find-button').addEventListener('click', () => {
	if (document.querySelector('.find')) return;
	stage.insertAdjacentHTML('beforeend', '<aside class="find"><input class="find-q" aria-label="Find text"><div class="hits"></div></aside>');
	const q = document.querySelector('.find-q');
	q.addEventListener('input', () => (document.querySelector('.hits').innerHTML = WORDS.filter((w) => q.value && w.includes(q.value)).map((w) => '<div class="hit">' + w + '</div>').join('')));
});
</script></body></html>`;

test('a list inside markup a declared state inserted is written there, beside a phone copy in the same parent', async () => {
	const server2 = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? EDITOR : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server2.listen(0, '127.0.0.1', done));
	const at = `http://127.0.0.1:${(server2.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'declared-lists-inserted-'));
	try {
		await mkdir(join(dir, '.migrate'), { recursive: true });
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await writeFile(join(dir, '.migrate', 'inventory.json'), JSON.stringify({ origin: at, routes: [{ route: '/', status: 200 }] }));
		await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'declared-lists-inserted', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(dir, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'find-open', steps: [{ action: 'click', target: { role: 'button', name: 'Find', nth: 0 } }] }]));
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ name: 'hits', after: 'find-open', steps: [{ action: 'fill', target: { role: 'textbox', name: 'Find text', nth: 0 }, value: 'a' }], container: '.find .hits', row: '.hit', fields: { word: { text: ':scope' } } }] satisfies DeclaredList[]));
		const report = await convert({ old: at, app: dir, only: ['/'] });
		const out = await readFile(join(dir, report.routes.find((r) => r.route === '/')!.page), 'utf8');
		assert.match(out, /<div class="phone-bar" data-mm-media="\(max-width: [\d.]+px\)"><button type="button" aria-label="Tools"><\/button><\/div>/, 'the phone width has a child of its own there');
		const v = /if \(name === "hits"\) (ml\d+) = \(items/.exec(out)?.[1];
		assert.ok(v, out);
		assert.match(out, new RegExp(`@if \\(ds\\d+\\) \\{ <><aside class="find"><input aria-label="Find text" class="find-q" /><div class="hits" onClick=[^]*?\\}\\}>@for \\(const item of ${v}; key item\\.key\\) \\{ <div class="hit" data-mm-item=\\{item\\.key\\} data-mm-of="hits">\\{item\\.f0\\}</div> \\}</div></aside></> \\}`), out);
		const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
		const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
		assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
	} finally {
		server2.close();
		await rm(dir, { recursive: true, force: true });
	}
});
