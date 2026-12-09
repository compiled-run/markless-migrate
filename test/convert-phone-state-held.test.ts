// A phone state that adds a child to an element whose children differ by width (a sidebar put first in an app shell that holds
// the phone's own toolbar on a phone and two desktop bars on a desktop): the children it keeps are the phone's, so it is written.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const PHONE = '<nav class="phone-bar"><button type="button" class="lib" aria-pressed="false">Library</button></nav>';
const DESKTOP = '<div class="desk-bar"><button type="button">Pen</button></div><div class="desk-menu"><button type="button">Menu</button></div>';
const SIDEBAR = '<div class="sidebar"><h2>Your library</h2><p>No items yet</p></div>';

// The shell is the page's own at both widths (its class follows the width); what sits between its welcome text and its canvas does not.
const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Draw</title><style>body { margin: 0 }</style></head><body>
<main><h1>Draw</h1><div id="app" class="shell"><div class="welcome">Hi</div><canvas width="10" height="10"></canvas></div></main><script>
const q = matchMedia('(max-width: 599px)');
const app = document.getElementById('app');
const render = () => {
	app.className = q.matches ? 'shell shell--phone' : 'shell';
	for (const el of [...app.querySelectorAll(':scope > .phone-bar, :scope > .desk-bar, :scope > .desk-menu')]) el.remove();
	app.querySelector('canvas').insertAdjacentHTML('beforebegin', q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)});
};
document.addEventListener('click', (event) => {
	const lib = event.target.closest('.lib');
	if (!lib) return;
	const open = lib.getAttribute('aria-pressed') === 'true';
	lib.setAttribute('aria-pressed', String(!open));
	if (open) app.querySelector(':scope > .sidebar').remove();
	else app.insertAdjacentHTML('afterbegin', ${JSON.stringify(SIDEBAR)});
});
q.addEventListener('change', render);
render();
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'phone-library', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'Library', nth: 0 } }] }];

let server: Server;
let app: string;
let out: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
		res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'phone-state-held-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'phone-state-held', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test("a phone state that adds a child beside the phone's own children is written, not logged as children the page holds otherwise", () => {
	const notes = lines.filter((l) => l.includes('phone-library'));
	assert.ok(!notes.some((l) => l.includes('holds otherwise')), notes.join('\n'));
	// The old page's script is the page's string too; the sidebar counts only where the page writes it as markup.
	const markup = out.split('<script').map((part, k) => (k === 0 ? part : part.slice(part.indexOf('</script>')))).join('');
	assert.ok(markup.includes('@if (ds0) { <><div class="sidebar">'), `the sidebar the state adds is in the page, shown while the state is on:\n${out}\n${lines.join('\n')}`);
});
