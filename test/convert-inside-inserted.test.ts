// A drawing editor's page: choosing a tool inserts its properties panel, which holds a colour picker whose popover is
// portaled into the editor, and a swatch whose choice adds a Fill row to the panel. Neither the picker nor the swatch is
// on the page as it loads; the site declares the swatch's state as continuing from the tool's choice.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .editor .pop { position: fixed }</style></head><body><main class="editor">
<div class="tools"><button aria-pressed="true">Pick</button><button aria-pressed="false">Box</button><button aria-pressed="false">Pen</button></div>
<div class="props"></div>
</main><script>
const panels = {
	Pick: '',
	Box: '<section class="panel"><h3>Background</h3><div class="swatches"><button type="button" class="swatch">Red</button></div><button type="button" class="picker" aria-haspopup="dialog" aria-expanded="false" aria-controls="pop-1" data-state="closed">Colour</button></section>',
	Pen: '<section class="panel"><h3>Ink</h3></section>',
};
const tools = [...document.querySelectorAll('.tools button')];
const props = document.querySelector('.props');
const close = () => {
	document.querySelector('.pop')?.remove();
	const picker = document.querySelector('.picker');
	picker?.setAttribute('aria-expanded', 'false');
	picker?.setAttribute('data-state', 'closed');
};
for (const t of tools) t.addEventListener('click', () => {
	for (const o of tools) o.setAttribute('aria-pressed', String(o === t));
	props.innerHTML = panels[t.textContent];
	props.querySelector('.swatch')?.addEventListener('click', () => {
		if (!props.querySelector('.fill-row')) props.querySelector('.panel').insertAdjacentHTML('beforeend', '<fieldset class="fill-row" style="display: flex"><legend>Fill</legend><button type="button">Hatch</button></fieldset>');
	});
	props.querySelector('.picker')?.addEventListener('click', (event) => {
		const picker = event.currentTarget;
		if (picker.getAttribute('aria-expanded') === 'true') return close();
		picker.setAttribute('aria-expanded', 'true');
		picker.setAttribute('data-state', 'open');
		document.querySelector('.editor').insertAdjacentHTML('beforeend', '<div class="pop"><div role="dialog" id="pop-1" data-state="open"><button type="button">Blue</button><button type="button">Green</button></div></div>');
	});
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'box-red', after: { role: 'button', name: 'Box', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Red', nth: 0 } }] }];

let server: Server;
let origin: string;
let app: string;
let page: string;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'inside-inserted-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inside-inserted', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test("the popover a control inside a tool's panel opens is captured with the tool chosen, written where it mounted and keyed by the mark on its control", () => {
	const props = /<div class="props">(.*?)<\/div>\s*<div class="pop"/s.exec(page)?.[1] ?? page;
	const key = /<button [^>]*class="picker"[^>]*data-mm-key="(mm-in-[\w]+)"/.exec(props)?.[1];
	assert.ok(key, `the picker in Box's panel names its layer: ${props}`);
	assert.match(props, /@if \(rg\d+ === 1\) \{ <><section class="panel">/, "the picker is in Box's arm");
	const layer = new RegExp(`<div class="pop" hidden data-mm-layer="${key}"><div role="dialog"[^>]*><button type="button">Blue</button>`).exec(page);
	assert.ok(layer, `the popover is in the editor, hidden until its part opens it: ${page}`);
	assert.ok(page.indexOf(layer[0]) > page.indexOf('<div class="props">') && page.indexOf(layer[0]) < page.indexOf('</main>'), 'written in the container it was portaled into');
	assert.equal(page.split('>Blue<').length, 2, 'the popover is written once');
});

test('the row a swatch inside the panel adds is written inside that panel, hidden but in the declared state that continues from the tool', () => {
	const v = /if \(name === "box-red"\) (ds\d+) = on;/.exec(page)?.[1];
	assert.ok(v, page);
	// The panel is an arm Markless rebuilds when the tool changes, which holds no branch of its own: the row is hidden by an attribute.
	assert.match(page, new RegExp(`<section class="panel">(?:(?!</section>).)*<button [^>]*class="picker"[^>]*>Colour</button>\\s*<fieldset class="fill-row" style="display: flex;" hidden=\\{!${v}\\} data-mm-shown-in=""><legend>Fill</legend><button type="button">Hatch</button></fieldset></section>`, 's'));
	assert.doesNotMatch(page, /data-mm-inside/, "the mark convert puts on inserted markup is not the page's");
	assert.equal(page.split('class="fill-row"').length, 2, 'the row is written once');
});

test('the page compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});

test('a declared state continues only from another declared state or a control', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'inside-inserted-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		const steps = STATES[0]!.steps;
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', after: 'b', steps }]));
		await assert.rejects(readDeclaredStates(dir), /not another declared state/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', steps }, { name: 'b', after: 'a', steps }, { name: 'c', after: 'b', steps }]));
		await assert.rejects(readDeclaredStates(dir), /continues from another state itself/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'a', after: { role: 'button' }, steps }]));
		await assert.rejects(readDeclaredStates(dir), /neither a state's name nor a control/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
		assert.deepEqual(await readDeclaredStates(dir), STATES);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a row a state hides by attribute stays hidden though the old page's own style gives it a display", async () => {
	const files = await readdir(join(app, 'public'), { recursive: true }).catch(() => [] as string[]);
	const css = (await Promise.all(files.filter((f) => f.endsWith('.css')).map((f) => readFile(join(app, 'public', f), 'utf8')))).join('\n');
	assert.match(css, /\[data-mm-shown-in\]\[hidden\][^{]*\{ display: none !important; \}/, css);
});
