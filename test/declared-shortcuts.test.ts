import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { runCheck } from '../src/check/run.ts';
import { judgeShortcuts, shortcutKeys } from '../src/check/shortcuts-compare.ts';
import { observeShortcuts } from '../src/check/shortcuts.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// An editor that declares its shortcuts in its page: kbd on the search button, kbd and aria-keyshortcuts beside the Edit menu's items, kbd beside the items of the command list ⌘K opens, and a help list. `dead` leaves out what only the menu and the command list declare.
const editor = (dead: boolean) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Editor</title><style>body{margin:0;font:16px sans-serif}[role=menu],[role=dialog]{position:fixed;left:40px;top:80px;background:#fff;border:1px solid #888;padding:8px}</style></head><body><main>
<h1>Editor</h1>
<button id="search">Search <kbd><kbd>⌘</kbd><kbd>K</kbd></kbd></button>
<button id="edit" aria-haspopup="menu" aria-expanded="false">Edit</button>
<div id="menu" role="menu" aria-label="Edit" hidden></div>
<div id="commands" role="dialog" aria-label="Commands" hidden></div>
<p id="said">Last action: none</p>
<dl aria-label="Help"><dt><kbd>g</kbd> <kbd>h</kbd></dt><dd>Go to the top</dd></dl>
</main>
<script>
const say = (what) => { said.textContent = 'Last action: ' + what; };
const items = { menu: '<div role="menuitem">Undo <kbd>Ctrl+Z</kbd></div><div role="menuitem" aria-keyshortcuts="Control+D">Duplicate</div>', commands: '<ul role="listbox"><li role="option">Toggle theme <kbd>⇧</kbd> <kbd>T</kbd></li></ul>' };
const show = (el, on) => { el.hidden = !on; el.innerHTML = on ? items[el.id] : ''; };
edit.onclick = () => { show(menu, menu.hidden); edit.setAttribute('aria-expanded', String(!menu.hidden)); };
search.onclick = () => show(commands, true);
let g = false;
addEventListener('keydown', (e) => {
	const mod = e.ctrlKey || e.metaKey;
	if (mod && e.key === 'k') { e.preventDefault(); show(commands, true); return; }
	if (mod && e.key === 'z') { e.preventDefault(); say('Undo'); return; }
	if (e.key === 'Escape') { show(commands, false); show(menu, false); return; }
	${dead ? '' : "if (mod && e.key === 'd') { e.preventDefault(); say('Duplicate'); return; }\n\tif (e.shiftKey && e.key === 'T') { say('Toggle theme'); return; }"}
	if (g && e.key === 'h') { say('Go to the top'); g = false; return; }
	g = e.key === 'g';
});
</script></body></html>`;

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(body: string): Promise<string> {
	const server = createServer((req, res) => {
		if (new URL(req.url ?? '/', 'http://x').pathname !== '/') return void res.writeHead(404, { 'content-type': 'text/html' }).end('<!doctype html><title>Not found</title><h1>Not found</h1>');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

async function shortcuts(old: string, next: string) {
	const [a, b] = await Promise.all([serve(old), serve(next)]);
	const row = await observeShortcuts(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', VIEWPORTS[0]!);
	return { row, ...judgeShortcuts('/', row) };
}

test('the keys a declared shortcut presses are read from its declared pieces', () => {
	assert.deepEqual(shortcutKeys(['⌘', 'K'], 'any'), ['ControlOrMeta+k']);
	assert.deepEqual(shortcutKeys(['⌘K'], 'any'), ['ControlOrMeta+k']);
	assert.deepEqual(shortcutKeys(['Ctrl+Shift+P'], 'any'), ['ControlOrMeta+Shift+P']);
	assert.deepEqual(shortcutKeys(['Control', 'D'], 'combo'), ['ControlOrMeta+d']);
	assert.deepEqual(shortcutKeys(['⇧', 'T'], 'any'), ['Shift+T']);
	assert.deepEqual(shortcutKeys(['g', 'h'], 'any'), ['g', 'h']);
	assert.deepEqual(shortcutKeys(['Esc'], 'any'), ['Escape']);
	assert.deepEqual(shortcutKeys(['?'], 'any'), ['?']);
	assert.equal(shortcutKeys(['Shift'], 'any'), undefined);
	assert.equal(shortcutKeys(['Click'], 'any'), undefined);
});

test('a port that drops the shortcuts only its menu and its command list declare is red on each, found in what the original renders', async () => {
	const { row, failures, shortcuts: summary } = await shortcuts(editor(false), editor(true));
	const red = failures.map((f) => `${f.check}: ${f.actual}`);
	const declared = row.declared.map((d) => d.keys.join(' '));
	for (const keys of ['ControlOrMeta+k', 'ControlOrMeta+z', 'ControlOrMeta+d', 'Shift+T', 'g h']) assert.ok(declared.includes(keys), JSON.stringify(row.declared));
	assert.ok(red.some((f) => f.startsWith('press ControlOrMeta+d (aria-keyshortcuts="Control+D" on menuitem "Duplicate", in what clicking button "Edit" opens)') && f.endsWith('new: nothing happens')), JSON.stringify(red));
	assert.ok(red.some((f) => f.startsWith('press Shift+T ("⇧ T" in kbd on option "Toggle theme"') && f.includes('in what pressing') && f.endsWith('new: nothing happens')), JSON.stringify(red));
	assert.equal(failures.length, 2, JSON.stringify(red));
	assert.ok(failures.every((f) => f.dimension === 'behaviour' && /Last action: (Duplicate|Toggle theme)/.test(f.expected)), JSON.stringify(failures));
	assert.equal(summary.pressed, row.declared.length);
	assert.ok(summary.compared >= 5, JSON.stringify(summary));
});

test('the same declared shortcuts answered alike on both sides are no difference', async () => {
	const { failures, shortcuts: summary } = await shortcuts(editor(false), editor(false));
	assert.deepEqual(failures.map((f) => `${f.check}: ${f.actual}`), []);
	assert.ok(summary.compared >= 5, JSON.stringify(summary));
});

test('check on the whole route reports the dead declared shortcut as a behaviour row', async () => {
	const [a, b] = await Promise.all([serve(editor(false)), serve(editor(true))]);
	const report = await runCheck({ oldOrigin: a, newOrigin: b, routes: ['/'], viewports: [VIEWPORTS[0]!], browser, concurrency: 1, shortcuts: true });
	const red = report.routes.flatMap((r) => r.failures).filter((f) => !f.accepted && f.check.startsWith('press ControlOrMeta+d'));
	assert.equal(red.length, 1, JSON.stringify(report.routes.flatMap((r) => r.failures).map((f) => f.check)));
	assert.ok(report.routes[0]!.shortcuts!.compared >= 5, JSON.stringify(report.routes[0]!.shortcuts));
});
