// A drawing editor's page: choosing a tool inserts its properties panel. The panel's Ends picker opens its popover inside
// the panel itself, where only rules scoped to the editor style it; its Colour picker's popover is portaled into the
// editor, and choosing a palette colour there swaps the popover's "no shades" placeholder for a row of shades and adds a
// Fill row to the panel, as the panel's own Red swatch does. The Ends popover's library puts a pair of focus guards at the
// body's edges while it is open, as Radix's useFocusGuards does.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { convert } from '../src/convert/index.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title><style>body { margin: 0 } .editor { position: relative; height: 300px } .editor .ends-pop { display: flex } .editor .ends-pop button { color: rgb(200, 0, 0) } .editor .ends-art { display: block; width: 8px; height: 8px; background: url(/art.png) } .editor .pop { position: fixed }</style></head><body><main class="editor theme-light" id="editor" tabindex="0">
<div class="tools"><button aria-pressed="true">Pick</button><button aria-pressed="false">Box</button><button aria-pressed="false">Pen</button></div>
<div class="props"></div>
</main><script>
const panels = {
	Pick: '',
	Box: '<section class="panel" aria-label="Box"><div class="ends"><button type="button" class="ends-trigger" aria-haspopup="dialog" aria-expanded="false" aria-controls="ends-1" data-state="closed">Ends</button></div><button type="button" class="picker" aria-haspopup="dialog" aria-expanded="false" aria-controls="pop-1" data-state="closed">Colour</button><button type="button" class="red">Red</button></section>',
	Pen: '<section class="panel"><h3>Ink</h3></section>',
};
const tools = [...document.querySelectorAll('.tools button')];
const props = document.querySelector('.props');
const guard = () => {
	const span = document.createElement('span');
	span.setAttribute('data-radix-focus-guard', '');
	span.tabIndex = 0;
	span.style.cssText = 'outline: none; opacity: 0; position: fixed; pointer-events: none;';
	return span;
};
const closeAll = () => {
	for (const el of document.querySelectorAll('.pop, .ends-pop, [data-radix-focus-guard]')) el.remove();
	for (const t of document.querySelectorAll('[aria-haspopup="dialog"]')) {
		t.setAttribute('aria-expanded', 'false');
		t.setAttribute('data-state', 'closed');
	}
};
const fill = () => props.querySelector('.fill-row') || props.querySelector('.panel').insertAdjacentHTML('beforeend', '<fieldset class="fill-row"><legend>Fill</legend></fieldset>');
const toggle = (trigger, open) => {
	if (trigger.getAttribute('aria-expanded') === 'true') return closeAll();
	trigger.setAttribute('aria-expanded', 'true');
	trigger.setAttribute('data-state', 'open');
	open();
};
for (const t of tools) t.addEventListener('click', () => {
	for (const o of tools) o.setAttribute('aria-pressed', String(o === t));
	props.innerHTML = panels[t.textContent];
	props.querySelector('.red')?.addEventListener('click', fill);
	props.querySelector('.ends-trigger')?.addEventListener('click', (event) => toggle(event.currentTarget, () => {
		props.querySelector('.ends').insertAdjacentHTML('beforeend', '<div class="ends-pop" style="position: fixed; left: 0; top: 0"><div role="dialog" id="ends-1" data-state="open"><span class="ends-art"></span><button type="button">Arrow</button><button type="button">Dot</button></div></div>');
		document.body.prepend(guard());
		document.body.append(guard());
	}));
	props.querySelector('.picker')?.addEventListener('click', (event) => toggle(event.currentTarget, () => {
		document.querySelector('.editor').insertAdjacentHTML('beforeend', '<div class="pop"><div role="dialog" id="pop-1" data-state="open"><button type="button" class="swatch">Blue</button><div class="shades"><span class="no-shades">No shades</span></div></div></div>');
		document.querySelector('.pop .swatch').addEventListener('click', () => {
			document.querySelector('.pop .shades').innerHTML = '<button type="button" class="shade">Blue 1</button><button type="button" class="shade">Blue 2</button>';
			fill();
		});
	}));
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && closeAll());
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'box-red', after: { role: 'button', name: 'Box', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Red', nth: 0 } }] }, { name: 'box-blue', after: { role: 'button', name: 'Box', nth: 0 }, open: { role: 'button', name: 'Colour', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Blue', nth: 0 } }] }];

