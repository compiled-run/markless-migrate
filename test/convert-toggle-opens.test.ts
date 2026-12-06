// A phone toolbar's mode button whose one tap chooses the mode and opens its popover: the choice and the open popover are
// two states, so the popover closes (a second tap, or a part on an outside tap or Escape) while the mode stays chosen,
// and the page as loaded paints no popover.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import ts from 'typescript';
import { convert } from '../src/convert/index.ts';

const DESKTOP = '<nav class="bar"><span class="brand">Sketch</span></nav>';
const PHONE = '<div class="phone"><div class="stage"><p class="welcome">Tap to start</p></div><div class="mobile-bar"><button type="button" class="mode" aria-pressed="true">Select</button><button type="button" class="mode" aria-pressed="false">Draw</button></div></div>';

const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Sketch</title></head><body>
<div id="app"><header id="top"></header><main><h1>Sketch</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const POP = { Select: '<div class="pop"><button type="button">Box</button><button type="button">Lasso</button></div>', Draw: '<div class="pop"><button type="button">Pen</button><button type="button">Marker</button></div>' };
let mode = 'Select';
let open = false;
const paint = () => {
	for (const b of document.querySelectorAll('.mode')) b.setAttribute('aria-pressed', String(b.textContent === mode));
	const stage = document.querySelector('.stage');
	if (mode === 'Select' && !stage.firstElementChild) stage.innerHTML = '<p class="welcome">Tap to start</p>';
	if (mode !== 'Select') stage.innerHTML = '';
	document.querySelector('.mobile-bar .pop')?.remove();
	if (open) document.querySelector('.mobile-bar').insertAdjacentHTML('beforeend', POP[mode]);
};
const render = () => {
	mode = 'Select';
	open = false;
	document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)};
};
// One tap on a mode chooses it and opens its popover; a tap on the chosen mode opens or closes its popover.
document.addEventListener('click', (event) => {
	const b = event.target.closest('.mode');
	if (!b) return;
	if (b.textContent === mode) open = !open;
	else {
		mode = b.textContent;
		open = true;
	}
	paint();
});
// An outside tap or Escape closes the popover; the mode stays chosen.
document.addEventListener('pointerdown', (event) => {
	if (open && !event.target.closest('.mode, .pop')) {
		open = false;
		paint();
	}
});
document.addEventListener('keydown', (event) => {
	if (open && event.key === 'Escape') {
		open = false;
		paint();
	}
});
q.addEventListener('change', render);
render();
</script></body></html>`;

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
	app = await mkdtemp(join(tmpdir(), 'toggle-opens-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'toggle-opens', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	out = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

/** The page's states and, run on them, what a button's handlers do and what a condition of the page reads. */
function model() {
	const vars = new Map([...out.matchAll(/let (\w+) = state\(([^)]*)\);/g)].map(([, name, init]) => [name!, init!]));
	const names = [...vars.keys()];
	const values: Record<string, unknown> = Object.fromEntries(names.map((n) => [n, JSON.parse(vars.get(n)!)]));
	const js = (source: string) => ts.transpile(source, { target: ts.ScriptTarget.ES2022 });
	const run = (body: string, event?: unknown) => {
		const next = new Function(...names, 'event', `${js(body)}\nreturn { ${names.join(', ')} };`)(...names.map((n) => values[n]), event) as Record<string, unknown>;
		Object.assign(values, next);
	};
	const holds = (condition: string) => Boolean(new Function(...names, `${js(`const held = (${condition});`)}\nreturn held;`)(...names.map((n) => values[n])));
	const button = (label: string) => {
		const tag = new RegExp(`<button [^>]*>(?:(?!</button>).)*>${label}</button>`).exec(out)?.[0];
		assert.ok(tag, `the ${label} button: ${out}`);
		const handler = (name: string) => new RegExp(`${name}=\\{\\(event\\) => \\{ (.*?) \\}\\}`).exec(tag)?.[1] ?? new RegExp(`${name}=\\{\\(\\) => \\{ (.*?) \\}\\}`).exec(tag)?.[1];
		const pressed = /aria-pressed=\{(.*?) \? "true" : "false"\}/.exec(tag)?.[1];
		assert.ok(pressed, tag);
		return {
			tap: () => run(handler('onClick')!),
			closed: () => {
				const body = handler('onMmopened');
				assert.ok(body, `a part can close what the ${label} button opened: ${tag}`);
				run(body, { detail: false });
			},
			pressed: () => holds(pressed),
		};
	};
	const shown = (cls: string, text: string) => {
		const condition = new RegExp(`@if \\(([^{]+)\\) \\{ <><div class="${cls}"><button type="button">${text}</button>`).exec(out)?.[1];
		assert.ok(condition, `the ${text} popover: ${out}\n${lines.join('\n')}`);
		return holds(condition);
	};
	const welcome = () => {
		const condition = /@if \(([^{]+)\) \{ <><p class="welcome">/.exec(out)?.[1];
		assert.ok(condition, `the welcome text: ${out}`);
		return holds(condition);
	};
	return { button, shown, welcome };
}

test('a tap that chooses a mode and opens its popover is two states: the popover closes while the mode stays chosen', () => {
	const { button, shown, welcome } = model();
	const select = button('Select');
	const draw = button('Draw');
	assert.ok(select.pressed() && welcome(), 'Select is chosen at load, its welcome text shown');
	assert.ok(!shown('pop', 'Box') && !shown('pop', 'Pen'), 'the page as loaded paints no popover');
	draw.tap();
	assert.ok(draw.pressed() && !select.pressed() && !welcome(), 'Draw is chosen');
	assert.ok(shown('pop', 'Pen') && !shown('pop', 'Box'), 'its tap opened its popover');
	draw.tap();
	assert.ok(draw.pressed() && !shown('pop', 'Pen'), 'a second tap closes the popover, Draw stays chosen');
	draw.tap();
	assert.ok(shown('pop', 'Pen'), 'and a third opens it again');
	draw.closed();
	assert.ok(draw.pressed() && !shown('pop', 'Pen'), 'a part closes it (an outside tap, Escape) and Draw stays chosen');
	select.tap();
	assert.ok(select.pressed() && welcome() && shown('pop', 'Box'), 'Select chosen again opens its popover, and its welcome text reads only the choice');
	select.closed();
	assert.ok(select.pressed() && welcome() && !shown('pop', 'Box'), 'with its popover closed, Select is chosen as at load');
});

test('the page with a choice and its popover in two states compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const result = await compileTsrxModule({ filename: 'pages/index.tsrx', source: out, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
});
