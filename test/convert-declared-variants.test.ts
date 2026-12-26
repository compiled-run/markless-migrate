// A board whose one context menu lists other items for what it opened on: a box, an arrow, a label, or the empty board.
// The site declares the shape menu once, with a variant per target; each variant's items are written in a state of its own,
// and the part shows one by naming it in `mmstate`. The converted page is compiled and its own handler and branches run.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';
import { attr, body, parseDocument, textContent, walk } from '../src/convert/dom.ts';
import { convert } from '../src/convert/index.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Board</title><style>body { margin: 0 } .board { position: relative; width: 600px; height: 400px } .shape { position: absolute; top: 40px; width: 100px; height: 60px } .context-menu { position: absolute }</style></head><body><main class="editor">
<div class="board" aria-label="Board"><div class="shape box" style="left: 40px">Box</div><div class="shape arrow" style="left: 240px">Arrow</div><button type="button" class="shape label" style="left: 440px">Label</button></div>
<div class="menu-host"></div>
</main><script>
const ITEMS = { box: ['Copy', 'Delete'], arrow: ['Copy', 'Edit arrow', 'Delete'], label: ['Copy', 'Copy as text', 'Delete'] };
const host = document.querySelector('.menu-host');
document.querySelector('.board').addEventListener('contextmenu', (event) => {
	event.preventDefault();
	const shape = event.target.closest('.shape');
	const items = shape ? ITEMS[[...shape.classList].find((c) => c in ITEMS)] : ['Paste', 'Select all'];
	host.innerHTML = '<div class="context-menu" role="menu" style="top: ' + event.clientY + 'px; left: ' + event.clientX + 'px">' + items.map((i) => '<button type="button" role="menuitem">' + i + '</button>').join('') + '</div>';
});
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'board-menu', steps: [{ action: 'rightclick', at: { x: 300, y: 300 } }] },
	{
		name: 'shape-menu',
		steps: [{ action: 'rightclick', at: { x: 90, y: 70 } }],
		variants: [
			{ key: 'arrow', steps: [{ action: 'rightclick', at: { x: 290, y: 70 } }] },
			{ key: 'label', steps: [{ action: 'rightclick', target: { role: 'button', name: 'Label', nth: 0 } }] },
		],
	},
];

type Graph = { read: (id: string) => unknown; write: (w: { graphNodeId: string; value: unknown }) => void; update: (u: { graphNodeId: string; update: (value: unknown) => unknown }) => void };
type Symbol = (context: { event?: unknown; graph: Graph; arm?: number }) => { arm: number; html: string } | undefined;

let server: Server;
let app: string;
let page: string;
let onMmstate: Symbol;
let branches: Symbol[];
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'declared-variants-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'declared-variants', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	const report = await convert({ old: origin, app, only: ['/'] });
	page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
	// The page as Markless compiles it: the mmstate handler and each branch's update, run as the browser runs them.
	const { compileTsrxModule, collectTsrxModuleDiagnostics } = await import('@markless/compiler');
	const compiled = await compileTsrxModule({ filename: 'pages/index.tsui', source: page, symbols: [] });
	assert.deepEqual(collectTsrxModuleDiagnostics(compiled).filter((d) => d.severity === 'error').map((d) => `${d.code}: ${d.message}`), []);
	// Each module is written into the app, which links the runtime the compiler emits imports of, so the helpers a branch imports resolve.
	let web = dirname(createRequire(import.meta.resolve('@markless/compiler')).resolve('@markless/web/fns/attribute-html'));
	while (JSON.parse(await readFile(join(web, 'package.json'), 'utf8').catch(() => '{}')).name !== '@markless/web') {
		assert.notEqual(dirname(web), web, 'the runtime the compiler imports has a package root');
		web = dirname(web);
	}
	await mkdir(join(app, 'node_modules', '@markless'), { recursive: true });
	await symlink(web, join(app, 'node_modules', '@markless', 'web'), 'dir');
	let written = 0;
	const load = async (source: string) => {
		const file = join(app, `module-${written++}.mjs`);
		await writeFile(file, source);
		return (await import(pathToFileURL(file).href)) as Record<string, unknown>;
	};
	const { marklessRenderData } = (await load(compiled.publicRenderModule.renderDataModuleSource)) as { marklessRenderData: { interactions: { eventName: string; symbolIds: string[] }[] } };
	const handler = marklessRenderData.interactions.find((i) => i.eventName === 'mmstate')!.symbolIds[0];
	const symbol = async (m: { symbolId: string; exportName: string; source: string }) => (await load(m.source))[m.exportName] as Symbol;
	const modules = compiled.symbolModules.modules;
	onMmstate = await symbol(modules.find((m) => m.symbolId === handler)!);
	branches = await Promise.all(modules.filter((m) => m.kind === 'branch-update').map(symbol));
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

