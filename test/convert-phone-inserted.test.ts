// A phone toolbar whose tools insert a properties panel above it: the panel's popover trigger is captured in every copy convert writes.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { parseFragment } from 'parse5';
import { convert } from '../src/convert/index.ts';
import { elementChildren, type Element } from '../src/convert/dom.ts';
import { bindParts, useResolver } from '../src/convert/parts.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';

const DESKTOP = '<nav class="bar"><button type="button" class="pen" aria-pressed="false">Pen</button></nav>';
const PHONE = '<div class="mobile-bar"><div class="slot" id="Rect-props"></div><div class="slot" id="Text-props"></div><div class="tools"><button type="button" class="tool" data-tool="Rect" aria-pressed="false">Rect</button><button type="button" class="tool" data-tool="Text" aria-pressed="false">Text</button></div></div>';

// The toolbar lies over the lower half of the panel's trigger, so a press at its centre lands on the toolbar.
const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Draw</title><style>body { margin: 0 } .mobile-bar { position: fixed; bottom: 0; left: 0; right: 0 } .tools { display: flex; position: relative; z-index: 1; height: 50px; background: #eee } .props { margin-bottom: -30px } .stroke { height: 40px }</style></head><body>
<div id="app"><header id="top"></header><main><h1>Draw</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => { document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)}; };
document.addEventListener('click', (event) => {
	const t = event.target.closest('.tool');
	if (t) {
		const on = t.getAttribute('aria-pressed') === 'false';
		t.setAttribute('aria-pressed', String(on));
		document.getElementById(t.dataset.tool + '-props').innerHTML = on ? '<div class="props"><h2>' + t.dataset.tool + '</h2><button type="button" class="stroke" aria-haspopup="dialog" aria-expanded="false">Stroke</button></div>' : '';
	}
	const s = event.target.closest('.stroke');
	if (s && s.getAttribute('aria-expanded') === 'false') {
		s.setAttribute('aria-expanded', 'true');
		document.body.insertAdjacentHTML('beforeend', '<div role="dialog" class="stroke-pop"><span>Thin</span></div>');
	}
});
q.addEventListener('change', render);
render();
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'phone-rect', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'Rect', nth: 0 } }] }];

let server: Server;
let app: string;
let out: string;
let written: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
		res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'phone-inserted-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'phone-inserted', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const components: string[] = [];
	for (const entry of await readdir(join(app, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) components.push(await readFile(join(app, 'components', 'converted', entry), 'utf8'));
	written = [out, ...components].join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

const strokes = () => [...out.matchAll(/<h2>(\w+)<\/h2><button[^>]*class="stroke"[^>]*>/g)].map(([tag, tool]) => ({ tool: tool!, key: /data-mm-key="([^"]+)"/.exec(tag)?.[1] }));

test('a trigger in a phone state whose centre lies under the toolbar is pressed where it shows, and every copy opens its own layer', () => {
	assert.ok(!lines.some((l) => l.includes('could not click')), lines.join('\n'));
	const rect = strokes().filter((s) => s.tool === 'Rect');
	assert.ok(rect.length, out);
	for (const s of rect) {
		assert.ok(s.key, `every copy of the Rect panel names the layer its trigger opens: ${out}\n${lines.join('\n')}`);
		assert.match(written, new RegExp(`<div role="dialog" class="stroke-pop" hidden data-mm-layer=${JSON.stringify(s.key)} data-mm-viewport="mobile">`), written);
	}
});

test("a trigger in what a phone toggle's choice inserts is used with that choice made at the phone's width", () => {
	const text = strokes().filter((s) => s.tool === 'Text');
	assert.ok(text.length, `the Text tool's panel is written: ${out}`);
	for (const s of text) {
		assert.ok(s.key, `${out}\n${lines.join('\n')}`);
		assert.match(written, new RegExp(`<div role="dialog" class="stroke-pop" hidden data-mm-layer=${JSON.stringify(s.key)} data-mm-viewport="mobile">`), written);
	}
});

test('a library trigger in inserted markup is named as the part only with the key of a layer convert captured', () => {
	useResolver({ name: 'test', candidates: () => [], libraries: () => new Map(), prop: () => undefined, renders: (library, name) => library === 'radix-ui' && name === 'Popover.Trigger' });
	const trigger = (attrs: string) => elementChildren(parseFragment(`<button type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed" aria-controls="radix-:r1:"${attrs}>Stroke</button>`) as unknown as Element)[0]!;
	assert.equal(bindParts(trigger(''), new Set(), true), undefined);
	assert.deepEqual(bindParts(trigger(' data-mm-key="mm-in-1"'), new Set(), true)?.extra, ['data-mm-part="popover-trigger"']);
	assert.deepEqual(bindParts(trigger(''), new Set())?.extra, ['data-mm-part="popover-trigger"'], "the page's own trigger opens the content its aria-controls names");
});
