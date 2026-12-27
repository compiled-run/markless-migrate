// What a demo's own controls did on the old page, recorded frame by frame (src/convert/scenes.ts), on a page whose Send
// shows a typing row, then streams a reply in, and whose Reset clears it.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { captureScenes, type SceneNode } from '../src/convert/scenes.ts';

const PAGE = `<!doctype html><html><body><main>
<div data-slot="preview"><div role="log"><p>Hi</p></div><button data-slot="button" id="send">Send</button><button data-slot="button" id="reset" disabled>Reset</button></div>
<script>
const log = document.querySelector('[role=log]');
document.getElementById('send').addEventListener('click', () => {
	const typing = document.createElement('p');
	typing.textContent = '…';
	log.append(typing);
	setTimeout(() => {
		typing.remove();
		const reply = document.createElement('p');
		log.append(reply);
		let n = 0;
		const words = 'Hello there friend'.split(' ');
		const tick = () => { reply.textContent = words.slice(0, ++n).join(' '); if (n < words.length) setTimeout(tick, 60); else document.getElementById('reset').disabled = false; };
		tick();
	}, 200);
});
document.getElementById('reset').addEventListener('click', () => { log.replaceChildren(log.firstElementChild); document.getElementById('reset').disabled = true; });
</script></main></body></html>`;

const texts = (n: SceneNode): string => ('text' in n ? n.text : n.kids.map(texts).join('|'));

test('a demo\'s controls are used from every state they lead to, and each use is recorded frame by frame with its timing', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 3, depth: 2, settle: 400, max: 5000 });
		assert.equal(scenes.length, 1);
		const scene = scenes[0]!;
		const log = (n: SceneNode) => texts((n as Extract<SceneNode, { kids: unknown }>).kids[0]!);
		const reply = 'Hello there friend';
		assert.deepEqual(scene.states.map(log), ['Hi', `Hi|${reply}`, `Hi|${reply}|${reply}`]);
		const send = scene.edges.find((e) => e.from === 0 && e.control === 'button|button|Send#0')!;
		assert.equal(send.to, 1);
		assert.deepEqual(send.frames.map((f) => log(f.tree)), ['Hi|…', 'Hi|Hello', 'Hi|Hello there', 'Hi|Hello there friend']);
		// The page's still clock: each frame at the time the demo's own timer was due (200 ms, then every 60), on any machine.
		assert.deepEqual(send.frames.map((f) => f.t), [0, 200, 260, 320]);
		const reset = scene.edges.find((e) => e.from === 1 && e.control === 'button|button|Reset#0')!;
		assert.equal(reset.to, 0, 'Reset goes back to the state the page loaded in');
		// A node keeps its id across the frames of a use and across uses from the state it is in.
		const ids = (n: SceneNode): number[] => [n.id, ...('kids' in n ? n.kids.flatMap(ids) : [])];
		assert.ok(ids(reset.frames[0]!.tree).every((id) => ids(scene.states[1]!).includes(id)));
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// Each load of this page sends one more row than the last: a state reached again by replay holds more than when it was recorded.
const GROWING = `<!doctype html><html><body><main>
<div data-slot="preview"><div role="log"><p>Hi</p></div><button data-slot="button" id="send">Send</button></div>
<script>
const loads = Number(localStorage.getItem('loads') ?? 0) + 1;
localStorage.setItem('loads', String(loads));
document.getElementById('send').addEventListener('click', () => {
	const log = document.querySelector('[role=log]');
	for (let i = 0; i < loads; i++) { const row = document.createElement('div'); row.innerHTML = '<p>Row</p>'; log.append(row); }
});
</script></main></body></html>`;

test('a state that a replay reaches holding more than it was recorded with is recorded from, not a failed capture', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(GROWING));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 3, depth: 2, settle: 200, max: 2000 });
		assert.equal(scenes.length, 1);
		assert.ok(scenes[0]!.states.length >= 2);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

test('a listing that names its controls by text uses only those (Replay), leaving the demo\'s other buttons alone', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 3, depth: 2, settle: 400, max: 5000 }, '^Send$');
		assert.deepEqual([...new Set(scenes[0]!.edges.map((e) => e.control))], ['button|button|Send#0']);
		const none = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 3, depth: 2, settle: 400, max: 5000 }, '^Replay$');
		assert.equal(none.scenes.length, 0, 'a demo with no such control is not captured');
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// The AI Elements approval demos (confirmation, tool): Send message asks for approval, Approve or Deny answers, Reset starts over.
const APPROVAL = `<!doctype html><html><body><main>
<div data-slot="preview"><div id="log"></div><button data-slot="button" id="next">Send message</button></div>
<script>
const log = document.getElementById('log'), next = document.getElementById('next');
const answer = (text) => () => { log.lastElementChild.remove(); log.insertAdjacentHTML('beforeend', '<p>' + text + '</p>'); next.textContent = 'Reset'; next.hidden = false; };
next.addEventListener('click', () => {
	if (next.textContent === 'Reset') { log.replaceChildren(); next.textContent = 'Send message'; return; }
	next.hidden = true;
	log.insertAdjacentHTML('beforeend', '<p>Clean up the build folder.</p><div><button data-slot="button">Deny</button><button data-slot="button">Approve</button></div>');
	const [deny, approve] = log.querySelectorAll('button');
	deny.addEventListener('click', answer('Okay, I left the dist folder in place.'));
	approve.addEventListener('click', answer('Removed the dist folder.'));
});
</script></main></body></html>`;

