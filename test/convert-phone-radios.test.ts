// A radio group the desktop markup holds and the phone markup holds again: each copy is a group of its own.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { parseFragment } from 'parse5';
import { convert } from '../src/convert/index.ts';
import type { DeclaredState } from '../src/convert/declared-states.ts';
import { attr, walk, type Element } from '../src/convert/dom.ts';

const fills = (tag: string) => `<label><input type="radio" name="fill" value="solid" checked data-in="${tag}">Solid</label><label><input type="radio" name="fill" value="hatch" data-in="${tag}">Hatch</label>`;
const DESKTOP = `<nav class="bar">${fills('desktop')}</nav>`;
// The phone bar holds the group, a form holding it again (a group of the form's own), a menu whose popup holds it, and a button whose state inserts it.
const PHONE = `<div class="mobile-bar">${fills('copy')}<form class="phone-form">${fills('form')}</form><button type="button" class="phone-menu" aria-haspopup="menu" aria-expanded="false">Open menu</button><button type="button" class="more" data-open="false">More</button></div>`;

const html = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Draw</title><style>body { margin: 0 } .mobile-bar { display: flex; flex-wrap: wrap }</style></head><body>
<div id="app"><header id="top"></header><main><h1>Draw</h1></main></div><script>
const q = matchMedia('(max-width: 599px)');
const render = () => { document.getElementById('top').innerHTML = q.matches ? ${JSON.stringify(PHONE)} : ${JSON.stringify(DESKTOP)}; };
document.addEventListener('click', (event) => {
	const more = event.target.closest('.more');
	if (more && more.getAttribute('data-open') === 'false') {
		more.setAttribute('data-open', 'true');
		more.insertAdjacentHTML('afterend', '<div class="tools">' + ${JSON.stringify(fills('state'))} + '</div>');
	}
	const menu = event.target.closest('.phone-menu');
	if (menu) {
		const open = menu.getAttribute('aria-expanded') === 'true';
		menu.setAttribute('aria-expanded', String(!open));
		if (open) document.querySelector('.menu-popup')?.remove();
		else document.body.insertAdjacentHTML('beforeend', '<div role="menu" class="menu-popup">' + ${JSON.stringify(fills('layer'))} + '</div>');
	}
});
q.addEventListener('change', render);
render();
</script></body></html>`;

const STATES: DeclaredState[] = [{ name: 'more-open', viewport: 'mobile', steps: [{ action: 'click', target: { role: 'button', name: 'More', nth: 0 } }] }];

let server: Server;
let app: string;
let written: string;
let lines: string[];
before(async () => {
	server = createServer((req, res) => {
		const ok = new URL(req.url ?? '/', 'http://x').pathname === '/';
		res.writeHead(ok ? 200 : 404, { 'content-type': 'text/html' }).end(ok ? html : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', () => done()));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	app = await mkdtemp(join(tmpdir(), 'phone-radios-'));
	await mkdir(join(app, '.migrate'), { recursive: true });
	await mkdir(join(app, 'lib', 'site'), { recursive: true });
	await writeFile(join(app, 'lib', 'site', 'states.json'), JSON.stringify(STATES));
	await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
	await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'phone-radios', private: true, type: 'module', dependencies: {} }));
	await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
	lines = [];
	const report = await convert({ old: origin, app, only: ['/'], log: (line) => lines.push(line) });
	const files = [await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8')];
	for (const entry of await readdir(join(app, 'components', 'converted'), { recursive: true }).catch((): string[] => [])) if (entry.endsWith('.tsrx')) files.push(await readFile(join(app, 'components', 'converted', entry), 'utf8'));
	written = files.join('\n');
});
after(async () => {
	server.close();
	await rm(app, { recursive: true, force: true });
});

// The radios written, each with its group name, by the copy the fixture marked it as.
const radios = () => {
	const out = new Map<string, Set<string>>();
	for (const el of walk(parseFragment(written) as unknown as Element)) {
		const where = attr(el, 'data-in');
		if (el.tagName !== 'input' || !where) continue;
		(out.get(where) ?? out.set(where, new Set()).get(where)!).add(attr(el, 'name') ?? '');
	}
	return out;
};

test('the desktop radio group keeps its name, and each phone copy of it has a name of its own', () => {
	const names = radios();
	assert.deepEqual([...(names.get('desktop') ?? [])], ['fill'], written);
	for (const where of ['copy', 'layer', 'state']) {
		const own = [...(names.get(where) ?? [])];
		assert.equal(own.length, 1, `${where}: ${written}\n${lines.join('\n')}`);
		assert.notEqual(own[0], 'fill', `the ${where} copy is not in the desktop group: ${written}`);
	}
});

test("a group inside a form of the phone markup's own keeps its name: the form makes it a group of its own", () => {
	assert.deepEqual([...(radios().get('form') ?? [])], ['fill'], written);
});
