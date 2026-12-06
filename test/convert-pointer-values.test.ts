// A page whose menus open where the pointer right-clicked: one on its board, inserted in place with an inline top and
// left from the event, and one on a note, portaled to the end of the body the same way. Convert captures each declared
// state twice, its right click moved, and writes the values that moved as state the part sets with mmstate. The converted
// app is built with Markless and driven in Chromium: the first frame that paints a menu has it at the pointer.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';
import { captureDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';
import { convert } from '../src/convert/index.ts';
import { ROOT, run, startNitro, type App } from './ports/servers.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>
body { margin: 0; font: 14px sans-serif }
.layer { position: absolute; inset: 0; pointer-events: none }
.menu { position: fixed; pointer-events: auto; background: #fff; border: 1px solid #333; margin: 0; padding: 4px; list-style: none }
.note { position: absolute; top: 560px; left: 40px; width: 160px; height: 80px }
</style></head><body><main class="editor" style="position: relative">
<canvas class="board" aria-label="Board" width="800" height="500" style="display: block; width: 800px; height: 500px"></canvas>
<div class="layer"></div>
<button type="button" class="note">Note</button>
</main><script src="/menus.js"></script></body></html>`;

// The old page's own script, which places each menu at the event's pointer. The port's part does its job instead.
const MENUS = `const place = (event) => 'top: ' + event.clientY + 'px; left: ' + event.clientX + 'px';
document.querySelector('canvas').addEventListener('contextmenu', (event) => {
	event.preventDefault();
	document.querySelector('.layer').innerHTML = '<ul class="menu board-menu" role="menu" style="' + place(event) + '"><li role="menuitem">Paste</li><li role="menuitem">Select all</li></ul>';
});
document.querySelector('.note').addEventListener('contextmenu', (event) => {
	event.preventDefault();
	const menu = document.createElement('ul');
	menu.className = 'menu note-menu';
	menu.setAttribute('role', 'menu');
	menu.setAttribute('style', place(event));
	menu.innerHTML = '<li role="menuitem">Duplicate</li><li role="menuitem">Delete note</li>';
	document.body.append(menu);
});
`;

const STATES: DeclaredState[] = [
	{ name: 'board-menu', routes: '^/$', steps: [{ action: 'rightclick', at: { x: 200, y: 150 } }] },
	{ name: 'note-menu', routes: '^/$', steps: [{ action: 'rightclick', target: { role: 'button', name: 'Note', nth: 0 } }] },
];

// The port's part: on a right click it sets the place from the event and turns the state on, in one mmstate event. No
// observer, no frame of its own: whatever paints the menu paints it where the event says.
const PART = `
for (const [selector, name] of [['canvas', 'board-menu'], ['.note', 'note-menu']]) document.querySelector(selector).addEventListener('contextmenu', (event) => {
	event.preventDefault();
	event.target.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name, on: true, ...(window.withoutValues ? {} : { values: { top: event.clientY, left: event.clientX } }) } }));
});`;

// The installed Markless app the repository's own dialog port is built with lends the converted app its packages.
const MARKLESS = join(ROOT, 'fixtures/radix-dialog-markless/node_modules');

let server: Server;
let origin: string;
let app: string;
let port: App;
let browser: Browser;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path === '/menus.js') return void res.writeHead(200, { 'content-type': 'text/javascript' }).end(MENUS);
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'pointer-values-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'pointer-values', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await convert({ old: origin, app, only: ['/'] });
	await symlink(MARKLESS, join(app, 'node_modules'));
	await writeFile(join(app, 'vite.config.ts'), "import { markless } from '@markless/core/vite';\nimport { router } from '@markless/router/vite';\nimport { defineConfig } from 'vite-plus';\nexport default defineConfig({ plugins: [markless(), router({ prefetch: false })] });\n");
	await run(join(app, 'node_modules/.bin/vp'), ['build'], app);
	port = await startNitro(app);
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	await port?.stop();
	server?.close();
	await rm(app, { recursive: true, force: true });
});

/** Right-clicks at a point and returns where each painted frame showed the menu, from the click until it settles. */
async function framesOf(page: Page, menu: string, at: { x: number; y: number }): Promise<(string | null)[]> {
	await page.evaluate((menu) => {
		const w = window as unknown as { frames_: (string | null)[]; watching: boolean };
		w.frames_ = [];
		w.watching = true;
		const tick = () => {
			const el = document.querySelector(menu);
			const box = el?.getBoundingClientRect();
			w.frames_.push(box ? `${Math.round(box.left)},${Math.round(box.top)}` : null);
			if (w.watching) requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	}, menu);
	await page.mouse.click(at.x, at.y, { button: 'right' });
	await page.waitForFunction((menu) => document.querySelector(menu) !== null, menu, { timeout: 5000 });
	await page.waitForTimeout(200);
	return page.evaluate(() => {
		const w = window as unknown as { frames_: (string | null)[]; watching: boolean };
		w.watching = false;
		return w.frames_;
	});
}

async function closeMenu(page: Page, name: string, menu: string): Promise<void> {
	await page.evaluate((name) => document.querySelector('canvas')!.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name, on: false } })), name);
	await page.waitForFunction((menu) => document.querySelector(menu) === null, menu, { timeout: 5000 });
}

async function openPort(withoutValues = false): Promise<Page> {
	const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
	// Convert keeps a plain script as it was; the port drops the old one, whose job the part does.
	await page.route((url) => url.pathname.endsWith('/menus.js'), (route) => route.abort());
	await page.goto(port.origin);
	await page.waitForLoadState('load');
	await page.evaluate((w) => void ((window as unknown as { withoutValues: boolean }).withoutValues = w), withoutValues);
	await page.addScriptTag({ content: PART });
	return page;
}

const firstPainted = (frames: readonly (string | null)[]) => frames.find((f) => f !== null);

test('the first frame that paints the board menu has it at the pointer, at two places, with no observer in the part', { timeout: 60_000 }, async () => {
	const page = await openPort();
	try {
		for (const at of [{ x: 120, y: 90 }, { x: 610, y: 380 }]) {
			const frames = await framesOf(page, '.board-menu', at);
			assert.equal(firstPainted(frames), `${at.x},${at.y}`, `frames: ${frames.join(' ')}`);
			assert.ok(frames.filter((f) => f !== null).every((f) => f === `${at.x},${at.y}`), `the menu never moves: ${frames.join(' ')}`);
			await closeMenu(page, 'board-menu', '.board-menu');
		}
	} finally {
		await page.close();
	}
});

test('the first frame that paints the note menu, portaled to the body, has it at the pointer, at two places', { timeout: 60_000 }, async () => {
	const page = await openPort();
	try {
		for (const at of [{ x: 60, y: 580 }, { x: 180, y: 625 }]) {
			const frames = await framesOf(page, '.note-menu', at);
			assert.equal(firstPainted(frames), `${at.x},${at.y}`, `frames: ${frames.join(' ')}`);
			await closeMenu(page, 'note-menu', '.note-menu');
		}
	} finally {
		await page.close();
	}
});

test('a part that sends no values shows the menu where the old page put it for the captured click', { timeout: 60_000 }, async () => {
	const page = await openPort(true);
	try {
		const frames = await framesOf(page, '.board-menu', { x: 500, y: 300 });
		assert.equal(firstPainted(frames), '200,150', `frames: ${frames.join(' ')}`);
	} finally {
		await page.close();
	}
});

test('the capture names each value the pointer placed by its property, with the value the first capture saw', { timeout: 60_000 }, async () => {
	const dir = await mkdtemp(join(tmpdir(), 'pointer-values-capture-'));
	const capturing = await chromium.launch();
	try {
		const { states } = await captureDeclaredStates(capturing, origin, '/', dir, STATES);
		const board = states.find((s) => s.name === 'board-menu')!;
		assert.deepEqual(board.values?.map((v) => [v.name, v.value]), [['top', '150px'], ['left', '200px']]);
		assert.deepEqual(board.valueNotes, undefined);
		const note = states.find((s) => s.name === 'note-menu')!;
		assert.deepEqual(note.values?.map((v) => v.name), ['top', 'left']);
		assert.deepEqual(note.values?.map((v) => v.piece), [{ layer: 0 }, { layer: 0 }]);
	} finally {
		await capturing.close();
		await rm(dir, { recursive: true, force: true });
	}
});