test("the site's listing plays the AI Elements approval demos: Send message, then Approve or Deny, then Reset", async () => {
	const listed = (JSON.parse(await readFile(join(import.meta.dirname, '..', 'examples', 'shadcn-ui-markless', 'lib', 'site', 'controls.json'), 'utf8')) as { selector?: string; action: string; routes?: string; text?: string }[]).filter((c) => c.action === 'play');
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(APPROVAL));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		for (const route of ['/docs/ai-elements/aria/confirmation', '/docs/ai-elements/base/tool']) {
			const used = new Set<string>();
			for (const c of listed.filter((c) => c.selector && (!c.routes || new RegExp(c.routes).test(route)))) {
				const { scenes } = await captureScenes(browser, origin, route, dir, c.selector!, { states: 6, depth: 3, settle: 300, max: 5000 }, c.text);
				for (const e of scenes.flatMap((s) => s.edges)) used.add(e.control.replace(/^button\|button\|/, '').replace(/#\d+$/, ''));
			}
			assert.deepEqual([...used].sort(), ['Approve', 'Deny', 'Reset', 'Send message'], route);
		}
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// Send adds a row its script fades in with element.animate (as motion does): no DOM change marks the animation.
const ANIMATED = `<!doctype html><html><body><main>
<div data-slot="preview"><div role="log"></div><button data-slot="button" id="send">Send</button></div>
<script>
document.getElementById('send').addEventListener('click', () => {
	const row = document.createElement('p');
	row.textContent = 'Hi';
	document.querySelector('[role=log]').append(row);
	row.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'ease-out' });
}, { once: true });
</script></main></body></html>`;

test('a row a script animates in (element.animate) carries the animation\'s keyframes and timing in the frame it appears in', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(ANIMATED));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 2, depth: 1, settle: 500, max: 3000 });
		const send = scenes[0]!.edges.find((e) => e.control === 'button|button|Send#0')!;
		const row = (n: SceneNode): SceneNode | undefined => ('tag' in n ? (n.tag === 'p' ? n : n.kids.map(row).find(Boolean)) : undefined);
		const first = row(send.frames[0]!.tree) as Extract<SceneNode, { tag: string }>;
		const animate = JSON.parse(first.attrs.find(([k]) => k === '.animate')?.[1] ?? '[]');
		assert.deepEqual(animate.map((a: { k: { opacity: string }[]; d: number; e: string }) => [a.k.map((k) => k.opacity), a.d, a.e]), [[['0', '1'], 300, 'ease-out']]);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// The AI Elements queue demo's stream: each step, then a pause longer than the quiet that ends a use, then the next.
const PAUSING = `<!doctype html><html><body><main>
<div data-slot="preview"><p id="step">0 of 3 done</p><button data-slot="button" id="replay">Replay</button></div>
<script>
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
document.getElementById('replay').addEventListener('click', async () => {
	for (let n = 1; n <= 3; n++) { await sleep(n === 1 ? 50 : 700); document.getElementById('step').textContent = n + ' of 3 done'; }
});
</script></main></body></html>`;

test('a use whose demo pauses on a timer of its own for longer than the quiet that ends a use is recorded to its end', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAUSING));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 3, depth: 1, settle: 400, max: 5000 });
		const replay = scenes[0]!.edges.find((e) => e.from === 0)!;
		const step = (n: SceneNode) => texts((n as Extract<SceneNode, { kids: unknown }>).kids[0]!);
		assert.deepEqual(replay.frames.map((f) => step(f.tree)), ['1 of 3 done', '2 of 3 done', '3 of 3 done']);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// A stream whose second tick loads a highlighter's grammar (a script the page adds, served 400 ms later), which then
// marks the code highlighted in a scheduler slice, as shiki and React do on /docs/ai-elements/radix/chat.
const LAZY = `<!doctype html><html><body><main>
<div data-slot="preview"><pre id="code"></pre><button data-slot="button" id="send">Send</button></div>
<script>
const code = document.getElementById('code');
document.getElementById('send').addEventListener('click', () => {
	let n = 0;
	const tick = () => {
		code.textContent = 'x'.repeat(++n);
		if (n === 2) {
			const s = document.createElement('script');
			s.src = '/grammar.js';
			document.head.append(s);
		}
		if (n < 30) setTimeout(tick, 20);
	};
	setTimeout(tick, 20);
});
</script></main></body></html>`;
const GRAMMAR = `const channel = new MessageChannel();
channel.port1.onmessage = () => { document.getElementById('code').dataset.lit = ''; };
channel.port2.postMessage(0);`;

