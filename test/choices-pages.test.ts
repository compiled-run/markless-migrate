// convert's capture of what choosing each option of a long list does (a docs search palette: every option goes to a page):
// the options are chosen on several pages at once, each page under the slots convert's captures share, and every
// option is recorded once, in the list's order, as one page choosing them all would.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { captureChoices, markChosenHref, optionsShown } from '../src/convert/choices.ts';
import { body, outer, parseDocument, walk } from '../src/convert/dom.ts';
import { limiter, type Limit } from '../src/convert/limit.ts';
import type { Reveal } from '../src/convert/reveal.ts';

const COUNT = 45;
const PAGE = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	const list = document.createElement('div');
	list.setAttribute('cmdk-list', '');
	for (let i = 0; i < ${COUNT}; i++) {
		const item = document.createElement('div');
		item.setAttribute('cmdk-item', '');
		item.setAttribute('data-value', 'doc-' + i);
		item.textContent = 'Doc ' + i;
		item.addEventListener('click', () => location.assign('/docs/' + (${COUNT} - i)));
		list.append(item);
	}
	document.body.append(list);
});
</script></body></html>`;

// A client router: choosing an option fetches the next page's data (slow to answer here) and only then changes the address.
const ROUTER = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	const item = document.createElement('div');
	item.setAttribute('cmdk-item', '');
	item.setAttribute('data-value', 'slow');
	item.textContent = 'Slow';
	item.addEventListener('click', async () => {
		await fetch('/data/slow').then((r) => r.text());
		history.pushState(null, '', '/docs/slow');
	});
	document.body.append(item);
});
</script></body></html>`;

// A client router whose data answers at once and which then works it into the next page in scheduler slices (a framework's,
// posted to a MessageChannel) for most of a second, asking for nothing, before it changes the address: on a busy machine
// that is how a palette option's move looked at rest too soon (record-twice, run 48938512625).
const WORKS = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	const item = document.createElement('div');
	item.setAttribute('cmdk-item', '');
	item.setAttribute('data-value', 'worked');
	item.textContent = 'Worked';
	item.addEventListener('click', async () => {
		await fetch('/data/quick').then((r) => r.text());
		const channel = new MessageChannel();
		const until = performance.now() + 900;
		channel.port1.onmessage = () => {
			const slice = performance.now() + 10;
			while (performance.now() < slice) {}
			if (performance.now() < until) channel.port2.postMessage(null);
			else history.pushState(null, '', '/docs/worked');
		};
		channel.port2.postMessage(null);
	});
	document.body.append(item);
});
</script></body></html>`;

// A client router slower than the old 5 s look (its data takes 6 s), and one whose landing address redirects on (a renamed
// page): each option is read where it comes to rest.
const SLOWER = ROUTER.replace("'slow'", "'slower'").replace('>Slow<', '>Slower<').replace("'/data/slow'", "'/data/slower'").replace("'/docs/slow'", "'/docs/slower'");
const REDIRECT = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	const item = document.createElement('div');
	item.setAttribute('cmdk-item', '');
	item.setAttribute('data-value', 'renamed');
	item.textContent = 'Renamed';
	item.addEventListener('click', () => {
		history.pushState(null, '', '/docs/old');
		setTimeout(async () => {
			await fetch('/data/slow').then((r) => r.text());
			history.replaceState(null, '', '/docs/new');
		}, 200);
	});
	document.body.append(item);
});
</script></body></html>`;

// An option that loads a new document while the page has a fetch open that never answers (a link's data fetched ahead): the
// browser never ends the old document's fetch, and the option is still read where the new document rests.
const LEAVE = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	const item = document.createElement('div');
	item.setAttribute('cmdk-item', '');
	item.setAttribute('data-value', 'left');
	item.textContent = 'Left';
	item.addEventListener('click', () => {
		fetch('/data/never');
		setTimeout(() => location.assign('/docs/left'), 100);
	});
	document.body.append(item);
});
</script></body></html>`;

// Next.js's router.push to the address the page is already at replaces the history entry: the address stays the same.
const HOME = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><script>
document.getElementById('open').addEventListener('click', () => {
	for (const [value, to] of [['Home', '/home'], ['Docs', '/docs']]) {
		const item = document.createElement('div');
		item.setAttribute('cmdk-item', '');
		item.setAttribute('data-value', value);
		item.textContent = value;
		item.addEventListener('click', () => (to === location.pathname ? history.replaceState(null, '', to) : history.pushState(null, '', to)));
		document.body.append(item);
	}
	const plain = document.createElement('div');
	plain.setAttribute('cmdk-item', '');
	plain.setAttribute('data-value', 'Nothing');
	plain.textContent = 'Nothing';
	document.body.append(plain);
});
</script></body></html>`;

