// A drawing editor only the phone layout shows: its Box tool inserts a panel whose Colour popover, portaled into the editor,
// swaps a placeholder for a row of shades when a palette colour is chosen, and whose Red swatch adds a Fill row. States
// declared at the phone's viewport continue from the tool or from another phone state and open that popover first.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { readDeclaredStates, type DeclaredState } from '../src/convert/declared-states.ts';

const EDITOR = '<div class="editor"><div class="props"></div><div class="tools"><button type="button" class="tool" aria-pressed="false">Box</button></div></div>';
const PANEL = '<section class="panel"><button type="button" class="picker" aria-haspopup="dialog" aria-expanded="false" data-state="closed">Colour</button><button type="button" class="red">Red</button></section>';

const PAGE = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Editor</title><style>body { margin: 0 }</style></head><body>
<div id="app"><header id="top"></header><main><h1>Editor</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => { document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(EDITOR)} : '<nav class="bar"><a href="/">Home</a></nav>'; };
document.addEventListener('click', (event) => {
	const props = document.querySelector('.props');
	const tool = event.target.closest('.tool');
	if (tool) {
		const on = tool.getAttribute('aria-pressed') === 'false';
		tool.setAttribute('aria-pressed', String(on));
		props.innerHTML = on ? ${JSON.stringify(PANEL)} : '';
	}
	if (event.target.closest('.red') && !props.querySelector('.fill-row')) props.querySelector('.panel').insertAdjacentHTML('beforeend', '<fieldset class="fill-row"><legend>Fill</legend></fieldset>');
	const picker = event.target.closest('.picker');
	if (picker && picker.getAttribute('aria-expanded') === 'false') {
		picker.setAttribute('aria-expanded', 'true');
		picker.setAttribute('data-state', 'open');
		document.querySelector('.editor').insertAdjacentHTML('beforeend', '<div class="pop"><div role="dialog" data-state="open"><button type="button" class="swatch">Blue</button><div class="shades"><span class="no-shades">No shades</span></div></div></div>');
	}
	if (event.target.closest('.swatch')) document.querySelector('.pop .shades').innerHTML = '<button type="button" class="shade">Blue 1</button><button type="button" class="shade">Blue 2</button>';
});
q.addEventListener('change', render);
render();
</script></body></html>`;

const STATES: DeclaredState[] = [
	{ name: 'phone-box', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'Box', nth: 0 } }] },
	{ name: 'phone-red', viewport: 'mobile', after: { role: 'button', name: 'Box', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Red', nth: 0 } }] },
	{ name: 'phone-blue', viewport: 'mobile', after: 'phone-box', open: { role: 'button', name: 'Colour', nth: 0 }, steps: [{ action: 'click', target: { role: 'button', name: 'Blue', nth: 0 } }] },
];

let server: Server;
let app: string;
let page: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'phone-continuing-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'phone-continuing', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line: string) => void lines.push(line) });
	const files = [await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8')];
	for (const entry of await readdir(join(app, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) files.push(await readFile(join(app, 'components', 'converted', entry), 'utf8'));
	page = files.join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

test('a phone state that continues from another and opens a popover writes the row the popover shows then, bound to the state', () => {
	const v = /if \(name === "phone-blue"\) (ds\d+) = on;/.exec(page)?.[1];
	assert.ok(v, `${page}\n${lines.join('\n')}`);
	assert.match(page, new RegExp(`<div class="shades"><span class="no-shades" hidden=\\{${v}\\} data-mm-shown-in="">No shades</span><button class="shade" type="button" hidden=\\{!${v}\\} data-mm-shown-in="">Blue 1</button><button class="shade" type="button" hidden=\\{!${v}\\} data-mm-shown-in="">Blue 2</button></div>`), `${page}\n${lines.join('\n')}`);
});

test('a phone state that continues from a phone control writes the row it adds inside the panel that control inserted', () => {
	const v = /if \(name === "phone-red"\) (ds\d+) = on;/.exec(page)?.[1];
	assert.ok(v, `${page}\n${lines.join('\n')}`);
	assert.match(page, new RegExp(`<fieldset class="fill-row" hidden=\\{!${v}\\} data-mm-shown-in=""><legend>Fill</legend></fieldset>`), `${page}\n${lines.join('\n')}`);
});

test('a phone state continues only from a state replayed at its own viewport', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'phone-continuing-read-'));
	try {
		await mkdir(join(dir, 'lib', 'site'), { recursive: true });
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify([{ name: 'desk', steps: STATES[0]!.steps }, { ...STATES[2]!, after: 'desk' }]));
		await assert.rejects(readDeclaredStates(dir), /viewport/);
		await writeFile(join(dir, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
		assert.equal((await readDeclaredStates(dir)).length, 3);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
