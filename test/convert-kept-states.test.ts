// A page that keeps some of its states in the browser, each read from a local storage key of its own as the page loads:
// - a tip dismissed stays dismissed on a reload ("tips"), while a panel a click opens does not;
// - Dismiss hides a hint for good ("hint") and enables Undo, which every load starts disabled (kept in part);
// - Hide note removes a note for good and enables the Redo beside it in one container, which also names an id the page makes anew
//   on every load; the key ("notes") holds a JSON list a fresh load writes empty;
// - Compact and Wide each remove a line for good, but both keep their setting in one key ("prefs"), so the key alone does not
//   say which: neither is read from it.
// - a banner closed stays closed, though the page restores it only 700 ms after each load ("banner", on /late);
// - a draft saved once or twice removes "No drafts yet" for good, the key ("draft") holding a count that differs (on /drafts).
// - a tool chosen stays chosen, in a key ("studio") every load rewrites with the moment it opened, so a fresh load at another
//   moment leaves a value no list holds (on /studio).
// - a shape drawn stays drawn, in a key ("scene") whose value holds what the visit made (an id and the moment it was drawn), so
//   only the page's own code writes it (on /scene).
// - a board drawn on stays drawn, in a key ("board") the page writes only as it unloads, from what it holds then (on /canvas).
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

// A welcome overlay open on a first visit marks the page hidden; dismissed, it stays away. The page's own text differs on a
// return visit, which is no part of the state: only the attributes the dismissal changed are.
const WELCOME = `<!doctype html><html lang="en"><head><title>Welcome</title></head><body><main class="page"><h1>Board</h1><p class="greeting">Hello</p></main>
<div class="welcome" role="dialog"><button type="button" class="start">Get Started</button></div><script>
const main = document.querySelector('main');
if (localStorage.getItem('welcome') === 'done') {
	document.querySelector('.welcome').remove();
	document.querySelector('.greeting').textContent = 'Welcome back';
} else main.setAttribute('aria-hidden', 'true');
document.querySelector('.start').addEventListener('click', () => {
	localStorage.setItem('welcome', 'done');
	main.removeAttribute('aria-hidden');
	document.querySelector('.welcome').remove();
});
</script></body></html>`;

// A notice the page opens at the end of the body on a first visit and nothing else: dismissed, it is gone on a return visit.
const INTRO = `<!doctype html><html lang="en"><head><title>Intro</title></head><body><main class="page"><h1>Board</h1></main><script>
if (localStorage.getItem('intro') !== 'done') document.body.insertAdjacentHTML('beforeend', '<div class="intro" role="dialog" aria-label="Intro"><button type="button" class="close">Close intro</button></div>');
document.addEventListener('click', (event) => {
	if (!event.target.closest('.close')) return;
	localStorage.setItem('intro', 'done');
	document.querySelector('.intro').remove();
});
</script></body></html>`;

// A welcome dialog marks the page layout hidden while it is open, and what it starts changes a line inside that layout: the
// layout's own attribute and its paragraph's text both change, the first not lost to the second.
const LAYOUT = `<!doctype html><html lang="en"><head><title>Layout</title></head><body><main class="layout"><h1>Create</h1><p class="status">No template</p></main>
<div class="greet" role="dialog"><button type="button" class="begin">Begin</button></div><script>
const layout = document.querySelector('main');
if (localStorage.getItem('greet') === 'done') {
	document.querySelector('.greet').remove();
	document.querySelector('.status').textContent = 'Template chosen';
} else layout.setAttribute('aria-hidden', 'true');
document.querySelector('.begin').addEventListener('click', () => {
	localStorage.setItem('greet', 'done');
	layout.removeAttribute('aria-hidden');
	document.querySelector('.status').textContent = 'Template chosen';
	document.querySelector('.greet').remove();
});
</script></body></html>`;

