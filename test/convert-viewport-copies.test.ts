// A page whose script mounts another header below 600 px: the port holds both, each shown by CSS at its own widths.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { convert } from '../src/convert/index.ts';
import { attr, body, parseDocument, walk } from '../src/convert/dom.ts';
import { readDeclaredLists, type DeclaredList } from '../src/convert/declared-lists.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';
import { learnBreakpoint, phoneCopies, viewportDiff, viewportsDiffer } from '../src/convert/viewport-copies.ts';

const DESKTOP = '<nav class="bar"><a href="/docs">Docs</a><input id="q" aria-label="Find"><button type="button" class="tool" aria-pressed="false">Pen</button><button type="button" class="undo" aria-label="Undo"><div class="icon" aria-disabled="true"></div></button></nav>';
// The Text button's icon signs like the Undo button's (a div with no text), and the menu button is only the phone's.
const PHONE = '<div class="mobile-bar"><button type="button" aria-controls="drawer">Menu</button><div id="drawer"><label for="q">Search</label><input id="q"></div><button type="button" class="tool" aria-pressed="false">Pen</button><button type="button" class="text-tool" aria-label="Text"><div class="icon"></div></button><button type="button" class="phone-menu" aria-haspopup="menu" aria-expanded="false">Open menu</button><button type="button" class="more" data-open="false">More</button></div>';

// `live` re-renders when the width crosses 600 px; otherwise the page reads its width once, at load.
const page = (live: boolean) => `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Notes</title><style>body { margin: 0 } .bar, .mobile-bar { display: flex } .mobile-bar { flex-wrap: wrap }</style></head><body>
<div id="app"><header id="top"></header><main class="main"><h1>Notes</h1><p id="hint"></p><ul class="notes"><li class="note"><span class="title">Groceries</span></li><li class="note"><span class="title">Trip</span></li></ul></main><canvas class="board" aria-label="Board" width="300" height="200" style="position: fixed; top: 300px; left: 0; width: 300px; height: 200px"></canvas></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => {
	document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)};
	document.querySelector('main').className = q.matches ? 'main main--phone' : 'main';
	document.getElementById('hint').textContent = q.matches ? 'Tap a note.' : 'Click a note.';
};
document.addEventListener('click', (event) => {
	const tool = event.target.closest('.tool');
	if (tool) tool.setAttribute('aria-pressed', tool.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
	const more = event.target.closest('.more');
	if (more && more.getAttribute('data-open') === 'false') {
		more.setAttribute('data-open', 'true');
		more.insertAdjacentHTML('afterend', '<div class="tools"><span>Lasso</span><button type="button" class="pick" aria-haspopup="dialog" aria-expanded="false">Colour</button></div>');
	}
	const pick = event.target.closest('.pick');
	if (pick && pick.getAttribute('aria-expanded') === 'false') {
		pick.setAttribute('aria-expanded', 'true');
		document.body.insertAdjacentHTML('beforeend', '<div role="dialog" class="picker"><span>Red</span></div>');
	}
	const menu = event.target.closest('.phone-menu');
	if (menu) {
		const open = menu.getAttribute('aria-expanded') === 'true';
		menu.setAttribute('aria-expanded', String(!open));
		if (open) document.querySelector('.menu-popup')?.remove();
		else document.body.insertAdjacentHTML('beforeend', '<div role="menu" class="menu-popup"><span role="menuitem">Export</span></div>');
	}
});
let from;
const board = document.querySelector('canvas');
board.addEventListener('pointerdown', (event) => (from = event.clientX));
board.addEventListener('pointerup', (event) => {
	if (from !== undefined && Math.abs(event.clientX - from) > 10 && !q.matches) {
		document.getElementById('top').insertAdjacentHTML('beforeend', '<p class="picked">1 shape selected</p>');
		document.querySelector('.undo .icon').setAttribute('aria-disabled', 'false');
	}
	from = undefined;
});
${live ? "q.addEventListener('change', render);" : ''}
render();
</script></body></html>`;

const serve = (html: string, routes: readonly string[] = ['/']): Promise<{ server: Server; origin: string }> =>
	new Promise((done) => {
		const server = createServer((req, res) => {
			const path = new URL(req.url ?? '/', 'http://x').pathname;
			const ok = routes.includes(path);
			res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
		});
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});

