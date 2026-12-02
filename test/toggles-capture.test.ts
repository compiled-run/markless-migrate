// What using each in-place control did on the old page (src/convert/toggles.ts captureToggles), on a page whose radio
// group is named by a caption and whose switch disables a field, and on one with groups of pressed buttons.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { captureToggles } from '../src/convert/toggles.ts';

const PAGE = `<!doctype html><html><body><main>
<div role="radiogroup"><button role="radio" aria-checked="true">Left</button><button role="radio" aria-checked="false">Center</button><button role="radio" aria-checked="false">Right</button></div>
<p>Align <code id="caption">left</code></p>
<button role="switch" aria-checked="false" id="voice">Voice</button><input id="field">
<p id="clock">0</p>
<script>
const radios = [...document.querySelectorAll('[role=radio]')];
for (const b of radios) b.addEventListener('click', () => {
	const next = b.getAttribute('aria-checked') !== 'true';
	for (const o of radios) o.setAttribute('aria-checked', String(o === b && next));
	document.getElementById('caption').textContent = next ? b.textContent.toLowerCase() : 'none';
});
const voice = document.getElementById('voice');
voice.addEventListener('click', () => {
	const on = voice.getAttribute('aria-checked') !== 'true';
	voice.setAttribute('aria-checked', String(on));
	document.getElementById('field').toggleAttribute('disabled', on);
});
let n = 0;
setInterval(() => (document.getElementById('clock').textContent = String(++n)), 50);
</script></main></body></html>`;

