import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { VIEWPORTS } from '../src/check/types.ts';
import { capturedWords, reachedTexts } from '../src/convert/reached-words.ts';
import { inner, parseDocument, type Document } from '../src/convert/dom.ts';
import { captureReveals } from '../src/convert/reveal.ts';
import { captureToggles } from '../src/convert/toggles.ts';
import { type Reached, usedStylesheets } from '../src/convert/used-css.ts';

// A menu button whose click only adds a class to an element the page already holds, and a tool button whose press
// shows a panel elsewhere: neither shows on the first screen, and neither adds content to the control itself.
const PAGE = `<!doctype html><html><body><main id="app" class="shell">
<button aria-expanded="false" id="menu">Menu</button>
<button aria-pressed="false" id="tool">Pen</button>
<div id="dock"></div>
</main>
<script>
const app = document.getElementById('app');
const menu = document.getElementById('menu');
menu.addEventListener('click', () => {
	const open = menu.getAttribute('aria-expanded') !== 'true';
	menu.setAttribute('aria-expanded', String(open));
	app.classList.toggle('shell--dim', open);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.setAttribute('aria-expanded', 'false'); app.classList.remove('shell--dim'); } });
const tool = document.getElementById('tool');
tool.addEventListener('click', () => {
	const on = tool.getAttribute('aria-pressed') !== 'true';
	tool.setAttribute('aria-pressed', String(on));
	document.getElementById('dock').innerHTML = on ? '<section class="tool-panel"><span class="tool-panel__row">Stroke</span></section>' : '';
});
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.close();
});

test('the words of a capture come from each of its documents parsed once, by the parse convert hands, which they leave as they were', () => {
	const desktop = '<main id="app" class="shell"><b class="x">x</b></main>';
	const capture = { settled: { desktop, mobile: '<main id="app" class="shell shell--narrow"></main>', wide: desktop }, reducedMotion: { desktop: '<main id="app" class="shell still"></main>' } };
	const parsed = new Map<string, Document>();
	const asked: string[] = [];
	const words = capturedWords(capture, (html) => {
		asked.push(html);
		return parsed.get(html) ?? parsed.set(html, parseDocument(html)).get(html)!;
	});
	assert.deepEqual(words, capturedWords(capture));
	assert.deepEqual(words, ['app', 'shell', 'shell--narrow', 'still', 'x']);
	// Each distinct document once; the desktop one is then the one prepare changes into the page, as a fresh parse would give it.
	assert.deepEqual(asked.sort(), [...new Set(Object.values({ ...capture.settled, r: capture.reducedMotion.desktop }))].sort());
	assert.equal(inner(parsed.get(desktop)!), inner(parseDocument(desktop)));
});

test('a control whose use puts a class on the page records it, whether the use added content or only changed a class', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'reached-capture-'));
	try {
		const reveals = await captureReveals(browser, origin, '/', join(dir, 'reveals'), [VIEWPORTS[0]!]);
		assert.deepEqual(reveals.reveals, [], 'the menu adds no content, so it is no reveal');
		assert.deepEqual(reveals.reached, ['shell--dim']);
		const toggles = await captureToggles(browser, origin, '/', join(dir, 'toggles'));
		assert.equal(toggles.groups.length, 1);
		assert.deepEqual(toggles.reached, ['tool-panel', 'tool-panel__row']);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('a word the settled document already holds is not recorded as reached: its rules are kept anyway, and its time on the page differs from one visit to the next', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'reached-settled-'));
	// The settled document as capturePage took it held the dimmed shell and the panel's row (a toast still open, bars drawn).
	const settled = PAGE.replace('class="shell"', 'class="shell shell--dim"').replace('<div id="dock"></div>', '<div id="dock"><span class="tool-panel__row">Stroke</span></div>');
	try {
		const reveals = await captureReveals(browser, origin, '/', join(dir, 'reveals'), [VIEWPORTS[0]!], [], { settled: { [VIEWPORTS[0]!.name]: settled } });
		assert.equal(reveals.reached, undefined);
		const toggles = await captureToggles(browser, origin, '/', join(dir, 'toggles'), settled);
		assert.deepEqual(toggles.reached, ['tool-panel']);
		// What the cut keeps from both is the same: each word left out is a word of the capture's documents.
		assert.deepEqual(new Set([...capturedWords({ settled: { desktop: settled } }), ...toggles.reached!]), new Set([...capturedWords({ settled: { desktop: settled } }), 'shell--dim', 'tool-panel', 'tool-panel__row']));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('the cut keeps the rules for classes the old page showed after a use, counts their bytes apart, and still cuts what nothing shows', async () => {
	const app = await mkdtemp(join(tmpdir(), 'mm-reached-css-'));
	const dir = await mkdtemp(join(tmpdir(), 'reached-capture-'));
	const sheet = '.shell{a:1}.shell.shell--dim{a:2}.tool-panel .tool-panel__row{a:3}.never-shown{a:4}#menu{a:5}.shell--narrow{a:6}';
	const files: Record<string, string> = {
		'document.tsrx': '<body></body>',
		'pages/index.tsrx': '<main id="app" class="shell"><button id="menu">Menu</button></main>',
		'public/site.css': sheet,
	};
	try {
		for (const [file, text] of Object.entries(files)) {
			await mkdir(dirname(join(app, file)), { recursive: true });
			await writeFile(join(app, file), text);
		}
		const reveals = await captureReveals(browser, origin, '/', join(dir, 'reveals'), [VIEWPORTS[0]!]);
		const toggles = await captureToggles(browser, origin, '/', join(dir, 'toggles'));
		const head = [{ tag: 'link', attrs: { rel: 'stylesheet', href: '/site.css' } as Record<string, string> }];
		const cut = (reached?: readonly Reached[]) => usedStylesheets(app, new Map([['/', { page: 'pages/index.tsrx', head, texts: [], ...(reached ? { reached } : {}) }]]));
		const firstScreen = await cut();
		assert.equal(await readFile(join(app, 'public', firstScreen.heads.get('/')![0]!.attrs.href!), 'utf8'), '.shell{a:1}#menu{a:5}', 'the page\'s markup alone matches only its first screen');
		assert.deepEqual(firstScreen.reachedBytes, {});
		// The page as a phone shows it, captured beside the desktop document the page is written from.
		const narrow = capturedWords({ settled: { desktop: '<main id="app" class="shell"></main>', mobile: '<main id="app" class="shell shell--narrow"></main>' } });
		const uses = reachedTexts({ reveals: reveals.reveals, toggles: toggles.groups, reached: [...(reveals.reached ?? []), ...(toggles.reached ?? [])] });
		const out = await cut([['viewports', narrow], ['uses', uses]]);
		const kept = await readFile(join(app, 'public', out.heads.get('/')![0]!.attrs.href!), 'utf8');
		assert.equal(kept, '.shell{a:1}.shell.shell--dim{a:2}.tool-panel .tool-panel__row{a:3}#menu{a:5}.shell--narrow{a:6}');
		assert.deepEqual(out.bytes, [sheet.length, kept.length]);
		assert.deepEqual(out.reachedBytes, { viewports: '.shell--narrow{a:6}'.length, uses: '.shell.shell--dim{a:2}.tool-panel .tool-panel__row{a:3}'.length });
	} finally {
		await rm(app, { recursive: true, force: true });
		await rm(dir, { recursive: true, force: true });
	}
});
