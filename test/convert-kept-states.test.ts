// A page that keeps some of its states in the browser, each read from a local storage key of its own as the page loads:
// - a tip dismissed stays dismissed on a reload ("tips"), while a panel a click opens does not;
// - Dismiss hides a hint for good ("hint") and enables Undo, which every load starts disabled (kept in part);
// - Hide note removes a note for good and enables the Redo beside it in one container, which also names an id the page makes anew
//   on every load; the key ("notes") holds a JSON list a fresh load writes empty;
// - Compact and Wide each remove a line for good, but both keep their setting in one key ("prefs"), so the key alone does not
//   say which: neither is read from it.
// All are declared in lib/site/states.json.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Window } from 'happy-dom';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';
import { pageFileSignals } from '../src/cache/signals.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>body { margin: 0 } .tips p { color: gray }</style></head><body><main class="board">
<div class="tips"><p class="tip">Pick a tool and start drawing</p><button type="button" class="dismiss">Got it</button></div>
<button type="button" class="open">Details</button>
<div class="details"></div>
<div class="hints"><p class="hint">Double-click to add text</p></div>
<button type="button" class="hint-dismiss">Dismiss</button><button type="button" class="undo" disabled>Undo</button>
<div class="notes"><section class="tools"><span>Tools</span></section><p class="note">Your work is saved in this browser</p><button type="button" class="redo" disabled>Redo</button></div>
<button type="button" class="note-dismiss">Hide note</button>
<div class="layouts"><p class="roomy">Roomy rows</p><p class="narrow">Narrow columns</p></div>
<button type="button" class="compact">Compact</button><button type="button" class="wide">Wide</button>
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
if (localStorage.getItem('notes') === null) localStorage.setItem('notes', '[]');
if (JSON.parse(localStorage.getItem('notes')).includes('note')) note().remove();
document.querySelector('.note-dismiss').addEventListener('click', () => {
	localStorage.setItem('notes', JSON.stringify(['note']));
	note()?.remove();
	document.querySelector('.redo').disabled = false;
});
const prefs = JSON.parse(localStorage.getItem('prefs') || '{}');
if (prefs.compact) document.querySelector('.roomy').remove();
if (prefs.wide) document.querySelector('.narrow').remove();
document.querySelector('.compact').addEventListener('click', () => {
	localStorage.setItem('prefs', JSON.stringify({ compact: true }));
	document.querySelector('.roomy')?.remove();
});
document.querySelector('.wide').addEventListener('click', () => {
	localStorage.setItem('prefs', JSON.stringify({ wide: true }));
	document.querySelector('.narrow')?.remove();
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'tips-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Got it', nth: 0 } }] },
	{ name: 'details-open', steps: [{ action: 'click', target: { role: 'button', name: 'Details', nth: 0 } }] },
	{ name: 'hint-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Dismiss', nth: 0 } }] },
	{ name: 'note-dismissed', steps: [{ action: 'click', target: { role: 'button', name: 'Hide note', nth: 0 } }] },
	{ name: 'compact', steps: [{ action: 'click', target: { role: 'button', name: 'Compact', nth: 0 } }] },
	{ name: 'wide', steps: [{ action: 'click', target: { role: 'button', name: 'Wide', nth: 0 } }] },
];