// A page that restores what it keeps well after it loads (as an app reading its saved scene once its fonts and data are in): a
// banner closed stays closed, but only 700 ms after each load. A reload judged at a fixed moment sooner reads it as a first visit.
const LATE = `<!doctype html><html lang="en"><head><title>Late</title></head><body><main class="late"><p class="banner">New: layers</p><button type="button" class="close-banner">Close banner</button></main><script>
setTimeout(() => {
	if (localStorage.getItem('banner') === 'closed') document.querySelector('.banner')?.remove();
}, 700);
document.querySelector('.close-banner').addEventListener('click', () => {
	localStorage.setItem('banner', 'closed');
	document.querySelector('.banner')?.remove();
});
</script></body></html>`;

// Saving a draft removes "No drafts yet" for good, and a first save shows a "First draft" badge, both read back from one key
// ("draft") as the page loads. Two states save once and twice: the key holds other contents for each (only one save shows the
// badge), but says the same about the line. Saving also writes "last", which alone brings back a "Saved before" line: the state's
// key is the one that takes away what it removes, not one that must bring back all it added.
const DRAFTS = `<!doctype html><html lang="en"><head><title>Drafts</title></head><body><main class="drafts"><p class="empty">No drafts yet</p><p class="badges"></p><button type="button" class="save">Save draft</button></main><aside class="history"><p class="last"></p></aside><script>
const draft = JSON.parse(localStorage.getItem('draft') || 'null');
const badge = (n) => (document.querySelector('.badges').innerHTML = n === 1 ? '<span class="first">First draft</span>' : '');
if (draft) {
	document.querySelector('.empty').remove();
	badge(draft.n);
}
if (localStorage.getItem('last')) document.querySelector('.last').textContent = 'Saved before';
let n = draft ? draft.n : 0;
document.querySelector('.save').addEventListener('click', () => {
	n++;
	localStorage.setItem('draft', JSON.stringify({ n }));
	localStorage.setItem('last', 'yes');
	document.querySelector('.last').textContent = 'Saved before';
	document.querySelector('.empty')?.remove();
	badge(n);
});
</script></body></html>`;

// A tool chosen stays chosen and keeps "Pick a tool to start" away, read back from one key ("studio") that every load also
// writes the moment it opened into: what a fresh load leaves differs with the clock, so no value of it tells a first visit apart.
const STUDIO = `<!doctype html><html lang="en"><head><title>Studio</title></head><body><main class="studio"><p class="pick">Pick a tool to start</p><button type="button" class="pen">Pen</button></main><script>
const saved = JSON.parse(localStorage.getItem('studio') || 'null');
const studio = { opened: new Date().toISOString(), tool: saved ? saved.tool : 'none' };
if (studio.tool === 'pen') document.querySelector('.pick').remove();
localStorage.setItem('studio', JSON.stringify(studio));
document.querySelector('.pen').addEventListener('click', () => {
	studio.tool = 'pen';
	localStorage.setItem('studio', JSON.stringify(studio));
	document.querySelector('.pick')?.remove();
});
</script></body></html>`;

// Drawing a shape removes "Empty canvas" for good, read back from one key ("scene") whose value holds what the visit made: a
// random id and the moment it was drawn, as a drawing app's saved scene does. Its value differs on every visit.
const SCENE = `<!doctype html><html lang="en"><head><title>Scene</title></head><body><main class="scene"><p class="blank">Empty canvas</p><button type="button" class="rect">Rectangle</button></main><script>
const scene = JSON.parse(localStorage.getItem('scene') || 'null');
if (scene && scene.shapes.length) document.querySelector('.blank').remove();
document.querySelector('.rect').addEventListener('click', () => {
	localStorage.setItem('scene', JSON.stringify({ id: Math.random(), at: Date.now(), shapes: ['rect'] }));
	document.querySelector('.blank')?.remove();
});
</script></body></html>`;