test('what a tick starts and the page finishes later (a grammar loaded, then a render) is filmed at that tick, however long it takes', async () => {
	const server = createServer((request, res) => {
		if (request.url === '/grammar.js') return void setTimeout(() => res.writeHead(200, { 'content-type': 'text/javascript' }).end(GRAMMAR), 400);
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(LAZY);
	});
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 2, depth: 1, settle: 400, max: 5000 });
		const send = scenes[0]!.edges.find((e) => e.control === 'button|button|Send#0')!;
		const lit = (n: SceneNode): boolean => 'kids' in n && (n.attrs.some(([k]) => k === 'data-lit') || n.kids.some(lit));
		// Real time apart, the grammar arrived 400 ms after the second tick, 20 ticks of the stream later on this machine and
		// another number on a slower one (/docs/ai-elements/radix/chat, reuse audit run 49151154639).
		assert.equal(send.frames.find((f) => lit(f.tree))?.t, 40);
		assert.equal(texts(send.frames.at(-1)!.tree).length >= 30, true);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// A stream that adds a line every 5 ms, and a spacer a ResizeObserver sizes from the lines, as a message scroller's is: the
// observer runs in the frame after a tick, past the next tick on any machine and by a different count on each.
const MEASURED = `<!doctype html><html><body style="margin:0"><main>
<div data-slot="preview"><pre id="code" style="margin:0;font:10px/10px monospace"></pre><div id="spacer"></div><button data-slot="button" id="send">Send</button></div>
<script>
const code = document.getElementById('code');
const spacer = document.getElementById('spacer');
// As a scroller does, the size is set two frames after the observer runs.
new ResizeObserver(() => requestAnimationFrame(() => requestAnimationFrame(() => (spacer.style.height = (300 - code.offsetHeight) + 'px')))).observe(code);
document.getElementById('send').addEventListener('click', () => {
	let n = 0;
	const tick = () => {
		code.textContent = Array.from({ length: ++n }, () => 'x').join('\\n');
		if (n < 20) setTimeout(tick, 5);
	};
	// The first tick comes once the page has rested, so it runs as it fires and its observer is a frame behind it, as on a
	// slow machine (the merge queue's unit tests, run 49190159601); the next tick is held.
	setTimeout(tick, 100);
});
</script></main></body></html>`;

test('what a tick changes in layout (a spacer a ResizeObserver sizes) is filmed at that tick', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(MEASURED));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 2, depth: 1, settle: 400, max: 5000 });
		const send = scenes[0]!.edges.find((e) => e.control === 'button|button|Send#0')!;
		const find = (n: SceneNode, id: string): Extract<SceneNode, { kids: unknown }> | undefined => ('kids' in n ? (n.attrs.some(([k, v]) => k === 'id' && v === id) ? n : n.kids.map((k) => find(k, id)).find(Boolean)) : undefined);
		// Each frame's spacer is sized from the lines that frame shows (/docs/ai-elements/radix/chat: one recording sized it a
		// tick later than the other).
		const sized = send.frames.map((f) => [texts(find(f.tree, 'code')!).split('\n').filter(Boolean).length, find(f.tree, 'spacer')!.attrs.find(([k]) => k === 'style')?.[1]]);
		assert.deepEqual(sized, sized.map(([lines]) => [lines, `height: ${300 - Number(lines) * 10}px;`]));
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// A stream whose third tick scrolls its list smoothly to the end, and a mark the list sets once the scroll has ended, as a
// message scroller's state does: the scroll runs in real time, across however many ticks the machine reaches meanwhile.
const SCROLLED = `<!doctype html><html><body style="margin:0"><main>
<div data-slot="preview"><div id="list" style="height:100px;overflow:auto"><div style="height:2000px"></div></div><pre id="code"></pre><button data-slot="button" id="send">Send</button></div>
<script>
const list = document.getElementById('list');
const code = document.getElementById('code');
list.addEventListener('scrollend', () => (list.dataset.at = String(list.scrollTop)));
document.getElementById('send').addEventListener('click', () => {
	let n = 0;
	const tick = () => {
		code.textContent = 'x'.repeat(++n);
		if (n === 3) list.scrollTo({ top: 1900, behavior: 'smooth' });
		if (n < 40) setTimeout(tick, 5);
	};
	setTimeout(tick, 5);
});
</script></main></body></html>`;

test('a smooth scroll a tick starts is filmed as ended at that tick', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(SCROLLED));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-scenes-'));
	const browser = await chromium.launch();
	try {
		const { scenes } = await captureScenes(browser, origin, '/', dir, '[data-slot="preview"] button', { states: 2, depth: 1, settle: 400, max: 5000 });
		const send = scenes[0]!.edges.find((e) => e.control === 'button|button|Send#0')!;
		const at = (n: SceneNode): boolean => 'kids' in n && (n.attrs.some(([k]) => k === 'data-at') || n.kids.some(at));
		// One recording of /docs/ai-elements/radix/chat had its scroller at the end a tick before the other.
		assert.equal(send.frames.find((f) => at(f.tree))?.t, 15);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