let server: Server;
let app: string;
let pageFile: string;
let page: string;
let css: string;
let script: string;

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
	await mkdir(join(app, 'node_modules', '@markless', 'core'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'kept-states', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, 'node_modules', '@markless', 'core', 'package.json'), JSON.stringify({ name: '@markless/core', version: '0.16.0' }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'] });
	pageFile = report.routes.find((r) => r.route === '/')!.page;
	page = await readFile(join(app, pageFile), 'utf8');
	css = await cssOf(join(app, 'public'));
	const heads = (await import(join(app, 'heads.ts'))) as { TAGS: readonly { tag: string; text?: string }[]; ROUTES: Record<string, { tags: readonly number[] }> };
	const own = heads.ROUTES['/']!.tags.map((i) => heads.TAGS[i]!).filter((t) => t.tag === 'script' && t.text?.includes('localStorage.getItem(k)'));
	assert.equal(own.length, 1, JSON.stringify(heads.ROUTES['/']));
	assert.equal(heads.TAGS[heads.ROUTES['/']!.tags[0]!], own[0], 'the script is the first in the head');
	script = own[0]!.text!;
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const varOf = (name: string) => new RegExp(`if \\(name === "${name}"\\) \\{? ?(ds\\d+) = on`).exec(page)?.[1];
const setsAttribute = (name: string) => page.includes(`if (name === "${name}") { ${varOf(name)} = on; document.documentElement.setAttribute("data-mm-${name}", on ? '1' : ''); }`);

/** The <html> attributes the head script sets, run in a browser whose local storage holds `stored`. */
function attributesWith(stored: Record<string, string>): Record<string, string | null> {
	const window = new Window();
	for (const [k, v] of Object.entries(stored)) window.localStorage.setItem(k, v);
	new Function('document', 'localStorage', script)(window.document, window.localStorage);
	const html = window.document.documentElement;
	return Object.fromEntries(['tips-dismissed', 'hint-dismissed', 'note-dismissed', 'compact', 'wide', 'details-open'].map((n) => [n, html.getAttribute(`data-mm-${n}`)]));
}

test('a state the old page keeps in a local storage key of its own is a state(false); what it removes is hidden before first paint while that key says so', () => {
	const v = varOf('tips-dismissed')!;
	assert.ok(page.includes(`let ${v} = state(false);`), page);
	assert.ok(setsAttribute('tips-dismissed'), page);
	assert.match(page, /<p class="tip"[^>]*data-mm-unless="tips-dismissed"/, page);
	assert.ok(css.includes('html[data-mm-tips-dismissed="1"] [data-mm-unless~="tips-dismissed"] { display: none !important; }'), css);
});

test("the head script reads the old page's own keys: a visitor whose browser holds what the old site saved is shown it from the first frame", () => {
	assert.deepEqual(attributesWith({}), { 'tips-dismissed': '', 'hint-dismissed': '', 'note-dismissed': '', compact: null, wide: null, 'details-open': null });
	assert.deepEqual(attributesWith({ tips: 'dismissed', hint: 'dismissed', notes: '["note"]' }), { 'tips-dismissed': '1', 'hint-dismissed': '1', 'note-dismissed': '1', compact: null, wide: null, 'details-open': null });
	assert.equal(attributesWith({ notes: '[]' })['note-dismissed'], '', 'what a fresh load leaves in the key is off');
	assert.equal(attributesWith({ tips: '' })['tips-dismissed'], '', 'an empty value is off');
});

test('a state the old page does not keep stays a plain state(false), with nothing before paint', () => {
	const v = varOf('details-open')!;
	assert.ok(page.includes(`let ${v} = state(false);`), page);
	assert.ok(page.includes(`if (name === "details-open") ${v} = on;`), page);
	assert.doesNotMatch(page, /<section class="panel"[^>]*data-mm-unless/);
});

test('a state kept only in part hides before paint only what a reload restores: the hint, not the Undo it enabled', () => {
	const v = varOf('hint-dismissed')!;
	assert.ok(setsAttribute('hint-dismissed'), page);
	assert.match(page, /<p class="hint"[^>]*data-mm-unless="hint-dismissed"/, page);
	const undo = /<button[^>]*class="undo"[^>]*>/.exec(page)?.[0] ?? '';
	assert.ok(undo.includes(`disabled={${v} ? undefined : `), undo);
	assert.ok(!undo.includes('data-mm-unless'), undo);
});

test('what a kept state removes inside an element whose other change is not kept, and which names an id made on each load, is still kept: the note, not the Redo beside it', () => {
	const v = varOf('note-dismissed')!;
	assert.ok(setsAttribute('note-dismissed'), page);
	assert.ok(page.includes(`@if (!${v}) { <><p class="note"`), page);
	assert.match(page, /<p class="note"[^>]*data-mm-unless="note-dismissed"/, page);
	const redo = /<button[^>]*class="redo"[^>]*>/.exec(page)?.[0] ?? '';
	assert.ok(redo.includes(`disabled={${v} ? undefined : `), redo);
	assert.ok(!redo.includes('data-mm-unless'), redo);
});

test('a key every such state fills does not decide any of them: Compact and Wide share "prefs", so neither is read from it', () => {
	for (const name of ['compact', 'wide']) {
		assert.ok(page.includes(`if (name === "${name}") ${varOf(name)} = on;`), page);
		assert.ok(!page.includes(`data-mm-unless="${name}"`), page);
	}
	assert.ok(!script.includes('prefs'), script);
});

test('nothing is read from a cookie or on the server: no storage(), so the page is the same for every visitor and may be built ahead', async () => {
	assert.doesNotMatch(page, /storage\(/);
	assert.deepEqual((await pageFileSignals(app, pageFile)).requestReads, []);
});

test('the page compiles under the installed Markless compiler', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
