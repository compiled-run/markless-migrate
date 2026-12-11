// A Radix-style menu mounted where its trigger is (not portaled) holds a sub-trigger that mounts its submenu inside the
// menu, and a popover trigger whose popover mounts in the app's container; Radix puts its focus guards at the start and
// end of the body when the menu opens, and puts the first back at the start each time another layer opens.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';

const PAGE = `<!doctype html><html lang="en"><head><title>Editor</title></head><body><div id="root"><div class="app" id="app"><div class="bar">
<button type="button" id="radix-m" aria-haspopup="menu" aria-expanded="false" data-state="closed" class="menu-trigger">Menu</button>
</div><main class="canvas">Canvas</main></div></div><script>
const wrapper = (html) => Object.assign(document.createElement('div'), { innerHTML: html }).firstElementChild;
const popper = (inner) => wrapper('<div data-radix-popper-content-wrapper="" style="position: fixed; left: 0px; top: 0px; transform: translate(10px, 40px)">' + inner + '</div>');
const guards = () => {
	const [first, last] = document.querySelectorAll('[data-radix-focus-guard]');
	const make = () => Object.assign(document.createElement('span'), { tabIndex: 0 });
	const start = first ?? make();
	const end = last ?? make();
	start.setAttribute('data-radix-focus-guard', '');
	end.setAttribute('data-radix-focus-guard', '');
	document.body.insertAdjacentElement('afterbegin', start);
	document.body.insertAdjacentElement('beforeend', end);
};
const close = () => {
	for (const w of document.querySelectorAll('[data-radix-popper-content-wrapper]')) w.remove();
	for (const g of document.querySelectorAll('[data-radix-focus-guard]')) g.remove();
	for (const t of document.querySelectorAll('[aria-expanded="true"]')) { t.setAttribute('aria-expanded', 'false'); t.setAttribute('data-state', 'closed'); }
};
const open = (trigger, place) => {
	guards();
	trigger.setAttribute('aria-expanded', 'true');
	trigger.setAttribute('data-state', 'open');
	place();
};
const openMenu = (t) => open(t, () => t.after(popper('<div role="menu" id="radix-mc" data-radix-menu-content="" data-state="open" tabindex="-1"><div class="list">'
	+ '<div role="menuitem" id="radix-s" aria-haspopup="menu" aria-expanded="false" data-state="closed" aria-controls="radix-sc" tabindex="-1">Preferences</div>'
	+ '<button type="button" id="radix-pt" aria-haspopup="dialog" aria-expanded="false" aria-controls="radix-pc" data-state="closed">Background</button>'
	+ '</div></div>')));
const openSub = (t) => t.getAttribute('aria-expanded') === 'false' && open(t, () => t.after(popper('<div role="menu" id="radix-sc" data-radix-menu-content="" data-state="open" tabindex="-1"><div role="menuitem" tabindex="-1">Dark mode</div></div>')));
const openPopover = (t) => open(t, () => document.getElementById('app').append(popper('<div role="dialog" id="radix-pc" data-state="open" tabindex="-1"><p>Swatches</p></div>')));
document.addEventListener('click', (event) => {
	const menu = event.target.closest('#radix-m');
	if (menu) return menu.getAttribute('aria-expanded') === 'true' ? close() : openMenu(menu);
	const sub = event.target.closest('#radix-s');
	if (sub) return openSub(sub);
	const pop = event.target.closest('#radix-pt');
	if (pop) openPopover(pop);
});
document.addEventListener('pointerover', (event) => {
	const sub = event.target.closest && event.target.closest('#radix-s');
	if (sub) openSub(sub);
});
document.addEventListener('keydown', (event) => event.key === 'Escape' && close());
</script></body></html>`;

let server: Server;
let origin: string;
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/html' }).end(path === '/' ? PAGE : '<!doctype html><title>Not found</title><body><main><h1>Not found</h1></main></body>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test("a submenu opened from inside a menu written in place is written where it mounted; a popover that mounted in the app's container is served, mounted inside a copy of that container", async () => {
	const app = await mkdtemp(join(tmpdir(), 'nested-layer-reveals-'));
	try {
		await mkdir(join(app, '.migrate'), { recursive: true });
		await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: [{ route: '/', status: 200 }] }));
		await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'nested-layer-reveals', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		const report = await convert({ old: origin, app, only: ['/'] });
		const page = await readFile(join(app, report.routes.find((r) => r.route === '/')!.page), 'utf8');
		const dir = join(app, 'components', 'converted', 'layers');
		const layers = await Promise.all((await readdir(dir).catch(() => [])).map((f) => readFile(join(dir, f), 'utf8')));
		const files = join(app, 'public', '_converted', 'layers');
		const served = await Promise.all((await readdir(files, { recursive: true }).catch(() => [] as string[])).filter((f) => f.endsWith('.html')).map((f) => readFile(join(files, f), 'utf8')));
		for (const text of ['Dark mode', 'Swatches']) assert.equal([page, ...layers, ...served].reduce((n, source) => n + source.split(text).length - 1, 0), 1, `${text} is written once`);
		const at = (text: string) => page.indexOf(text);
		assert.ok(at('Preferences') > at('class="bar"') && at('Dark mode') > at('Preferences') && at('Dark mode') < at('Background'), 'the submenu is in the menu, after its trigger');
		const layered = (text: string) => page.slice(0, at(text)).lastIndexOf('data-mm-layer=') > page.slice(0, at(text)).lastIndexOf('</div>');
		assert.ok(layered('Dark mode'), 'the submenu is hidden as a layer');
		assert.ok(at('Swatches') < 0 && served.some((html) => html.includes('Swatches')), "the popover is not in the page's markup but in a served file");
		assert.ok(layers.some((source) => /<template data-mm-layer-src=/.test(source) && /<div class="app"[^>]*data-mm-ancestor[^>]*>(?:(?!<\/template>).)*data-mm-layer=/s.test(source)), `its shell is under a copy of the app's container: ${layers.join('\n')}`);
		assert.doesNotMatch(page, /data-mm-key="[^"]*-sub-0"/, 'the sub-trigger names no submenu captured on hover');
		assert.doesNotMatch([page, ...layers].join(''), /data-radix-focus-guard/);
	} finally {
		await rm(app, { recursive: true, force: true });
	}
});