// A drag only the desktop layout answers, and a control only the phone layout shows.
const STATES: DeclaredState[] = [
	{ name: 'shape-picked', steps: [{ action: 'drag', from: { x: 50, y: 350 }, to: { x: 200, y: 400 } }] },
	{ name: 'more-open', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'More', nth: 0 } }] },
];

// A list of rows shown at load in markup both layouts share.
const LISTS: DeclaredList[] = [{ name: 'notes', container: '.notes', row: '.note', key: 'title', fields: { title: { text: '.title' } } }];

async function convertApp(origin: string, name: string, states: readonly DeclaredState[] = STATES, routes: readonly string[] = ['/'], lists: readonly DeclaredList[] = LISTS): Promise<{ app: string; page: string; css: string; components: Map<string, string>; lines: string[] }> {
	const app = await mkdtemp(join(tmpdir(), name));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(states));
	await writeFile(join(app, 'lib', 'site', 'lists.json'), JSON.stringify(lists));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: routes.map((route) => ({ route, status: 200 })) }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name, private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	const lines: string[] = [];
	const report = await convert({ old: origin, app, only: [...routes], log: (line) => lines.push(line) });
	const out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const css: string[] = [];
	const read = async (dir: string): Promise<void> => {
		for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
			if (entry.isDirectory()) await read(join(dir, entry.name));
			else if (entry.name.endsWith('.css')) css.push(await readFile(join(dir, entry.name), 'utf8'));
		}
	};
	await read(join(app, 'public'));
	const components = new Map<string, string>();
	for (const entry of await readdir(join(app, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) components.set(entry, await readFile(join(app, 'components', 'converted', entry), 'utf8'));
	return { app, page: out, css: css.join('\n'), components, lines };
}

let server: Server;
let app: string;
let out: string;
let css: string;
let written: string;
let lines: string[];
before(async () => {
	const served = await serve(page(true));
	server = served.server;
	let components: Map<string, string>;
	({ app, page: out, css, components, lines } = await convertApp(served.origin, 'viewport-copies-'));
	written = [out, ...components.values()].join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test('a header the script mounts only below 600 px is written beside the desktop one, each marked with the widths it shows at', () => {
	assert.match(out, /<nav class="bar" data-mm-media="\(min-width: 600px\)">/, out);
	assert.match(out, /<div class="mobile-bar" data-mm-media="\(max-width: 599\.98px\)"[^>]*>/, out);
	assert.ok(out.indexOf('class="mobile-bar"') < out.indexOf('class="bar"'), 'the phone header is where the phone page mounted it');
	assert.equal(out.split('<h1>Notes</h1>').length, 2, 'what both pages show is written once');
	assert.doesNotMatch(out, /class="main main--phone"|Tap a note/, 'a class or text that differs is not a copy');
	assert.match(out, /<main class="main" data-mm-phone-class="main--phone">/, 'the class the phone alone gives is named for its width');
});

test('each copy is hidden by CSS where its widths do not apply', () => {
	assert.ok(css.includes('@media not all and (min-width: 600px) { [data-mm-media="(min-width: 600px)"] { display: none !important; } }'), css);
	assert.ok(css.includes('@media not all and (max-width: 599.98px) { [data-mm-media="(max-width: 599.98px)"] { display: none !important; } }'), css);
});

test("the phone copy's ids that the desktop markup holds too are its own, with its references following", () => {
	assert.match(out, /<input id="q" aria-label="Find"/);
	assert.match(out, /<label for="q-mobile">Search<\/label><input id="q-mobile"/, out);
	assert.match(out, /aria-controls="drawer"[^>]*>Menu/, 'an id only the copy holds keeps its name');
});

test("the phone copy's toggle is used at the phone's width and bound on its own state", () => {
	const pens = out.split('>Pen</button>').slice(0, -1).map((before) => before.slice(before.lastIndexOf('<button')));
	assert.equal(pens.length, 2, out);
	const states = pens.map((pen) => /aria-pressed=\{(\w+) \? "true" : "false"\}/.exec(pen)?.[1]);
	assert.ok(states[0] && states[1], out);
	assert.notEqual(states[0], states[1], 'the phone toggle was observed at the phone width, so it carries a state of its own');
});

test("a phone copy's element never takes a desktop element's binding because the two sign alike", () => {
	const undo = /<button type="button" class="undo" aria-label="Undo"><div class="icon"[^>]*>/.exec(out)?.[0];
	assert.ok(undo && /aria-disabled=\{ds\d+/.test(undo), `the desktop icon follows the desktop state: ${out}`);
	const text = /<button type="button" class="text-tool" aria-label="Text"><div class="icon"[^>]*>/.exec(out)?.[0];
	assert.equal(text, '<button type="button" class="text-tool" aria-label="Text"><div class="icon">', out);
});

test('a control only the phone copy holds is used at the phone width and opens its own layer', () => {
	const trigger = /<button type="button" class="phone-menu"[^>]*>/.exec(out)?.[0];
	assert.ok(trigger, out);
	const key = /data-mm-key="([^"]+)"/.exec(trigger)?.[1];
	assert.ok(key, `the phone menu button names the layer it opens: ${trigger}\n${lines.join('\n')}`);
	assert.match(written, new RegExp(`<div role="menu" class="menu-popup" hidden data-mm-layer=${JSON.stringify(key)} data-mm-viewport="mobile">`), written);
});

test("a control inside what a phone state inserts is used with that state on at the phone width", () => {
	const pick = /<button[^>]*class="pick"[^>]*>Colour<\/button>/.exec(out)?.[0];
	assert.ok(pick, out);
	const key = /data-mm-key="([^"]+)"/.exec(pick)?.[1];
	assert.ok(key, `the picker button inside the phone state names its layer: ${pick}\n${lines.join('\n')}`);
	assert.match(written, new RegExp(`<div role="dialog" class="picker" hidden data-mm-layer=${JSON.stringify(key)} data-mm-viewport="mobile">`), written);
});