// A menu that closes on each choice: one item marks the page (state a fresh load would not have), one copies, one does nothing.
// A menu whose items change nothing, on a page whose client router writes the address it is at once more 900 ms after
// load, after scheduler slices that change nothing in the document (a Next.js router syncing its history entry).
const LATE = `<!doctype html><html><body><button id="open" aria-expanded="false">Ticker</button><script>
document.getElementById('open').addEventListener('click', () => {
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	for (const name of ['VOO', 'VIG', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA']) {
		const item = document.createElement('div');
		item.setAttribute('role', 'menuitem');
		item.textContent = name;
		item.addEventListener('click', () => menu.remove());
		menu.append(item);
	}
	document.body.append(menu);
});
const channel = new MessageChannel();
const until = performance.now() + 900;
channel.port1.onmessage = () => (performance.now() < until ? channel.port2.postMessage(0) : history.replaceState({}, '', location.pathname));
channel.port2.postMessage(0);
</script></body></html>`;
const MENU = `<!doctype html><html><body><button id="open" aria-expanded="false">Actions</button><script>
document.getElementById('open').addEventListener('click', () => {
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	for (const name of ['Copy', 'Mark', 'Plain', 'Copy again']) {
		const item = document.createElement('div');
		item.setAttribute('role', 'menuitem');
		item.textContent = name;
		item.addEventListener('click', () => {
			if (name.startsWith('Copy')) navigator.clipboard.writeText(name + ' text');
			if (name === 'Mark') document.body.dataset.marked = '';
			menu.remove();
		});
		menu.append(item);
	}
	document.body.append(menu);
});
</script></body></html>`;

