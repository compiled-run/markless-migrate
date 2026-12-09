// A phone toolbar's tool inserts a panel, and declared phone states reach that panel too: it is written once, shown by each.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const DESKTOP = '<nav class="bar"><button type="button" class="pen" aria-pressed="false">Pen</button></nav>';
const PHONE = '<div class="mobile-bar"><div class="slot"></div><button type="button" class="tool" aria-pressed="false">Shapes</button><button type="button" class="menu">Menu</button></div>';

// Shapes shows the panel and Menu shows it too, so a state reached either way inserts the same markup in the same place.
const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Draw</title></head><body>
<div id="app"><header id="top"></header><main><h1>Draw</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => { document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)}; };
const PANEL = '<div class="props"><h2>Shapes</h2><span>Rectangle</span><span>Ellipse</span></div>';
document.addEventListener('click', (event) => {
	const t = event.target.closest('.tool');
	if (t) {
		const on = t.getAttribute('aria-pressed') === 'false';
		t.setAttribute('aria-pressed', String(on));
		document.querySelector('.slot').innerHTML = on ? PANEL : '';
	}
	if (event.target.closest('.menu')) document.querySelector('.slot').innerHTML = PANEL;
});
q.addEventListener('change', render);
render();
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'phone-shapes', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'Shapes', nth: 0 } }] },
	{ name: 'phone-menu', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'Menu', nth: 0 } }] },
];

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
	app = await mkdtemp(join(tmpdir(), 'phone-once-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'phone-once', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test('markup a phone toggle and phone states insert in one place is written once, shown while any of them is on', () => {
	assert.equal(out.split('<div class="props">').length, 2, `${out}\n${lines.join('\n')}`);
	// Inside the phone copy the arm also reads the copy's media state.
	const [, shown, gate] = /@if \(\(([^{]+)\) && (vc[0-9a-f]{8})\) \{ <><div class="props">/.exec(out) ?? [];
	assert.ok(shown && gate, out);
	assert.ok(out.includes(`let ${gate} = state(true);`), out);
	const states = [...out.matchAll(/let (\w+) = state\(false\);/g)].map(([, v]) => v!);
	assert.equal(states.length, 3, `the toggle and both declared states: ${out}`);
	assert.deepEqual(shown.split(' || ').map((w) => w.replace(/^\(|\)$/g, '')).sort(), states.sort(), shown);
});

test('the page with the panel written once compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