test('the page with both copies compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('the breakpoint is found by loading the page at each width when it does not render again on resize', { timeout: 120_000 }, async () => {
	const { server: once, origin } = await serve(page(false));
	const browser = await chromium.launch();
	const dir = await mkdtemp(join(tmpdir(), 'viewport-reload-'));
	try {
		const settled: Record<string, string> = {};
		for (const [name, width, height] of [['desktop', 1280, 800], ['mobile', 390, 844]] as const) {
			const context = await browser.newContext({ viewport: { width, height } });
			const p = await context.newPage();
			await p.goto(`${origin}/`);
			settled[name] = await p.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`);
			await context.close();
		}
		const learned = await learnBreakpoint(browser, origin, '/', dir, settled);
		assert.equal(learned.mode, 'reload');
		assert.equal(learned.desktopFrom, 600);
		assert.ok(learned.probes <= 13, `${learned.probes} probes`);
	} finally {
		await browser.close();
		once.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test('attribute, class and text differences alone are no subtree, and a page that shows the same subtrees learns nothing', () => {
	const a = body(parseDocument('<main class="a" style="width: 1280px"><h1>One</h1><ul><li>x</li><li>y</li></ul><div class="wide"><p>Hi</p></div></main>'));
	const b = body(parseDocument('<main class="a a--narrow" style="width: 390px"><h1>Two</h1><ul><li>x</li><li>z</li></ul><div class="narrow"><p>Hello</p></div></main>'));
	assert.deepEqual(viewportDiff(a, b), { desktop: [], phone: [] });
	assert.equal(viewportsDiffer({ desktop: '<main><p>Hi</p></main>', mobile: '<main class="m"><p>Hey</p></main>' }), false);
	assert.equal(viewportsDiffer({ desktop: '<main><nav><a href="/">Home</a></nav></main>', mobile: '<main><details><summary>Menu</summary></details></main>' }), true);
});

test('a phone-only subtree is kept when only its top element looks like a layer root', () => {
	const desktop = parseDocument('<main><div class="desk"><a href="/">Home</a></div></main>');
	const phone = '<main><div class="tip-anchor"></div><div class="phone-bar"><button type="button"><svg></svg></button></div></main>';
	const layer = '<div class="tooltip"></div>';
	const copies = phoneCopies(desktop, { desktop: '<main></main>', mobile: phone }, { route: '/', desktopFrom: 600, probes: 0, ms: 0 }, [layer]);
	assert.ok(copies);
	copies.write();
	const written = [...walk(body(desktop))].map((el) => attr(el, 'class'));
	assert.ok(written.includes('phone-bar'), String(written));
	assert.ok(!written.includes('tip-anchor'), 'markup that draws nothing is no copy');
});

test("a desktop state that adds a child beside a phone copy is kept, the copy not counted as the page's child", () => {
	const picked = /@if \((ds\d+)\) \{ <><p class="picked">1 shape selected<\/p><\/> \}/.exec(out);
	assert.ok(picked, out);
	assert.ok(out.indexOf('class="mobile-bar"') < out.indexOf('class="picked"'), out);
});

test('a state declared at the phone viewport is captured there and bound inside the phone copy', () => {
	const more = /<button type="button" class="more"[^>]*data-open=\{(ds\d+) \? "true" : "false"\}/.exec(out);
	assert.ok(more, out);
	const bar = out.slice(out.indexOf('class="mobile-bar"'), out.indexOf('class="bar"'));
	assert.match(bar, new RegExp(`@if \\(\\(${more[1]}\\) && vc[0-9a-f]{8}\\) \\{ <><div class="tools"><span>Lasso</span><button[^>]*class="pick"`), bar);
});

test("what a state inserts inside a copy renders only while that copy is the live one: the arm also reads the copy's media state, true at first and set from matchMedia once a copy shows", () => {
	const bar = out.slice(out.indexOf('class="mobile-bar"'), out.indexOf('class="bar"'));
	const gate = /@if \(\(ds\d+\) && (vc[0-9a-f]{8})\) \{ <><div class="tools">/.exec(bar)?.[1];
	assert.ok(gate, bar);
	assert.ok(out.includes(`let ${gate} = state(true);`), out);
	const follow = `{ const list = matchMedia("(max-width: 599.98px)"); ${gate} = list.matches; list.addEventListener("change", (event) => { ${gate} = event.matches; }); }`;
	assert.ok(out.includes(`<div class="mobile-bar" data-mm-media="(max-width: 599.98px)" onVisible={() => { ${follow} }}>`), out);
	assert.ok(!/<nav class="bar"[^>]*onVisible/.test(out), 'the desktop copy holds no arm: nothing follows its query');
	assert.match(out, /@if \(ds\d+\) \{ <><p class="picked">/, 'an arm outside every copy is not gated');
});

test('a page whose copies hold no arms gets no media state and runs nothing at load for them', { timeout: 180_000 }, async () => {
	const served = await serve(page(true));
	try {
		const { app: dir, page: plain } = await convertApp(served.origin, 'viewport-copies-plain-', STATES.filter((s) => s.name !== 'more-open'));
		await rm(dir, { recursive: true, force: true });
		assert.match(plain, /data-mm-media="\(max-width: 599\.98px\)"/, plain);
		assert.doesNotMatch(plain, /\bvc[0-9a-f]{8}\b|matchMedia/, plain);
	} finally {
		served.server.close();
	}
});

test("a phone copy two pages share holds its own toggle's state wherever it is written", { timeout: 180_000 }, async () => {
	const icon = (k: number) => `<button type="button" aria-label="Shape ${k}"><svg viewBox="0 0 24 24"><path d="${Array.from({ length: 40 }, (_, i) => `L${(i * 7 + k) % 24} ${(i * 11 + k) % 24}`).join(' ')}"></path></svg></button>`;
	const phoneBar = `<div class="phone-tools"><button type="button" class="tool" aria-pressed="false">Pen</button>${[1, 2, 3, 4, 5, 6].map(icon).join('')}</div>`;
	const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Board</title></head><body>
<div id="app"><header id="top"></header><main><h1>Board</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => {
	document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(phoneBar)} : '<nav class="bar"><span class="here">' + location.pathname + '</span><button type="button" class="tool" aria-pressed="false">Pen</button></nav>';
};
document.addEventListener('click', (event) => {
	const tool = event.target.closest('.tool');
	if (tool) tool.setAttribute('aria-pressed', tool.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
});
q.addEventListener('change', render);
render();
</script></body></html>`;
	const { server: two, origin } = await serve(html, ['/', '/two']);
	const { app: shared, page, components } = await convertApp(origin, 'viewport-shared-', [], ['/', '/two'], []);
	try {
		const files = new Map([['pages/index.tsrx', page], ...[...components].map(([name, source]) => [`components/converted/${name}`, source] as const)]);
		const all = [...files.values()].join('\n');
		const pens = [...all.matchAll(/<button type="button" class="tool" aria-pressed=\{(\w+) \? "true" : "false"\}/g)].map(([, state]) => state);
		assert.equal(pens.length, 2, all);
		assert.notEqual(pens[0], pens[1], all);
		const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
		for (const [filename, source] of files) {
			const result = await compileTsrxModule({ filename, source, symbols: [] });
			assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], `${filename} reads only state declared where it is written`);
		}
	} finally {
		two.close();
		await rm(shared, { recursive: true, force: true });
	}
});