// A client router: each option moves to another page in the same document, and going back shows the first page again.
const CLIENT = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><main>Home</main><script>
const main = document.querySelector('main');
addEventListener('popstate', () => (main.textContent = location.pathname === '/client' ? 'Home' : location.pathname));
document.getElementById('open').addEventListener('click', () => {
	const list = document.createElement('div');
	list.setAttribute('cmdk-list', '');
	for (const to of ['a', 'b', 'c']) {
		const item = document.createElement('div');
		item.setAttribute('cmdk-item', '');
		item.setAttribute('data-value', to);
		item.textContent = to;
		item.addEventListener('click', () => {
			list.remove();
			history.pushState(null, '', '/docs/' + to);
			main.textContent = '/docs/' + to;
		});
		list.append(item);
	}
	document.body.append(list);
});
</script></body></html>`;

// A Base UI Select: its hidden input follows the trigger, and the option chosen stays chosen.
const SELECT = `<!doctype html><html><body><button id="open" role="combobox" aria-expanded="false"><span data-slot="select-value">English</span></button><input aria-hidden="true" value="en"><script>
const trigger = document.getElementById('open');
trigger.addEventListener('click', () => {
	const portal = document.createElement('div');
	portal.setAttribute('data-base-ui-portal', '');
	const list = document.createElement('div');
	list.setAttribute('role', 'listbox');
	for (const [value, label] of [['en', 'English'], ['ar', 'Arabic'], ['he', 'Hebrew']]) {
		const option = document.createElement('div');
		option.setAttribute('role', 'option');
		option.setAttribute('aria-selected', String(trigger.nextElementSibling.value === value));
		option.textContent = label;
		option.addEventListener('click', () => {
			trigger.nextElementSibling.value = value;
			trigger.firstElementChild.textContent = label;
			portal.remove();
		});
		list.append(option);
	}
	portal.append(list);
	document.body.append(portal);
});
</script></body></html>`;

// A menu whose first item draws from the page's seeded randomness and whose second copies the next draw.
const DRAW = `<!doctype html><html><body><button id="open" aria-expanded="false">Dice</button><script>
document.getElementById('open').addEventListener('click', () => {
	const menu = document.createElement('div');
	menu.setAttribute('role', 'menu');
	for (const name of ['Roll', 'Copy roll']) {
		const item = document.createElement('div');
		item.setAttribute('role', 'menuitem');
		item.textContent = name;
		item.addEventListener('click', () => {
			const roll = String(Math.random());
			if (name === 'Copy roll') navigator.clipboard.writeText(roll);
			menu.remove();
		});
		menu.append(item);
	}
	document.body.append(menu);
});
</script></body></html>`;

// A router whose page, once taken back, keeps a trace of the visit (Next.js's docs write their sidebar's scroll to session storage).
const TRACE = `<!doctype html><html><body><button id="open" aria-expanded="false">Search</button><main>Home</main><script>
const main = document.querySelector('main');
addEventListener('popstate', () => {
	fetch('/back-seen');
	sessionStorage.setItem('visited', location.pathname);
	main.textContent = location.pathname === '/trace' ? 'Home' : location.pathname;
});
document.getElementById('open').addEventListener('click', () => {
	const list = document.createElement('div');
	list.setAttribute('cmdk-list', '');
	for (const to of ['a', 'b', 'c']) {
		const item = document.createElement('div');
		item.setAttribute('cmdk-item', '');
		item.setAttribute('data-value', to);
		item.textContent = to;
		item.addEventListener('click', () => {
			list.remove();
			history.pushState(null, '', '/docs/' + to);
			main.textContent = '/docs/' + to;
		});
		list.append(item);
	}
	document.body.append(list);
});
</script></body></html>`;

let browser: Browser;
const loads = new Map<string, number>();
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((request, res) => {
		if (request.url === '/data/slow') return void setTimeout(() => res.writeHead(200).end('{}'), 1500);
		if (request.url === '/data/never') return;
		if (request.url === '/data/quick') return void res.writeHead(200).end('{}');
		if (request.url === '/data/slower') return void setTimeout(() => res.writeHead(200).end('{}'), 6000);
		loads.set(request.url!, (loads.get(request.url!) ?? 0) + 1);
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(request.url === '/router' ? ROUTER : request.url === '/works' ? WORKS : request.url === '/slower' ? SLOWER : request.url === '/redirect' ? REDIRECT : request.url === '/home' ? HOME : request.url === '/menu' ? MENU : request.url === '/late' ? LATE : request.url === '/client' ? CLIENT : request.url === '/select' ? SELECT : request.url === '/draw' ? DRAW : request.url === '/trace' ? TRACE : request.url === '/leave' ? LEAVE : PAGE);
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(async () => {
	await browser.close();
	server.closeAllConnections();
	server.close();
});

test('captureChoices chooses a long list of options on several pages at once, under the given limit, and records each once in order', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-pages-'));
	try {
		const slots = limiter(3);
		let running = 0;
		let peak = 0;
		const limit: Limit = (task) =>
			slots(async () => {
				peak = Math.max(peak, ++running);
				try {
					return await task();
				} finally {
					running--;
				}
			});
		const reveal: Reveal = { key: 'palette', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-list=""><div cmdk-item="" data-value="doc-0">Doc 0</div></div>' }] };
		const found = await captureChoices(browser, origin, '/', reveal, dir, () => {}, limit);
		assert.deepEqual(Object.keys(found), Array.from({ length: COUNT }, (_, i) => `doc-${i}`));
		assert.deepEqual(Object.values(found), Array.from({ length: COUNT }, (_, i) => ({ href: `/docs/${COUNT - i}` })));
		assert.equal(peak, 3);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('captureChoices records where an option went when the page fetched it for longer than the first look waits', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-router-'));
	try {
		const reveal: Reveal = { key: 'router', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="slow">Slow</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/router', reveal, dir), { slow: { href: '/docs/slow' } });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('captureChoices records where an option went when the page worked its data into the next page for a while, asking for nothing', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-works-'));
	try {
		const reveal: Reveal = { key: 'works', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="worked">Worked</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/works', reveal, dir), { worked: { href: '/docs/worked' } });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('captureChoices waits out a client router slower than five seconds, and records an option where its redirect leaves it', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-settle-'));
	try {
		const slower: Reveal = { key: 'slower', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="slower">Slower</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/slower', slower, dir), { slower: { href: '/docs/slower' } });
		const renamed: Reveal = { key: 'renamed', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="renamed">Renamed</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/redirect', renamed, dir), { renamed: { href: '/docs/new' } }, 'the address it rests at, not the one it passed through');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("captureChoices reads an option that loads a new document, though the old document's fetch never answered", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-leave-'));
	try {
		const reveal: Reveal = { key: 'leave', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="left">Left</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/leave', reveal, dir), { left: { href: '/docs/left' } });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('captureChoices records an option that sends the page to the address it is already at', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-home-'));
	try {
		const reveal: Reveal = { key: 'home', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-item="" data-value="Home">Home</div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/home', reveal, dir), { Home: { href: '/home' }, Docs: { href: '/docs' }, Nothing: {} });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("a palette listing other options on another page is chosen again there, and each cmdk item names where it went on its own page", () => {
	const palette = (items: string) => ({ key: 'palette', path: [0], action: 'click' as const, viewport: 'desktop', added: [{ into: 'body' as const, before: -1, html: `<div cmdk-list="">${items}</div>` }] });
	const radix = palette('<div cmdk-item="" data-value="Components Menubar" id="r1">Menubar</div><div cmdk-item="" data-value="Components Button" id="r2">Button</div>');
	const aria = palette('<div cmdk-item="" data-value="Components Button" id="a1">Button</div>');
	assert.notEqual(optionsShown(radix), optionsShown(aria));
	assert.equal(optionsShown(aria), optionsShown(palette('<div cmdk-item="" data-value="Components Button" id="other-id">Button</div>')), 'the same options under other generated ids');
	const doc = parseDocument(`<body>${radix.added[0]!.html}<div role="menuitem">Copy</div></body>`);
	for (const el of walk(body(doc))) markChosenHref(el, { 'Components Button': { href: '/docs/components/radix/button' }, Copy: { href: '/x' } });
	assert.equal(outer(body(doc)), '<body><div cmdk-list=""><div cmdk-item="" data-value="Components Menubar" id="r1">Menubar</div><div cmdk-item="" data-value="Components Button" id="r2" data-mm-href="/docs/components/radix/button">Button</div></div><div role="menuitem">Copy</div></body>');
});

test('captureChoices opens a menu again on the same page while a choice left it as loaded, and loads it again once one did not', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-menu-'));
	try {
		const reveal: Reveal = { key: 'menu', path: [0], sig: 'button||Actions', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div role="menu"><div role="menuitem">Copy</div></div>' }] };
		loads.delete('/menu');
		assert.deepEqual(await captureChoices(browser, origin, '/menu', reveal, dir), { Copy: { copied: 'Copy text' }, Mark: {}, Plain: {}, 'Copy again': { copied: 'Copy again text' } });
		assert.equal(loads.get('/menu'), 2, 'the first load, and one more after the choice that marked the page');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("captureChoices takes back a client router's move and chooses the next option on the same page", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-client-'));
	try {
		const reveal: Reveal = { key: 'client', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-list=""><div cmdk-item="" data-value="a">a</div></div>' }] };
		loads.delete('/client');
		assert.deepEqual(await captureChoices(browser, origin, '/client', reveal, dir), { a: { href: '/docs/a' }, b: { href: '/docs/b' }, c: { href: '/docs/c' } });
		assert.equal(loads.get('/client'), 1);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('captureChoices puts a select back by choosing the value it loaded with, and chooses the next option on the same page', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-select-'));
	try {
		const reveal: Reveal = { key: 'select', path: [0], sig: 'button||English', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div data-base-ui-portal=""><div role="listbox"><div role="option">English</div></div></div>' }] };
		loads.delete('/select');
		assert.deepEqual(await captureChoices(browser, origin, '/select', reveal, dir), { English: { value: 'en', shown: 'English' }, Arabic: { value: 'ar', shown: 'Arabic' }, Hebrew: { value: 'he', shown: 'Hebrew' } });
		assert.equal(loads.get('/select'), 1);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("captureChoices loads the page again after a choice drew from its seeded randomness, so the next choice draws what a fresh load would", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-draw-'));
	try {
		const { context, page } = await openPage(browser, defaultEnv(origin), { name: 'desktop', width: 1280, height: 800, isMobile: false });
		await page.goto(`${origin}/draw`);
		const first = await page.evaluate(() => String(Math.random()));
		await context.close();
		const reveal: Reveal = { key: 'draw', path: [0], sig: 'button||Dice', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div role="menu"><div role="menuitem">Roll</div></div>' }] };
		assert.deepEqual(await captureChoices(browser, origin, '/draw', reveal, dir), { Roll: {}, 'Copy roll': { copied: first } });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("captureChoices stops taking a page back once Back left it different, and loads it again for each next move", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-trace-'));
	try {
		const reveal: Reveal = { key: 'trace', path: [0], sig: 'button||Search', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div cmdk-list=""><div cmdk-item="" data-value="a">a</div></div>' }] };
		loads.delete('/trace');
		loads.delete('/back-seen');
		assert.deepEqual(await captureChoices(browser, origin, '/trace', reveal, dir), { a: { href: '/docs/a' }, b: { href: '/docs/b' }, c: { href: '/docs/c' } });
		assert.equal(loads.get('/back-seen'), 1, 'Back is tried once');
		assert.equal(loads.get('/trace'), 4, 'the first load and one after each option');
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("captureChoices records no move for an option chosen while the page's router writes the address it is at by itself", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'choices-late-'));
	try {
		// /preview/aria/preview-02: the router's last write after load landed while one recording chose AMZN, which was then
		// recorded as going to the page itself (record-twice, run 49108657627).
		const reveal: Reveal = { key: 'late', path: [0], sig: 'button||Ticker', nth: 0, action: 'click', viewport: 'desktop', added: [{ into: 'body', before: -1, html: '<div role="menu"><div role="menuitem">VOO</div></div>' }] };
		const found = await captureChoices(browser, origin, '/late', reveal, dir);
		assert.deepEqual(found, { VOO: {}, VIG: {}, AAPL: {}, MSFT: {}, GOOGL: {}, AMZN: {}, TSLA: {} });
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
