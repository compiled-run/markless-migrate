// Buttons a site marks chosen by data-active alone (a block viewer's file tree, behind its preview at load) are one choice:
// each file's code is captured, and the port renders it from Markless state. A list whose mark never moves is no choice.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { captureToggles, type ToggleGroup } from '../src/convert/toggles.ts';
import { attr, body, find, parseDocument, walk, type Element } from '../src/convert/dom.ts';
import { CheckablePlan } from '../src/convert/stateful.ts';
import { emitElement } from '../src/convert/tsrx.ts';

const FILES: Record<string, string> = { 'page.tsx': 'export default function Page() {}', 'data.json': '[{ "id": 1 }]', 'nav.tsx': 'export function Nav() {}' };
const button = (name: string, active: boolean) => `<button data-slot="menu-button" data-active="${active}">${name}</button>`;
const PAGE = `<!doctype html><html><body><main>
<section class="viewer" data-view="preview"><div class="code" style="display:none"><ul class="tree">
<li>${button('page.tsx', true)}</li><li>${button('data.json', false)}</li>
<li><button data-slot="menu-button" data-active="false" class="folder" data-state="open">components</button><ul class="sub"><li>${button('nav.tsx', false)}</li></ul></li>
</ul><figure><figcaption>page.tsx</figcaption><pre>${FILES['page.tsx']}</pre></figure></div></section>
<nav class="fixed"><button data-slot="menu-button" data-active="true">Home</button><button data-slot="menu-button" data-active="false">About</button></nav>
</main><script>
const tree = document.querySelector('.tree');
tree.addEventListener('click', (event) => {
	const b = event.target.closest('button');
	if (!b) return;
	if (b.classList.contains('folder')) {
		const open = b.dataset.state !== 'open';
		b.dataset.state = open ? 'open' : 'closed';
		b.nextElementSibling.hidden = !open;
		return;
	}
	for (const o of tree.querySelectorAll('button:not(.folder)')) o.dataset.active = String(o === b);
	document.querySelector('figcaption').textContent = b.textContent;
	document.querySelector('pre').textContent = ${JSON.stringify(FILES)}[b.textContent];
});
</script></body></html>`;