// Drawing on the board removes "Empty board" for good, read back from one key ("board") that the page writes only as it unloads,
// from the board it holds then, as an app that saves its scene when the tab goes away. A load with some other value set in the
// key while this page is still open would be written over by it as it leaves.
const CANVAS = `<!doctype html><html lang="en"><head><title>Canvas</title></head><body><main class="canvas"><p class="none">Empty board</p><button type="button" class="draw">Draw</button></main><script>
const board = JSON.parse(localStorage.getItem('board') || '[]');
if (board.length) document.querySelector('.none').remove();
addEventListener('pagehide', () => localStorage.setItem('board', JSON.stringify(board)));
document.querySelector('.draw').addEventListener('click', () => {
	board.push('line');
	document.querySelector('.none')?.remove();
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'tips-dismissed', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Got it', nth: 0 } }] },
	{ name: 'details-open', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Details', nth: 0 } }] },
	{ name: 'hint-dismissed', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Dismiss', nth: 0 } }] },
	{ name: 'note-dismissed', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Hide note', nth: 0 } }] },
	{ name: 'compact', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Compact', nth: 0 } }] },
	{ name: 'wide', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Wide', nth: 0 } }] },
	{ name: 'welcome-done', routes: '^/welcome$', steps: [{ action: 'click', target: { role: 'button', name: 'Get Started', nth: 0 } }] },
	{ name: 'intro-done', routes: '^/intro$', steps: [{ action: 'click', target: { role: 'button', name: 'Close intro', nth: 0 } }] },
	{ name: 'greet-done', routes: '^/layout$', steps: [{ action: 'click', target: { role: 'button', name: 'Begin', nth: 0 } }] },
	{ name: 'banner-closed', routes: '^/late$', steps: [{ action: 'click', target: { role: 'button', name: 'Close banner', nth: 0 } }] },
	{ name: 'draft-saved', routes: '^/drafts$', steps: [{ action: 'click', target: { role: 'button', name: 'Save draft', nth: 0 } }] },
	{ name: 'pen-chosen', routes: '^/studio$', steps: [{ action: 'click', target: { role: 'button', name: 'Pen', nth: 0 } }] },
	{ name: 'scene-drawn', routes: '^/scene$', steps: [{ action: 'click', target: { role: 'button', name: 'Rectangle', nth: 0 } }] },
	{ name: 'board-drawn', routes: '^/canvas$', steps: [{ action: 'click', target: { role: 'button', name: 'Draw', nth: 0 } }] },
	{ name: 'draft-saved-twice', routes: '^/drafts$', steps: [{ action: 'click', target: { role: 'button', name: 'Save draft', nth: 0 } }, { action: 'click', target: { role: 'button', name: 'Save draft', nth: 0 } }] },
];

let server: Server;
let app: string;
let pageFile: string;
let page: string;
let welcome: string;
let intro: string;
let layout: string;
let late: string;
let drafts: string;
let studio: string;
let scene: string;
let canvas: string;
let css: string;
let script: string;
type Heads = { TAGS: readonly { tag: string; text?: string }[]; ROUTES: Record<string, { tags: readonly number[] }> };
let heads: Heads;

async function cssOf(dir: string): Promise<string> {
	const files = await readdir(dir, { recursive: true }).catch(() => [] as string[]);
	return (await Promise.all(files.filter((f) => f.endsWith('.css')).map((f) => readFile(join(dir, f), 'utf8')))).join('\n');
}

before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		const html = path === '/' ? PAGE : path === '/welcome' ? WELCOME : path === '/intro' ? INTRO : path === '/layout' ? LAYOUT : path === '/late' ? LATE : path === '/drafts' ? DRAFTS : path === '/studio' ? STUDIO : path === '/scene' ? SCENE : path === '/canvas' ? CANVAS : undefined;
		res.writeHead(html ? 200 : 404, { 'content-type': 'text/html' }).end(html ?? '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'kept-states-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await mkdir(join(app, 'node_modules', '@markless', 'core'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }, { route: '/welcome', status: 200 }, { route: '/intro', status: 200 }, { route: '/layout', status: 200 }, { route: '/late', status: 200 }, { route: '/drafts', status: 200 }, { route: '/studio', status: 200 }, { route: '/scene', status: 200 }, { route: '/canvas', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'kept-states', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, 'node_modules', '@markless', 'core', 'package.json'), JSON.stringify({ name: '@markless/core', version: '0.16.0' }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/', '/welcome', '/intro', '/layout', '/late', '/drafts', '/studio', '/scene', '/canvas'] });
	const read = (route: string) => readFile(join(app, report.routes.find((r) => r.route === route)!.page), 'utf8');
	pageFile = report.routes.find((r) => r.route === '/')!.page;
	page = await read('/');
	[welcome, intro, layout, late, drafts, studio, scene, canvas] = [await read('/welcome'), await read('/intro'), await read('/layout'), await read('/late'), await read('/drafts'), await read('/studio'), await read('/scene'), await read('/canvas')];
	heads = (await import(join(app, 'heads.ts'))) as Heads;
	css = await cssOf(join(app, 'public'));
	const own = heads.ROUTES['/']!.tags.map((i) => heads.TAGS[i]!).filter((t) => t.tag === 'script' && t.text?.includes('localStorage.getItem(k)'));
	assert.equal(own.length, 1, JSON.stringify(heads.ROUTES['/']));
	assert.equal(heads.TAGS[heads.ROUTES['/']!.tags[0]!], own[0], 'the script is the first in the head');
	script = own[0]!.text!;
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const varOf = (name: string, of = page) => new RegExp(`if \\(name === "${name}"\\) \\{? ?(ds\\d+) = on`).exec(of)?.[1];
/** Whether the handler sets the state and its attribute on <html> (then, for a value the old page leaves alike, writes its key). */
const setsAttribute = (name: string, of = page) => [' }', ' if (on) try {'].some((next) => of.includes(`if (name === "${name}") { ${varOf(name, of)} = on; document.documentElement.toggleAttribute("data-mm-${name}", on);${next}`));
/** The route's head script that reads the old page's own keys before first paint. */
const headScript = (route: string) => heads.ROUTES[route]?.tags.map((i) => heads.TAGS[i]!).find((t) => t.tag === 'script' && t.text?.includes('localStorage.getItem(k)'))?.text;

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
	assert.ok(css.includes('html[data-mm-tips-dismissed] [data-mm-unless~="tips-dismissed"] { display: none !important; }'), css);
});

test("the head script reads the old page's own keys: a visitor whose browser holds what the old site saved is shown it from the first frame", () => {
	assert.deepEqual(attributesWith({}), { 'tips-dismissed': null, 'hint-dismissed': null, 'note-dismissed': null, compact: null, wide: null, 'details-open': null }, 'a fresh load leaves <html> as the old page has it: no attribute');
	assert.deepEqual(attributesWith({ tips: 'dismissed', hint: 'dismissed', notes: '["note"]' }), { 'tips-dismissed': '', 'hint-dismissed': '', 'note-dismissed': '', compact: null, wide: null, 'details-open': null });
	assert.equal(attributesWith({ notes: '[]' })['note-dismissed'], null, 'what a fresh load leaves in the key is off');
	assert.equal(attributesWith({ tips: '' })['tips-dismissed'], null, 'an empty value is off');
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

test("a kept state that changes only attributes is told kept by them alone, though the elements it changed hold other content on a return visit", () => {
	const v = varOf('welcome-done', welcome);
	assert.ok(v, welcome);
	assert.ok(welcome.includes(`let ${v} = state(false);`), welcome);
	assert.ok(setsAttribute('welcome-done', welcome), welcome);
	assert.ok(headScript('/welcome')?.includes('"welcome"'), headScript('/welcome'));
});

test('what a kept state removed from the end of the body as loaded (a dialog open at load) is named on it, and hidden before first paint while its key says so', () => {
	assert.match(welcome, /<div class="welcome"[^>]*data-mm-unless="welcome-done"/, welcome);
	assert.ok(css.includes('html[data-mm-welcome-done] [data-mm-unless~="welcome-done"] { display: none !important; }'), css);
});

test('a state whose only change is removing what the page opened at the end of the body is told kept by that alone', () => {
	const v = varOf('intro-done', intro);
	assert.ok(v, intro);
	assert.ok(setsAttribute('intro-done', intro), intro);
	assert.match(intro, /<div class="intro"[^>]*data-mm-unless="intro-done"/, intro);
	assert.ok(headScript('/intro')?.includes('"intro"'), headScript('/intro'));
});

test("an element's own attribute a state changes is bound though the state also changes an element inside it", () => {
	const v = varOf('greet-done', layout);
	assert.ok(v, layout);
	assert.match(layout, new RegExp(`<main class="layout"[^>]*aria-hidden=\\{${v} \\? undefined : "true"\\}`), layout);
	assert.match(layout, /<p class="status"[^>]*>\s*@if \(ds\d+\)/, layout);
});

test('a page that restores what it keeps late after each load is judged once it is still, not at a fixed moment: the banner is kept and read from its key', () => {
	assert.ok(setsAttribute('banner-closed', late), late);
	assert.match(late, /<p class="banner"[^>]*data-mm-unless="banner-closed"/, late);
	assert.ok(headScript('/late')?.includes('"banner"'), headScript('/late'));
});

test("a key holding other contents for another state still decides one whose kept change comes back with it: each draft state reads \"draft\", though only one shows the badge", () => {
	for (const name of ['draft-saved', 'draft-saved-twice']) assert.ok(setsAttribute(name, drafts), `${name}\n${drafts}`);
	assert.match(drafts, /<p class="empty"[^>]*data-mm-unless="draft-saved[^"]*"/, drafts);
	assert.ok(headScript('/drafts')?.includes('"draft"'), headScript('/drafts'));
});

test('a key a fresh load fills with the moment it opened does not decide a state: no value of it tells a first visit apart, so the chosen tool is a state reached each visit', () => {
	const v = varOf('pen-chosen', studio);
	assert.ok(v, studio);
	assert.ok(studio.includes(`if (name === "pen-chosen") ${v} = on;`), studio);
	assert.ok(!studio.includes('data-mm-unless="pen-chosen"'), studio);
	assert.ok(!headScript('/studio')?.includes('"studio"'), headScript('/studio'));
});

/** The write a kept state's handler makes to the old page's key as it turns on, run in a browser whose local storage holds `stored`. */
function storageAfterTurningOn(name: string, of: string, stored: Record<string, string>): Record<string, string> {
	const at = of.indexOf(`toggleAttribute("data-mm-${name}", on);`);
	const write = at < 0 ? undefined : /^ if \(on\) (try \{.*?\} catch \{\})/.exec(of.slice(at + `toggleAttribute("data-mm-${name}", on);`.length))?.[1];
	assert.ok(write, `no write to the key after ${name}'s attribute:\n${of}`);
	const window = new Window();
	for (const [k, v] of Object.entries(stored)) window.localStorage.setItem(k, v);
	new Function('localStorage', write)(window.localStorage);
	return Object.fromEntries(Object.keys(window.localStorage).map((k) => [k, window.localStorage.getItem(k)!]));
}

test("a kept state a part turns on writes to the old page's own key the value the old page leaves there, so a page whose own close code a part replaced still keeps it", () => {
	assert.deepEqual(storageAfterTurningOn('welcome-done', welcome, {}), { welcome: 'done' }, 'an empty key gets the value the old page leaves');
	assert.deepEqual(storageAfterTurningOn('welcome-done', welcome, { welcome: '' }), { welcome: 'done' }, 'an empty value is off, so it is written');
	assert.deepEqual(storageAfterTurningOn('welcome-done', welcome, { welcome: 'later' }), { welcome: 'later' }, 'a key already on is left as it is');
	assert.deepEqual(storageAfterTurningOn('tips-dismissed', page, {}), { tips: 'dismissed' });
});

test("a kept state whose value holds what the visit made (a scene with an id and a moment of its own) is read from its key but never written: the page's own code writes it", () => {
	assert.ok(setsAttribute('scene-drawn', scene), scene);
	assert.ok(headScript('/scene')?.includes('"scene"'), headScript('/scene'));
	// The page keeps the old page's own script, which writes the key; the handler the converter writes does not.
	const handler = /onMmstate=\{\(event\) => \{.*?\} \}\}/.exec(scene)?.[0];
	assert.ok(handler?.includes('"scene-drawn"'), scene);
	assert.doesNotMatch(handler!, /localStorage/, handler);
});

test('a page that saves what it holds as it unloads is left before a load with other storage is set up: the board is kept and read from its key', () => {
	assert.ok(setsAttribute('board-drawn', canvas), canvas);
	assert.match(canvas, /<p class="none"[^>]*data-mm-unless="board-drawn"/, canvas);
	assert.ok(headScript('/canvas')?.includes('"board"'), headScript('/canvas'));
});

test('the page compiles under the installed Markless compiler', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