let server: Server;
let origin: string;
let app: string;
let page: string;
let layers: string[];
let lines: string[];
let seconds: number;
let css: string;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'inserted-popovers-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'inserted-popovers', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	lines = [];
	const started = performance.now();
	const report = await convert({ old: origin, app, only: ['/'], log: (line: string) => void lines.push(line) });
	seconds = (performance.now() - started) / 1000;
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	const dir = join(app, 'components', 'converted', 'layers');
	layers = await Promise.all((await readdir(dir).catch(() => [] as string[])).map((f) => readFile(join(dir, f), 'utf8')));
	const sheets = (await readdir(join(app, 'public'), { recursive: true }).catch(() => [] as string[])).filter((f) => f.endsWith('.css'));
	css = (await Promise.all(sheets.map((f) => readFile(join(app, 'public', f), 'utf8')))).join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

/** The Box panel as the page writes it in its arm: from its section to the section's end. */
const boxPanel = () => {
	const at = page.indexOf('<section aria-label="Box" class="panel"');
	return at < 0 ? '' : page.slice(at, page.indexOf('</section>', at) + '</section>'.length);
};

test('a popover that mounted inside the panel a tool inserted is written in place inside that panel, hidden until its trigger opens it', () => {
	const panel = boxPanel();
	const written = /<div class="ends"><button [^>]*class="ends-trigger"[^>]*data-mm-key="(mm-in-\w+)"[^>]*>Ends<\/button><div class="ends-pop"[^>]* hidden data-mm-layer="(mm-in-\w+)"/.exec(panel);
	assert.ok(written, `the Ends popover is in the panel's own row, after its trigger: ${panel || page}`);
	assert.equal(written[1], written[2], 'the trigger names the layer');
	assert.ok(!layers.some((l) => l.includes('>Arrow<')), 'no body layer holds it');
	assert.ok(!page.includes('data-mm-ancestor') && !layers.some((l) => l.includes('data-mm-ancestor')), 'no copies of the elements it mounted under');
	assert.equal(page.split('>Arrow<').length, 2, 'the popover is written once');
});

test("the focus guards a popover's library put at the body's edges are written at the page's own edges, hidden, once, named with the layer whose opening shows them", () => {
	const key = /class="ends-trigger"[^>]*data-mm-key="(mm-in-\w+)"/.exec(boxPanel())?.[1];
	assert.ok(key, page);
	const guards = [...page.matchAll(/<span [^>]*data-mm-guards-for="([^"]+)"[^>]*><\/span>/g)];
	assert.equal(guards.length, 2, page);
	for (const g of guards) {
		assert.ok(g[1]!.split(' ').includes(key), g[0]);
		assert.match(g[0], / hidden[ =>]/, g[0]);
		assert.doesNotMatch(g[0], /data-radix-focus-guard/, "without Radix's own mark, which the Dialog port's engine moves and removes");
	}
	const [first, last] = [page.indexOf(guards[0]![0]), page.lastIndexOf(guards[1]![0])];
	assert.ok(first > page.indexOf('<main class="editor') && first < page.indexOf('<div class="tools">'), "one first in the page's own markup");
	assert.ok(last > page.indexOf('<div class="props">') && last < page.indexOf('</main>'), "one after the page's own markup");
});