test('a declared list beside phone copies and a phone state is written once, from page state', () => {
	const v = /let (ml\d+) = state\(/.exec(out)?.[1];
	assert.ok(v, out);
	assert.equal(out.split(`@for (const item of ${v}; key item.key)`).length, 2, out);
	assert.match(out, new RegExp(`<ul class="notes"[^]*?\\}\\}>@for \\(const item of ${v}; key item\\.key\\) \\{ <li class="note" data-mm-item=\\{item\\.key\\} data-mm-of="notes"><span class="title">\\{item\\.f0\\}</span></li> \\}</ul>`), out);
});

test('a list cannot continue from a state replayed at the phone viewport', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'viewport-lists-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ ...LISTS[0]!, after: 'more-open' }]));
		await assert.rejects(readDeclaredLists(dir, STATES), /replayed at another viewport/);
		await writeFile(join(dir, 'lib', 'site', 'lists.json'), JSON.stringify([{ ...LISTS[0]!, after: 'shape-picked' }]));
		assert.equal((await readDeclaredLists(dir, STATES)).length, 1);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a switch the site lists that opens a sheet at the phone's width is pressed there too: the sheet is written as its phone layer, and its switch does nothing at that width", { timeout: 180_000 }, async () => {
	// As shadcn's sidebar trigger: SidebarProvider's toggleSidebar collapses the sidebar in place (and writes its cookie) on a
	// wide screen, and opens it in a sheet below 768 px.
	const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sidebar</title></head><body>
<div id="app"><div class="layout"><div data-slot="sidebar" data-state="expanded" class="side"><a href="/a">Playground</a></div><main><button type="button" data-slot="sidebar-trigger" class="toggle">Toggle Sidebar</button><h1>Inbox</h1></main></div></div><script>
document.addEventListener('click', (event) => {
	if (!event.target.closest('.toggle')) return;
	if (matchMedia('(max-width: 767px)').matches) {
		if (!document.querySelector('.sheet')) document.body.insertAdjacentHTML('beforeend', '<div data-slot="sheet-overlay" data-state="open" class="dim"></div><div role="dialog" data-slot="sidebar" data-mobile="true" data-state="open" class="sheet"><a href="/a">Playground</a></div>');
		return;
	}
	const side = document.querySelector('.side');
	const collapsed = side.getAttribute('data-state') === 'expanded';
	side.setAttribute('data-state', collapsed ? 'collapsed' : 'expanded');
	document.cookie = 'sidebar_state=' + !collapsed + '; path=/';
});
</script></body></html>`;
	const { server: one, origin } = await serve(html);
	const made = await mkdtemp(join(tmpdir(), 'phone-switch-'));
	try {
		await mkdir(join(made, '.migrate'), { recursive: true });
		await mkdir(join(made, 'lib', 'site'), { recursive: true });
		await writeFile(join(made, 'lib', 'site', 'controls.json'), JSON.stringify([{ selector: '[data-slot="sidebar-trigger"]', action: 'toggle' }]));
		await writeFile(join(made, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
		await writeFile(join(made, 'package.json'), JSON.stringify({ name: 'phone-switch', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(made, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		const lines: string[] = [];
		const report = await convert({ old: origin, app: made, only: ['/'], log: (line) => lines.push(line) });
		const page = await readFile(join(made, report.routes.find((r) => r.route === '/')!.page), 'utf8');
		const components: string[] = [];
		for (const entry of await readdir(join(made, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) components.push(await readFile(join(made, 'components', 'converted', entry), 'utf8'));
		const all = [page, ...components].join('\n');
		const trigger = /<button type="button" data-slot="sidebar-trigger"[\s\S]*?>Toggle Sidebar/.exec(page)?.[0];
		assert.ok(trigger, page);
		const key = /data-mm-key="([^"]+)"/.exec(trigger)?.[1];
		assert.ok(key, `the trigger names the layer it opens at the phone's width: ${trigger}\n${lines.join('\n')}`);
		assert.match(all, new RegExp(`<div role="dialog" data-slot="sidebar" data-mobile="true" data-state="closed" class="sheet" hidden data-mm-layer=${JSON.stringify(key)} data-mm-viewport="mobile">`), all);
		assert.match(trigger, /onClick=\{\(\) => \{ if \(matchMedia\("\(max-width: 767px\)"\)\.matches\) return; sw0 = !sw0;/, `the switch still collapses the sidebar on a wide screen, and leaves it alone on a phone: ${trigger}`);
	} finally {
		one.close();
		await rm(made, { recursive: true, force: true });
	}
});

test("a control the source renders as another component's part at the phone's width (its data-slot) is another subtree, though its tags, text and place are the same", () => {
	const button = (slot: string) => `<main><h1>Profile</h1><div class="demo"><button type="button" data-slot="${slot}" aria-haspopup="dialog" aria-expanded="false">Edit profile</button></div></main>`;
	const diff = viewportDiff(body(parseDocument(button('dialog-trigger'))), body(parseDocument(button('drawer-trigger'))));
	assert.deepEqual(diff.desktop.map((el) => attr(el, 'data-slot')), ['dialog-trigger']);
	assert.deepEqual(diff.phone.map((p) => attr(p.node, 'data-slot')), ['drawer-trigger']);
	const same = (cls: string) => `<main><button type="button" data-slot="dialog-trigger" class="${cls}">Edit profile</button></main>`;
	assert.deepEqual(viewportDiff(body(parseDocument(same('wide'))), body(parseDocument(same('narrow')))), { desktop: [], phone: [] }, 'one part with other classes is still one element');
});

test("a dialog at the desktop's width that the source renders as a drawer at the phone's is written as both, each trigger opening its own layer at its width", { timeout: 180_000 }, async () => {
	// As shadcn's responsive dialog: useMediaQuery picks Dialog or Drawer, so the trigger and what it opens change with the width.
	const trigger = (slot: string) => `<button type="button" data-slot="${slot}" aria-haspopup="dialog" aria-expanded="false" class="edit">Edit profile</button>`;
	const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Profile</title></head><body>
<div id="app"><main><h1>Profile</h1><div id="demo"></div></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => { document.getElementById('demo').innerHTML = q.matches ? ${JSON.stringify(trigger('drawer-trigger'))} : ${JSON.stringify(trigger('dialog-trigger'))}; };
document.addEventListener('click', (event) => {
	const edit = event.target.closest('.edit');
	if (!edit || edit.getAttribute('aria-expanded') === 'true') return;
	edit.setAttribute('aria-expanded', 'true');
	const drawer = edit.getAttribute('data-slot') === 'drawer-trigger';
	document.body.insertAdjacentHTML('beforeend', drawer ? '<div role="dialog" data-slot="drawer-content" class="sheet"><span>Swipe down to close</span></div>' : '<div role="dialog" data-slot="dialog-content" class="centered"><span>Press Escape to close</span></div>');
});
q.addEventListener('change', render);
render();
</script></body></html>`;
	const { server: one, origin } = await serve(html);
	const { app: made, page, components } = await convertApp(origin, 'viewport-part-', [], ['/'], []);
	try {
		const all = [page, ...components.values()].join('\n');
		const desk = /<button type="button" data-slot="dialog-trigger"[^>]*>/.exec(page)?.[0];
		const phone = /<button type="button" data-slot="drawer-trigger"[^>]*>/.exec(page)?.[0];
		assert.ok(desk && phone, page);
		assert.match(desk, /data-mm-media="\(min-width: 600px\)"/, desk);
		assert.match(phone, /data-mm-media="\(max-width: 599\.98px\)"/, phone);
		const keyOf = (el: string) => /data-mm-key="([^"]+)"/.exec(el)?.[1];
		const [dk, pk] = [keyOf(desk), keyOf(phone)];
		assert.ok(dk && pk && dk !== pk, `each trigger names a layer of its own: ${desk} ${phone}`);
		assert.match(all, new RegExp(`<div role="dialog" data-slot="dialog-content" class="centered" hidden data-mm-layer=${JSON.stringify(dk)}`), all);
		assert.match(all, new RegExp(`<div role="dialog" data-slot="drawer-content" class="sheet" hidden data-mm-layer=${JSON.stringify(pk)} data-mm-viewport="mobile"`), all);
	} finally {
		one.close();
		await rm(made, { recursive: true, force: true });
	}
});

test("a control whose desktop use mounted a Base UI drawer is pressed again at the phone's width: the other drawer it opens there is written as its phone layer, keyed as the desktop one", { timeout: 180_000 }, async () => {
	// As shadcn's Base UI drawer demo: useIsMobile picks swipeDirection "down" and a swipe handle below 768 px, "right" above.
	const drawer = (phone: boolean) => `<div data-base-ui-portal="" data-slot="drawer-portal"><div role="presentation" data-slot="drawer-viewport"><div role="dialog" tabindex="-1" data-slot="drawer-popup" data-swipe-direction="${phone ? 'down' : 'right'}" data-swipe-axis="${phone ? 'y' : 'x'}" data-open="" class="popup">${phone ? '<div data-slot="drawer-swipe-handle" aria-hidden="true"></div>' : ''}<div data-drawer-content="" data-slot="drawer-content"><h2>Move goal</h2><button type="button" data-slot="drawer-close">Close</button></div></div></div></div>`;
	const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Drawer</title></head><body>
<div id="app"><main><h1>Goals</h1><button type="button" data-slot="drawer-trigger" data-base-ui-click-trigger="" aria-haspopup="dialog" aria-expanded="false" class="open">Open Drawer</button></main></div><script>
document.addEventListener('click', (event) => {
	const open = event.target.closest('.open');
	if (!open || open.getAttribute('aria-expanded') === 'true') return;
	open.setAttribute('aria-expanded', 'true');
	document.body.insertAdjacentHTML('beforeend', matchMedia('(max-width: 767px)').matches ? ${JSON.stringify(drawer(true))} : ${JSON.stringify(drawer(false))});
});
</script></body></html>`;
	const { server: one, origin } = await serve(html);
	const made = await mkdtemp(join(tmpdir(), 'phone-drawer-'));
	try {
		await mkdir(join(made, '.migrate'), { recursive: true });
		await writeFile(join(made, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
		await writeFile(join(made, 'package.json'), JSON.stringify({ name: 'phone-drawer', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(made, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		const lines: string[] = [];
		const report = await convert({ old: origin, app: made, only: ['/'], log: (line) => lines.push(line) });
		const page = await readFile(join(made, report.routes.find((r) => r.route === '/')!.page), 'utf8');
		const components: string[] = [];
		for (const entry of await readdir(join(made, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) components.push(await readFile(join(made, 'components', 'converted', entry), 'utf8'));
		const all = [page, ...components].join('\n');
		const els = [...walk(body(parseDocument(all)))];
		const layers = els.filter((el) => attr(el, 'data-mm-layer') !== undefined && [...walk(el)].some((x) => attr(x, 'data-swipe-direction') !== undefined));
		const seen = layers.map((el) => ({ key: attr(el, 'data-mm-layer'), viewport: attr(el, 'data-mm-viewport') ?? 'desktop', direction: [...walk(el)].map((x) => attr(x, 'data-swipe-direction')).find(Boolean), handle: [...walk(el)].some((x) => attr(x, 'data-slot') === 'drawer-swipe-handle') }));
		assert.equal(seen.length, 2, `both drawers are written: ${JSON.stringify(seen)}\n${lines.join('\n')}\n${all}`);
		assert.deepEqual(
			seen.map(({ viewport, direction, handle }) => ({ viewport, direction, handle })).sort((a, b) => a.viewport.localeCompare(b.viewport)),
			[
				{ viewport: 'desktop', direction: 'right', handle: false },
				{ viewport: 'mobile', direction: 'down', handle: true },
			],
		);
		assert.equal(seen[0]!.key, seen[1]!.key, 'under one key, so the trigger opens the one for its width');
		const trigger = els.find((el) => attr(el, 'data-slot') === 'drawer-trigger');
		assert.equal(trigger && (attr(trigger, 'data-mm-key') ?? attr(trigger, 'id')), seen[0]!.key, 'the key the trigger carries');
		assert.ok(lines.includes("drawers of their own at the phone's width / (1)"), lines.join('\n'));
	} finally {
		one.close();
		await rm(made, { recursive: true, force: true });
	}
});