let browser: Browser;
let groups: readonly ToggleGroup[] = [];
let skipped: readonly string[] = [];
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'marked-'));
	try {
		({ groups, skipped } = await captureToggles(browser, origin, '/', dir));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
after(async () => {
	await browser.close();
	server.close();
});


test('buttons marked chosen by data-active, whose press moves the mark, are one choice, hidden at load or not; a folder among them is no member', () => {
	assert.equal(groups.length, 1, JSON.stringify({ groups, skipped }));
	const [group] = groups as [ToggleGroup];
	assert.equal(group.kind, 'radio');
	assert.deepEqual(group.controls.map((c) => [c.sig.split('|')[2], c.initial, c.on.attrs['data-active'], c.off.attrs['data-active']]), [['page.tsx', true, 'true', 'false'], ['data.json', false, 'true', 'false'], ['nav.tsx', false, 'true', 'false']]);
	const code = group.dependents?.find((d) => d.sig.startsWith('pre|'));
	assert.deepEqual(code && ['0', '1', '2'].map((k) => code.states[k]!.inner), [FILES['page.tsx'], '[{ "id": 1 }]', FILES['nav.tsx']]);
	assert.ok(group.dependents?.some((d) => d.sig.startsWith('figcaption|') && d.states['1']!.inner === 'data.json'));
});

test('a list whose mark never moves when pressed (a fixed current item) is no choice', () => {
	assert.ok(skipped.some((s) => s.startsWith('button|menu-button|Home#') && s.includes('takes the mark')), skipped.join('\n'));
});

test('the port renders each file a marked button chooses from Markless state, the mark bound to it', () => {
	const doc = parseDocument(`<body>${PAGE.slice(PAGE.indexOf('<main>'), PAGE.indexOf('<script>'))}</body>`);
	const [group] = groups as [ToggleGroup];
	const byText = (tag: string, text: string) => find(body(doc), (el) => el.tagName === tag && (el.childNodes[0] as { value?: string } | undefined)?.value === text)!;
	const locate = (sig: string) => {
		const [tag, , text] = sig.split('|') as [string, string, string];
		return tag === 'pre' ? find(body(doc), (el) => el.tagName === 'pre')! : tag === 'figcaption' ? find(body(doc), (el) => el.tagName === 'figcaption')! : byText(tag, text);
	};
	const plan = new CheckablePlan();
	plan.add(body(doc), [group], (sig) => locate(sig), (h) => h);
	const out = emitElement(body(doc), { bind: (el) => plan.bind(el) });
	assert.ok(out.includes('<button data-slot="menu-button" data-active={rg0 === 1 ? "true" : "false"} onClick={() => { rg0 = 1; }}'), out);
	assert.match(out, /<pre>@if \(rg0 === 0\)/, out);
	assert.ok(out.includes('data-active="false" class="folder"'), out);
});

// shadcn's /blocks file tree: a folder comes first, and closing it unmounts what it holds (Radix Collapsible), so opening
// it again mounts new buttons. Pressed in order, the folder left the files found before out of the page, and no press
// on them moved the mark: the tree was no choice.
const REMOUNT = `<!doctype html><html><body><main>
<section class="viewer"><div class="code" style="display:none"><ul class="tree">
<li><button data-slot="menu-button" data-active="false" class="folder" data-state="open">app</button><ul class="sub"></ul></li>
</ul><pre>${FILES['page.tsx']}</pre></div></section>
</main><script>
const files = ${JSON.stringify(FILES)};
const sub = document.querySelector('.sub');
let active = 'page.tsx';
const mount = () => { sub.innerHTML = Object.keys(files).map((n) => '<li><button data-slot="menu-button" data-active="' + (n === active) + '">' + n + '</button></li>').join(''); };
mount();
document.querySelector('.tree').addEventListener('click', (event) => {
	const b = event.target.closest('button');
	if (!b) return;
	if (b.classList.contains('folder')) {
		const open = b.dataset.state !== 'open';
		b.dataset.state = open ? 'open' : 'closed';
		if (open) mount(); else sub.innerHTML = '';
		return;
	}
	active = b.textContent;
	for (const o of sub.querySelectorAll('button')) o.dataset.active = String(o === b);
	document.querySelector('pre').textContent = files[active];
});
</script></body></html>`;

test('a folder whose press unmounts and mounts again the buttons it holds leaves them one choice, found again on the page', async () => {
	const s = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(REMOUNT));
	await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
	const dir = await mkdtemp(join(tmpdir(), 'marked-remount-'));
	try {
		const got = await captureToggles(browser, `http://127.0.0.1:${(s.address() as AddressInfo).port}`, '/', dir);
		assert.equal(got.groups.length, 1, JSON.stringify(got));
		assert.deepEqual(got.groups[0]!.controls.map((c) => [c.sig.split('|')[2], c.initial]), [['page.tsx', true], ['data.json', false], ['nav.tsx', false]]);
		const code = got.groups[0]!.dependents?.find((d) => d.sig.startsWith('pre|'));
		assert.deepEqual(code && ['0', '1', '2'].map((k) => code.states[k]!.inner), [FILES['page.tsx'], '[{ "id": 1 }]', FILES['nav.tsx']]);
	} finally {
		s.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// shadcn's block viewer has its Preview and Code tabs, a choice captured before the tree's, so the page's elements were
// listed before the folder's press mounted new buttons.
const WITH_TABS = REMOUNT.replace(
	'<section class="viewer">',
	'<div role="radiogroup"><button role="radio" aria-checked="true" class="tab">Preview</button><button role="radio" aria-checked="false" class="tab">Code</button></div><p class="view">preview</p><section class="viewer">',
).replace(
	'</script>',
	"for (const t of document.querySelectorAll('.tab')) t.addEventListener('click', () => { for (const o of document.querySelectorAll('.tab')) o.setAttribute('aria-checked', String(o === t)); document.querySelector('.view').textContent = t.textContent.toLowerCase(); });\n</script>",
);

// The same tree in the port: once the folder's press mounted new buttons, choosing a file changed only the buttons' own
// mark inside the folder's list. That list is no dependent of the choice: taken as one, the port wrote a copy of it for
// each file with the mark fixed and no handler, and the page's buttons chose nothing.
test('after a folder mounted its buttons again, the list holding them is no dependent of their choice, and the port writes each button once with its handler', async () => {
	const s = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(WITH_TABS));
	await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
	const dir = await mkdtemp(join(tmpdir(), 'marked-remount-'));
	try {
		const got = await captureToggles(browser, `http://127.0.0.1:${(s.address() as AddressInfo).port}`, '/', dir);
		assert.equal(got.groups.length, 2, JSON.stringify(got));
		const group = got.groups.find((g) => g.controls.some((c) => c.role === 'marked'))!;
		assert.deepEqual(group.dependents?.map((d) => d.sig.split('|')[0]), ['pre'], JSON.stringify(group.dependents?.map((d) => d.sig)));
		// The port, from the page as served (its list mounted by the script at load).
		const page = await browser.newPage();
		await page.goto(`http://127.0.0.1:${(s.address() as AddressInfo).port}/`);
		const served = await page.evaluate(() => document.querySelector('main')!.outerHTML);
		await page.close();
		const doc = parseDocument(`<body>${served}</body>`);
		const locate = (sig: string) => {
			const [tag, , text] = sig.split('|') as [string, string, string];
			return find(body(doc), (el) => el.tagName === tag && (tag === 'pre' || (el.childNodes[0] as { value?: string } | undefined)?.value === text))!;
		};
		const plan = new CheckablePlan();
		plan.add(body(doc), [group], (sig) => locate(sig), (h) => h);
		const out = emitElement(body(doc), { bind: (el) => plan.bind(el) });
		for (const [k, name] of ['page.tsx', 'data.json', 'nav.tsx'].entries()) {
			assert.equal(out.split(`>${name}</button>`).length - 1, 1, `${name} is written once\n${out}`);
			assert.ok(out.includes(`data-active={rg0 === ${k} ? "true" : "false"} onClick={() => { rg0 = ${k}; }}`), out);
		}
	} finally {
		s.close();
		await rm(dir, { recursive: true, force: true });
	}
});