test('what a control\'s state drives elsewhere on the page is captured in each state; what changes on its own is not', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-toggles-'));
	const browser = await chromium.launch();
	try {
		const { groups } = await captureToggles(browser, origin, '/', dir);
		const radios = groups.find((g) => g.kind === 'radio')!;
		assert.equal(radios.clears, true);
		assert.deepEqual(radios.dependents?.map((d) => d.sig), ['code||left']);
		assert.deepEqual(Object.fromEntries(Object.entries(radios.dependents![0]!.states).map(([k, v]) => [k, v.inner])), { '0': 'left', '1': 'center', '2': 'right', '-1': 'none' });
		const voice = groups.find((g) => g.controls[0]!.sig === 'button||Voice')!;
		assert.deepEqual(voice.dependents?.map((d) => [d.sig, d.states['on']!.attrs['disabled'], d.states['off']!.attrs['disabled']]), [['input||', '', undefined]]);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

const CHOICE_PAGE = `<!doctype html><html><body><main>
<div role="group" data-orientation="horizontal" id="single"><button aria-pressed="true">Left</button><button aria-pressed="false">Center</button><button aria-pressed="false">Right</button></div>
<p>Align <code id="caption">left</code></p>
<div role="group" data-orientation="horizontal" id="multi"><button aria-pressed="false">Bold</button><button aria-pressed="false">Italic</button></div>
<script>
const single = [...document.querySelectorAll('#single button')];
for (const b of single) b.addEventListener('click', () => {
	const next = b.getAttribute('aria-pressed') !== 'true';
	for (const o of single) o.setAttribute('aria-pressed', String(o === b && next));
	document.getElementById('caption').textContent = next ? b.textContent.toLowerCase() : 'none';
});
for (const b of document.querySelectorAll('#multi button')) b.addEventListener('click', () => b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')));
</script></main></body></html>`;

test('pressed buttons that unpress each other are one choice, read by a caption; pressed buttons that do not are toggles each', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(CHOICE_PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-toggles-'));
	const browser = await chromium.launch();
	try {
		const { groups } = await captureToggles(browser, origin, '/', dir);
		const single = groups.find((g) => g.controls.some((c) => c.sig.endsWith('|Left')))!;
		assert.equal(single.kind, 'radio');
		assert.equal(single.clears, true);
		assert.deepEqual(single.controls.map((c) => [c.sig, c.initial]), [['button||Left', true], ['button||Center', false], ['button||Right', false]]);
		assert.equal(single.controls[1]!.on.attrs['aria-pressed'], 'true');
		assert.deepEqual(Object.fromEntries(Object.entries(single.dependents?.[0]?.states ?? {}).map(([k, v]) => [k, v.inner])), { '0': 'left', '1': 'center', '2': 'right', '-1': 'none' });
		assert.equal(single.dependents?.[0]?.sig, 'code||left');
		const multi = groups.filter((g) => g.controls.some((c) => /\|(Bold|Italic)$/.test(c.sig)));
		assert.deepEqual(multi.map((g) => [g.kind, g.controls.length, g.dependents]), [['toggle', 1, undefined], ['toggle', 1, undefined]]);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// A tool palette outside any role="group": a second press of a tool leaves it chosen, and choosing the tool chosen at
// load brings the page back. Lock beside it switches on and off. On ONE_WAY, nothing brings Idle back once Start is used.
const PALETTE_PAGE = `<!doctype html><html><body><main>
<div class="toolbar"><button aria-pressed="false" id="lock">Lock</button><button aria-pressed="true">Pick</button><button aria-pressed="false">Box</button><button aria-pressed="false">Pen</button></div>
<p>Tool: <code id="caption">pick</code></p>
<script>
const tools = [...document.querySelectorAll('.toolbar button:not(#lock)')];
for (const t of tools) t.addEventListener('click', () => {
	for (const o of tools) o.setAttribute('aria-pressed', String(o === t));
	document.getElementById('caption').textContent = t.textContent.toLowerCase();
});
const lock = document.getElementById('lock');
lock.addEventListener('click', () => lock.setAttribute('aria-pressed', String(lock.getAttribute('aria-pressed') !== 'true')));
</script></main></body></html>`;

const ONE_WAY_PAGE = `<!doctype html><html><body><main>
<div><button aria-pressed="true" id="idle">Idle</button><button aria-pressed="false" id="start">Start</button></div>
<script>
const idle = document.getElementById('idle');
const start = document.getElementById('start');
start.addEventListener('click', () => { start.setAttribute('aria-pressed', 'true'); idle.setAttribute('aria-pressed', 'false'); });
idle.addEventListener('click', () => idle.setAttribute('aria-pressed', 'true'));
</script></main></body></html>`;

test('pressed buttons of which one stays chosen are one choice, and a toggle beside them stays a toggle', async () => {
	const server = createServer((request, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(request.url === '/one-way' ? ONE_WAY_PAGE : PALETTE_PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-toggles-'));
	const browser = await chromium.launch();
	try {
		const capture = await captureToggles(browser, origin, '/', dir);
		assert.equal(capture.unrecorded, undefined, JSON.stringify(capture.unrecorded));
		const tools = capture.groups.find((g) => g.kind === 'radio');
		assert.ok(tools, `a single choice recorded; skipped: ${JSON.stringify(capture.skipped)}`);
		assert.equal(tools.clears, undefined);
		assert.deepEqual(tools.controls.map((c) => [c.sig, c.role, c.initial, c.on.attrs['aria-pressed'], c.off.attrs['aria-pressed']]), [
			['button||Pick', 'pressed', true, 'true', 'false'],
			['button||Box', 'pressed', false, 'true', 'false'],
			['button||Pen', 'pressed', false, 'true', 'false'],
		]);
		assert.deepEqual(Object.fromEntries(Object.entries(tools.dependents?.[0]?.states ?? {}).map(([k, v]) => [k, v.inner])), { '0': 'pick', '1': 'box', '2': 'pen' });
		const lock = capture.groups.find((g) => g.controls[0]!.sig === 'button||Lock');
		assert.equal(lock?.kind, 'toggle');
		assert.deepEqual([lock.controls[0]!.on.attrs['aria-pressed'], lock.controls[0]!.off.attrs['aria-pressed']], ['true', 'false']);
		assert.deepEqual(capture.skipped, []);
		assert.equal((await readdir(dir)).length, 1);

		const oneWay = await captureToggles(browser, origin, '/one-way', dir);
		assert.deepEqual(oneWay.unrecorded, ['button||Start#0: using it twice did not restore it']);
		assert.equal((await readdir(dir)).length, 1);
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});

// The tools sit in the container whose hint choosing a tool removes; choosing the first again renders the hint anew.
const HINT_PAGE = `<!doctype html><html><body><main><div class="ui">
<div class="toolbar"><button aria-pressed="true">Pick</button><button aria-pressed="false">Box</button></div>
<p class="hint">Pick a tool</p>
</div><script>
const tools = [...document.querySelectorAll('.toolbar button')];
for (const t of tools) t.addEventListener('click', () => {
	for (const o of tools) o.setAttribute('aria-pressed', String(o === t));
	document.querySelector('.hint')?.remove();
	if (t.textContent === 'Pick') document.querySelector('.ui').insertAdjacentHTML('beforeend', '<p class="hint">Pick a tool</p>');
});
</script></main></body></html>`;

test('children a choice removes, beside the controls in one container, are recorded per state, and one rendered anew as it was is the same child', async () => {
	const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(HINT_PAGE));
	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const dir = await mkdtemp(join(tmpdir(), 'mm-toggles-'));
	const browser = await chromium.launch();
	try {
		const { groups } = await captureToggles(browser, origin, '/', dir);
		const tools = groups.find((g) => g.kind === 'radio');
		const ui = tools?.dependents?.find((d) => d.loaded);
		assert.ok(ui, JSON.stringify(tools?.dependents));
		assert.deepEqual(ui.loaded, ['div', 'p']);
		assert.deepEqual(Object.fromEntries(Object.entries(ui.states).map(([k, v]) => [k, v.held])), { '0': [0, 1], '1': [0] });
	} finally {
		await browser.close();
		server.close();
		await rm(dir, { recursive: true, force: true });
	}
});