/** The menu items each open menu shows once the part dispatches these mmstate events, in order, on a page loaded with every state off. */
function shown(...events: { name: string; on: boolean; variant?: string }[]): string[][] {
	const values = new Map<string, unknown>();
	const graph: Graph = {
		read: (id) => values.get(id) ?? false,
		write: (w) => void values.set(w.graphNodeId, w.value),
		update: (u) => void values.set(u.graphNodeId, u.update(values.get(u.graphNodeId) ?? false)),
	};
	for (const detail of events) onMmstate({ event: { detail }, graph });
	const html = branches.map((b) => b({ graph })?.html ?? '').join('');
	const menus = [...walk(body(parseDocument(html)))].filter((el) => attr(el, 'role') === 'menu');
	return menus.map((menu) => [...walk(menu)].filter((el) => attr(el, 'role') === 'menuitem').map((el) => textContent(el)));
}

test("each variant of a declared menu is written with the items its own capture showed, and the part's mmstate shows that one", () => {
	assert.deepEqual(shown(), [], 'no menu shows at load');
	assert.deepEqual(shown({ name: 'shape-menu', on: true }), [['Copy', 'Delete']], "the declaration's own steps are the variant shown without a key");
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'arrow' }), [['Copy', 'Edit arrow', 'Delete']]);
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'label' }), [['Copy', 'Copy as text', 'Delete']]);
	assert.deepEqual(shown({ name: 'board-menu', on: true }), [['Paste', 'Select all']], 'a state without variants is set by its name as before');
});

test('one variant shows at a time: showing another hides the one shown, and off hides whichever shows', () => {
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'arrow' }, { name: 'shape-menu', on: true, variant: 'label' }), [['Copy', 'Copy as text', 'Delete']]);
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'arrow' }, { name: 'shape-menu', on: true }), [['Copy', 'Delete']]);
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'arrow' }, { name: 'shape-menu', on: false, variant: 'arrow' }), []);
	assert.deepEqual(shown({ name: 'shape-menu', on: true, variant: 'nothing-captured' }), [], 'a key no variant has shows none');
});

test('variants are checked for shape when read, and each is a declared state a state can continue from', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'declared-variants-read-'));
	const write = (states: unknown) => writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify(states));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await write(STATES);
		assert.deepEqual(
			(await readDeclaredStates(dir)).map((s) => [s.name, s.variant]),
			[
				['board-menu', undefined],
				['shape-menu', { of: 'shape-menu' }],
				['shape-menu:arrow', { of: 'shape-menu', key: 'arrow' }],
				['shape-menu:label', { of: 'shape-menu', key: 'label' }],
			],
		);
		const steps = STATES[0]!.steps;
		await write([{ name: 'm', steps, variants: [] }]);
		await assert.rejects(readDeclaredStates(dir), /variants that are not a list/);
		await write([{ name: 'm', steps, variants: [{ steps }] }]);
		await assert.rejects(readDeclaredStates(dir), /a variant with no key/);
		await write([{ name: 'm', steps, variants: [{ key: 'a', steps }, { key: 'a', steps }] }]);
		await assert.rejects(readDeclaredStates(dir), /the variant "a" twice/);
		await write([{ name: 'm', steps, variants: [{ key: 'a', steps: [] }] }]);
		await assert.rejects(readDeclaredStates(dir), /"m:a" has no steps/);
		await write([{ name: 'm', steps, variants: [{ key: 'a', steps }] }, { name: 'm:a', steps }]);
		await assert.rejects(readDeclaredStates(dir), /"m:a" is declared twice/);
		await write([{ name: 'm', steps, variant: { of: 'x' } }]);
		await assert.rejects(readDeclaredStates(dir), /which convert sets/);
		await write([{ name: 'm', steps, variants: [{ key: 'a', steps }] }, { name: 'sub', after: 'm:a', steps }]);
		assert.equal((await readDeclaredStates(dir)).find((s) => s.name === 'sub')?.after, 'm:a');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
