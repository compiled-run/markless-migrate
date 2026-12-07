// A page that keeps one of its states in the browser: a tip dismissed stays dismissed on a reload (its script reads localStorage
// as it loads), while a panel a click opens does not. A third state keeps only part of what it changed: Dismiss hides a hint for
// good, and enables Undo, which every load starts disabled. A fourth does the same inside one container: Hide note removes a note
// for good and enables the Redo beside it, so the container a reload shows is never the one the state left; the container also names
// an id the page makes anew on every load. All four are declared in lib/site/states.json.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>body { margin: 0 } .tips p { color: gray }</style></head><body><main class="board">
<div class="tips"><p class="tip">Pick a tool and start drawing</p><button type="button" class="dismiss">Got it</button></div>
<button type="button" class="open">Details</button>
<div class="details"></div>
<div class="hints"><p class="hint">Double-click to add text</p></div>
<button type="button" class="hint-dismiss">Dismiss</button><button type="button" class="undo" disabled>Undo</button>
<div class="notes"><section class="tools"><span>Tools</span></section><p class="note">Your work is saved in this browser</p><button type="button" class="redo" disabled>Redo</button></div>
<button type="button" class="note-dismiss">Hide note</button>
</main><script>
const tip = () => document.querySelector('.tip');
if (localStorage.getItem('tips') === 'dismissed') tip().remove();
document.querySelector('.dismiss').addEventListener('click', () => {
	localStorage.setItem('tips', 'dismissed');
	tip()?.remove();
});
document.querySelector('.open').addEventListener('click', () => {
	document.querySelector('.details').innerHTML = '<section class="panel"><h3>Details</h3></section>';
});
const hint = () => document.querySelector('.hint');
if (localStorage.getItem('hint') === 'dismissed') hint().remove();
document.querySelector('.hint-dismiss').addEventListener('click', () => {
	localStorage.setItem('hint', 'dismissed');
	hint()?.remove();
	document.querySelector('.undo').disabled = false;
});
document.querySelector('.tools').setAttribute('aria-labelledby', 'notes-' + String(performance.now()).replace('.', '-'));
const note = () => document.querySelector('.note');
if (localStorage.getItem('note') === 'dismissed') note().remove();
document.querySelector('.note-dismiss').addEventListener('click', () => {
	localStorage.setItem('note', 'dismissed');
	note()?.remove();
	document.querySelector('.redo').disabled = false;
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'tips-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Got it', nth: 0 } }] },
	{ name: 'details-open', steps: [{ action: 'click', target: { role: 'button', name: 'Details', nth: 0 } }] },
	{ name: 'hint-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Dismiss', nth: 0 } }] },
	{ name: 'note-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Hide note', nth: 0 } }] },
];

let server: Server;
let app: string;
let plain: string;
let kept: string;
let css: string;

async function cssOf(dir: string): Promise<string> {
	const files = await readdir(dir, { recursive: true }).catch(() => [] as string[]);
	return (await Promise.all(files.filter((f) => f.endsWith('.css')).map((f) => readFile(join(dir, f), 'utf8')))).join('\n');
}

before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'kept-states-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'kept-states', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const pageOf = async () => {
		const report = await convert({ old: origin, app, only: ['/'] });
		return readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	};
	plain = await pageOf();
	await mkdir(join(app, 'node_modules', '@markless', 'core'), { recursive: true });
	await writeFile(join(app, 'node_modules', '@markless', 'core', 'package.json'), JSON.stringify({ name: '@markless/core', version: '0.16.0' }));
	kept = await pageOf();
	css = await cssOf(join(app, 'public'));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const varOf = (page: string, name: string) => new RegExp(`if \\(name === "${name}"\\) (ds\\d+) = `).exec(page)?.[1];

test('a state the old page keeps across a reload is a storage() cell under a pinned key, set from the mmstate event', () => {
	const v = varOf(kept, 'tips-dismissed')!;
	assert.ok(v, kept);
	assert.ok(kept.includes(`let ${v} = storage("mm-tips-dismissed", '');`), kept);
	assert.ok(kept.includes(`if (name === "tips-dismissed") ${v} = on ? '1' : '';`), kept);
	assert.ok(kept.includes("import { state, storage } from '@markless/core';"), kept);
});

test('a state the old page does not keep stays a state()', () => {
	const v = varOf(kept, 'details-open')!;
	assert.ok(kept.includes(`let ${v} = state(false);`), kept);
	assert.ok(kept.includes(`if (name === "details-open") ${v} = on;`), kept);
});

test('what a kept state removes is named on it, and hidden before the page runs when the cell is on', () => {
	assert.match(kept, /<p class="tip"[^>]*data-mm-unless="tips-dismissed"/, kept);
	assert.ok(css.includes('html[data-mm-tips-dismissed="1"] [data-mm-unless~="tips-dismissed"] { display: none !important; }'), css);
	assert.doesNotMatch(kept, /<section class="panel"[^>]*data-mm-unless/);
});

test('an app whose Markless has no storage() keeps every declared state a state()', () => {
	assert.doesNotMatch(plain, /storage\(|data-mm-unless/);
	assert.ok(plain.includes(`let ${varOf(plain, 'tips-dismissed')} = state(false);`), plain);
});

test('a state the old page keeps only in part is two cells: what a reload restores a storage() cell, the rest a state(false), both set from the mmstate event', () => {
	const m = /if \(name === "hint-dismissed"\) \{ (ds\d+k) = on \? '1' : ''; (ds\d+) = on; \}/.exec(kept);
	assert.ok(m, kept);
	const [, stored, plainVar] = m;
	assert.ok(kept.includes(`let ${stored} = storage("mm-hint-dismissed", '');`), kept);
	assert.ok(kept.includes(`let ${plainVar} = state(false);`), kept);
	assert.match(kept, /<p class="hint"[^>]*data-mm-unless="hint-dismissed"/, kept);
	assert.ok(kept.includes(`@if (!${stored}) { <><p class="hint"`), kept);
	assert.ok(css.includes('html[data-mm-hint-dismissed="1"] [data-mm-unless~="hint-dismissed"] { display: none !important; }'), css);
	const undo = /<button[^>]*class="undo"[^>]*>/.exec(kept)?.[0] ?? '';
	assert.ok(undo.includes(`disabled={${plainVar} ? undefined : `), undo);
	assert.ok(!undo.includes(stored!), undo);
	assert.ok(!undo.includes('data-mm-unless'), undo);
});

test('what a kept state removes inside an element whose other change is not kept, and which names an id made on each load, is still kept: the note reads the storage() cell, the Redo beside it the state(false)', () => {
	const m = /if \(name === "note-dismissed"\) \{ (ds\d+k) = on \? '1' : ''; (ds\d+) = on; \}/.exec(kept);
	assert.ok(m, kept);
	const [, stored, plainVar] = m;
	assert.ok(kept.includes(`@if (!${stored}) { <><p class="note"`), kept);
	assert.ok(css.includes('html[data-mm-note-dismissed="1"] [data-mm-unless~="note-dismissed"] { display: none !important; }'), css);
	const redo = /<button[^>]*class="redo"[^>]*>/.exec(kept)?.[0] ?? '';
	assert.ok(redo.includes(`disabled={${plainVar} ? undefined : `), redo);
	assert.ok(!redo.includes(stored!), redo);
});

test('a state kept only in part, in an app without storage(), is one state(false)', () => {
	assert.ok(plain.includes(`if (name === "hint-dismissed") ${varOf(plain, 'hint-dismissed')} = on;`), plain);
});

test('the page compiles under the installed Markless compiler', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsrx', source: kept, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
