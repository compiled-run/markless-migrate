// An editor whose Library button inserts a sidebar: its dock button sits in a wrapper whose pointerenter listener appends
// one tooltip to the body (made on the first hover, shown again on the next). No ARIA marks the wrapper.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .tip { position: fixed } .side { min-height: 200px }</style></head><body><main class="editor">
<button type="button" class="library">Library</button>
<div class="side"></div>
</main><script>
const tip = () => document.querySelector('.tip') ?? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'tip' }));
document.querySelector('.library').addEventListener('click', () => {
	const side = document.querySelector('.side');
	side.innerHTML = '<aside class="sidebar"><h2>Library</h2><div class="tip-wrap"><button type="button" class="dock">Dock</button></div><div class="row" style="width: 300px; height: 80px">Items</div></aside>';
	const wrap = side.querySelector('.tip-wrap');
	wrap.addEventListener('pointerenter', () => {
		const t = tip();
		t.textContent = 'Keep sidebar open';
		t.classList.add('tip--visible');
	});
	wrap.addEventListener('pointerleave', () => tip().classList.remove('tip--visible'));
	side.querySelector('.row').addEventListener('mouseover', (event) => {
		const row = event.currentTarget;
		row.classList.add('row--hot');
		if (!row.querySelector('.preview')) row.insertAdjacentHTML('beforeend', '<span class="preview">Preview</span>');
	});
});
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'library-open', steps: [{ action: 'click', target: { role: 'button', name: 'Library', nth: 0 } }] }];

let server: Server;
let app: string;
let page: string;
let written: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'inserted-hover-tips-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inserted-hover-tips', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const components: string[] = [];
	for (const entry of await readdir(join(app, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) components.push(await readFile(join(app, 'components', 'converted', entry), 'utf8'));
	written = [page, ...components].join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test("what an element of a state's inserted markup appends to the body when the pointer enters it is written as its layer, keyed by the element", () => {
	const key = /<div class="tip-wrap" data-mm-key="(mm-in-\w+)"/.exec(page)?.[1];
	assert.ok(key, `the wrapper in the sidebar names the layer its hover shows: ${page}\n${lines.join('\n')}`);
	assert.match(written, new RegExp(`<div class="tip tip--visible" hidden data-mm-layer="${key}"[^>]*>Keep sidebar open</div>`), written);
});

test('a hover that only changes the inserted markup itself is no layer', () => {
	assert.doesNotMatch(written, /<div class="row[^"]*" [^>]*data-mm-key=/, written);
	assert.doesNotMatch(written, /class="row row--hot"|<span class="preview">/, written);
});
