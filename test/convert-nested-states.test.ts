// A page whose declared states build on each other: "Share" opens a dialog portaled to the end of the body and "Start
// session" changes what that same dialog holds; "Library" inserts a sidebar of tabs in place and a tab's click only switches
// the tab. Each later state's steps start with the earlier one's, and the old page keeps the earlier one's markup mounted, so
// the port writes the later state's change inside that markup, which stays shown while either state is on. "Export" closes
// the menu "Menu" opened: its steps start with Menu's too, but the menu does not stay, so it is written as a state of its own.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>body { margin: 0 } .modal { position: fixed }</style></head><body><main class="board">
<div class="bar"><button type="button" id="share">Share</button><button type="button" id="library">Library</button><button type="button" id="menu">Menu</button></div>
<div class="dock"></div>
</main><script>
const share = document.getElementById('share');
share.addEventListener('click', () => {
	if (document.querySelector('.modal')) return;
	const root = document.createElement('div');
	root.className = 'modal';
	root.innerHTML = '<div role="dialog" aria-label="Share"><h2>Share</h2><div class="content"><button type="button" class="start">Start session</button></div></div>';
	document.body.append(root);
	root.querySelector('.start').addEventListener('click', () => {
		root.querySelector('.content').innerHTML = '<p class="room">Room link</p><button type="button">Stop session</button>';
		share.setAttribute('data-collaborating', 'true');
	});
});
const dock = document.querySelector('.dock');
document.getElementById('library').addEventListener('click', () => {
	if (dock.firstElementChild) return;
	dock.innerHTML = '<aside class="sidebar"><div role="tablist"><button role="tab" type="button" aria-selected="true" data-state="active">Items</button><button role="tab" type="button" aria-selected="false" data-state="inactive">Comments</button></div><div role="tabpanel" data-state="active">All items</div><div role="tabpanel" data-state="inactive" hidden>No comments</div></aside>';
	const tabs = [...dock.querySelectorAll('[role=tab]')];
	const panels = [...dock.querySelectorAll('[role=tabpanel]')];
	tabs.forEach((tab, i) => tab.addEventListener('click', () => tabs.forEach((t, k) => {
		t.setAttribute('aria-selected', String(k === i));
		t.setAttribute('data-state', k === i ? 'active' : 'inactive');
		panels[k].setAttribute('data-state', k === i ? 'active' : 'inactive');
		panels[k].toggleAttribute('hidden', k !== i);
	})));
});
const menu = document.getElementById('menu');
menu.addEventListener('click', () => {
	menu.insertAdjacentHTML('afterend', '<div role="menu" class="menu"><div role="menuitem" tabindex="-1">Export</div></div>');
	document.querySelector('[role=menuitem]').addEventListener('click', () => {
		document.querySelector('.menu').remove();
		const root = document.createElement('div');
		root.className = 'modal export';
		root.innerHTML = '<div role="dialog" aria-label="Export"><h2>Export</h2></div>';
		document.body.append(root);
	});
});
</script></body></html>`;

const click = (role: string, name: string) => ({ action: 'click' as const, target: { role, name, nth: 0 } });
const STATES: DeclaredState[] = [
	{ name: 'share-open', steps: [click('button', 'Share')] },
	{ name: 'share-session', steps: [click('button', 'Share'), click('button', 'Start session')] },
	{ name: 'library-open', steps: [click('button', 'Library')] },
	{ name: 'library-comments', steps: [click('button', 'Library'), click('tab', 'Comments')] },
	{ name: 'menu-open', steps: [click('button', 'Menu')] },
	{ name: 'export-open', steps: [click('button', 'Menu'), click('menuitem', 'Export')] },
];

let server: Server;
let app: string;
let page: string;
let log = '';
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'nested-states-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'nested-states', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'], log: (line: string) => void (log += `${line}\n`) });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const stateOf = (name: string) => new RegExp(`if \\(name === "${name}"\\) (ds\\d+) = on;`).exec(page)?.[1];

test('the dialog Share opens is written once, shown while Share or Start session is on, and Start session changes what it holds in place', () => {
	const open = stateOf('share-open')!;
	const session = stateOf('share-session')!;
	assert.ok(open && session && open !== session, page);
	assert.equal(page.split('<h2>Share</h2>').length, 2, `the dialog is written once: ${page}`);
	const arm = new RegExp(`@if \\(${open} \\|\\| ${session}\\) \\{ <><div class="modal"><div aria-label="Share" role="dialog"><h2>Share</h2><div class="content">(.*?)</div></div></div></> \\}`, 's').exec(page);
	assert.ok(arm, `the dialog is one arm for both states: ${page}`);
	const content = arm[1]!;
	assert.match(content, new RegExp(`<button class="start" type="button" hidden=\\{${session}\\} data-mm-shown-in="">Start session</button>`), content);
	assert.match(content, new RegExp(`<p class="room" hidden=\\{!${session}\\} data-mm-shown-in="">Room link</p>`), content);
	assert.match(content, new RegExp(`<button type="button" hidden=\\{!${session}\\} data-mm-shown-in="">Stop session</button>`), content);
	assert.match(page, new RegExp(`<button type="button" id="share" data-collaborating=\\{${session} \\? "true" : undefined\\}>Share</button>`), 'what Start session changes outside the dialog is its own arm');
	assert.doesNotMatch(page, /data-mm-inside/, "the mark convert puts on inserted markup is not the page's");
});

test('the sidebar Library inserts is written once, and a tab click only switches the tab attributes inside it', () => {
	const open = stateOf('library-open')!;
	const comments = stateOf('library-comments')!;
	assert.ok(open && comments, page);
	assert.equal(page.split('role="tablist"').length, 2, `the sidebar is written once: ${page}`);
	const dock = /<div class="dock">(.*?<\/aside><\/> \})/s.exec(page)?.[1] ?? page;
	assert.match(dock, new RegExp(`^@if \\(${open} \\|\\| ${comments}\\) \\{ <><aside class="sidebar">`), dock);
	assert.match(dock, new RegExp(`<button role="tab" type="button" aria-selected=\\{${comments} \\? "false" : "true"\\} data-state=\\{${comments} \\? "inactive" : "active"\\}>Items</button>`), dock);
	assert.match(dock, new RegExp(`<button role="tab" type="button" aria-selected=\\{${comments} \\? "true" : "false"\\} data-state=\\{${comments} \\? "active" : "inactive"\\}>Comments</button>`), dock);
	assert.match(dock, new RegExp(`<div role="tabpanel" data-state=\\{${comments} \\? "active" : "inactive"\\} hidden=\\{${comments} \\? undefined : ""\\}>No comments</div>`), dock);
});

test('a state whose steps start with another state\'s but take that state\'s markup away is written on its own', () => {
	const menu = stateOf('menu-open')!;
	const exported = stateOf('export-open')!;
	assert.ok(page.includes(`@if (${exported}) { <><div class="modal export">`), page);
	assert.ok(!page.includes(`${menu} || ${exported}`), page);
	assert.match(log, /export-open: 0 changed, 1 added to the body/, log);
});

test('the page compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