test("an open layer written in place sits in the panel's own region, which the page has once", { timeout: 60_000 }, async () => {
	const browser = await chromium.launch();
	try {
		const p = await browser.newPage();
		await p.setContent(`<!doctype html><style>${css}</style><body><main class="editor">${boxPanel()}</main></body>`);
		const session = await p.context().newCDPSession(p);
		const tree = async () => {
			const { nodes } = (await session.send('Accessibility.getFullAXTree')) as { nodes: { nodeId: string; parentId?: string; ignored?: boolean; role?: { value?: string }; name?: { value?: string } }[] };
			const byId = new Map(nodes.map((n) => [n.nodeId, n]));
			const label = (n: (typeof nodes)[number]) => `${n.role?.value} "${n.name?.value ?? ''}"`;
			const landmarks = nodes.filter((n) => !n.ignored && /^(main|region)$/.test(n.role?.value ?? '')).map(label);
			const dialog = nodes.find((n) => !n.ignored && n.role?.value === 'dialog');
			const holders: string[] = [];
			for (let n = dialog && byId.get(dialog.parentId ?? ''); n; n = byId.get(n.parentId ?? '')) if (!n.ignored && /^(main|region)$/.test(n.role?.value ?? '')) holders.push(label(n));
			return { landmarks, holders };
		};
		assert.deepEqual((await tree()).landmarks, ['main ""', 'region "Box"'], 'closed');
		await p.evaluate(() => ((document.querySelector('[data-mm-layer]') as HTMLElement).hidden = false));
		const open = await tree();
		assert.deepEqual(open.landmarks, ['main ""', 'region "Box"'], 'open, no region is added');
		assert.deepEqual(open.holders, ['region "Box"', 'main ""'], 'open, the popover is in the panel region inside main, as on the old page');
	} finally {
		await browser.close();
	}
});

test("a closed layer written in place stays hidden though the page's rules set its display, and nothing in it is fetched until it opens", { timeout: 60_000 }, async () => {
	const browser = await chromium.launch();
	try {
		const p = await browser.newPage();
		const requested: string[] = [];
		await p.route('http://layer.test/**', (route) => {
			const path = new URL(route.request().url()).pathname;
			if (path !== '/') requested.push(path);
			return route.fulfill(path === '/' ? { contentType: 'text/html', body: `<!doctype html><style>${css}</style><body><main class="editor">${boxPanel()}</main></body>` } : { status: 404, body: '' });
		});
		await p.goto('http://layer.test/');
		const display = () => p.evaluate(() => getComputedStyle(document.querySelector('[data-mm-layer]')!).display);
		assert.equal(await display(), 'none', 'closed');
		assert.ok(!requested.includes('/art.png'), requested.join(', '));
		const art = p.waitForRequest('http://layer.test/art.png');
		await p.evaluate(() => ((document.querySelector('[data-mm-layer]') as HTMLElement).hidden = false));
		assert.equal(await display(), 'flex', "open, the page's rule applies");
		await art;
	} finally {
		await browser.close();
	}
});

test("a declared state that opens the Colour popover from the tool's panel writes the shade row the palette colour shows inside that popover, bound to the state", () => {
	const v = /if \(name === "box-blue"\) (ds\d+) = on;/.exec(page)?.[1];
	assert.ok(v, page);
	assert.match(page, new RegExp(`<div class="shades"><span class="no-shades" hidden=\\{${v}\\} data-mm-shown-in="">No shades</span><button class="shade" type="button" hidden=\\{!${v}\\} data-mm-shown-in="">Blue 1</button><button class="shade" type="button" hidden=\\{!${v}\\} data-mm-shown-in="">Blue 2</button></div>`), page);
	assert.doesNotMatch(page, /data-mm-inside/, "the mark convert puts on the popover is not the page's");
	assert.equal(page.split('>Blue 1<').length, 2, 'the shades are written once');
	const red = /if \(name === "box-red"\) (ds\d+) = on;/.exec(page)?.[1];
	assert.match(page, new RegExp(`<fieldset class="fill-row" hidden=\\{!${red}\\} data-mm-shown-in="">`), 'the Fill row both states add is written for the one declared first');
	assert.equal(page.split('class="fill-row"').length, 2, 'the Fill row is written once');
	assert.ok(lines.some((l) => l.includes('changed by "box-red" and "box-blue"; it is written for the first')), lines.join('\n'));
	assert.ok(seconds < 120, `convert took ${seconds.toFixed(1)} s`);
});

test('the page compiles', async () => {
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	for (const [filename, source] of [['pages/index.tsrx', page], ...layers.map((l, i) => [`components/converted/layers/layer-${i}.tsrx`, l])] as const) {
		const result = await compileTsrxModule({ filename, source, symbols: [] });
		assert.deepEqual(collectTsrxModuleDiagnostics(result).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), [], filename);
	}
});

test('a declared state opens only a control found by role, name and occurrence', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'inserted-popovers-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ ...STATES[0], open: { role: 'button', name: 'Colour' } }]));
		await assert.rejects(readDeclaredStates(dir), /opens something that is not a control/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
		assert.deepEqual(await readDeclaredStates(dir), STATES);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
