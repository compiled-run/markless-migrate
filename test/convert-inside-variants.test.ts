// A tool's panel, inserted by its button, shows the chosen option's icon in one place: a declared state continuing from the
// button chooses one option, and its variants the others. Each choice changes the same element of the inserted panel, so each
// variant's icon is written there, shown while that variant is on, and the loaded icon while none is.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const ICONS: Readonly<Record<string, string>> = {
	none: '<svg class="i-none" viewBox="0 0 10 10"><path d="M1 5 H9"></path></svg>',
	bar: '<svg class="i-bar" viewBox="0 0 10 10"><path d="M1 5 H9"></path><path d="M9 1 V9"></path></svg>',
	dot: '<svg class="i-dot" viewBox="0 0 10 10"><path d="M1 5 H6"></path><circle cx="8" cy="5" r="2"></circle></svg>',
};
const PANEL = `<div class="props"><span class="current">${ICONS.none}</span><button type="button" class="opt" data-v="bar">Bar</button><button type="button" class="opt" data-v="dot">Dot</button></div>`;

const html = `<!doctype html><html lang="en"><head><title>Draw</title><style>body { margin: 0 }</style></head><body><main><h1>Draw</h1>
<div class="bar"><button type="button" class="tool" aria-pressed="false">Arrow</button></div><div class="dock"></div>
</main><script>
const icons = ${JSON.stringify(ICONS)};
const panel = ${JSON.stringify(PANEL)};
const dock = document.querySelector('.dock');
const tool = document.querySelector('.tool');
document.addEventListener('click', (event) => {
	if (event.target.closest('.tool')) {
		const on = tool.getAttribute('aria-pressed') === 'false';
		tool.setAttribute('aria-pressed', String(on));
		dock.innerHTML = on ? panel : '';
		return;
	}
	const opt = event.target.closest('.opt');
	if (opt) dock.querySelector('.current').innerHTML = icons[opt.dataset.v];
});
</script></body></html>`;

const click = (name: string) => ({ action: 'click' as const, target: { role: 'button', name, nth: 0 } });
const STATES: DeclaredState[] = [{ name: 'chosen-icon', after: { role: 'button', name: 'Arrow', nth: 0 }, steps: [click('Bar')], variants: [{ key: 'dot', steps: [click('Dot')] }] }];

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
	app = await mkdtemp(join(tmpdir(), 'inside-variants-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inside-variants', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

// The page as written, without the old page's script (which holds every icon as a string).
const markup = () => out.split('<script').map((part, k) => (k === 0 ? part : part.slice(part.indexOf('</script>')))).join('');

test("each variant's change to one element of inserted markup is written there, not only the first state's", () => {
	assert.ok(!lines.some((l) => l.includes('it is written for the first')), lines.join('\n'));
	for (const icon of ['i-none', 'i-bar', 'i-dot']) assert.ok(markup().includes(`class="${icon}"`), `the ${icon} icon is in the panel as written:\n${out}\n${lines.join('\n')}`);
});

test("a declaration's variants share one state() holding the key of the one shown: one cell for the declaration, not one per variant", () => {
	const cells = [...out.matchAll(/let (ds\d+) = state\(/g)].map((m) => m[1]);
	assert.equal(cells.length, 1, out);
	assert.ok(markup().includes(`hidden={!(${cells[0]} === "dot")}`) || markup().includes(`(${cells[0]} === "dot")`), out);
});

test('the page with the shared cell compiles as Markless compiles it', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
