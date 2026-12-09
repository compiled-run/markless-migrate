// A page that, on a press, opens a socket and posts to another host: with that host blocked, neither reaches it, in check's
// pages and in convert's captures alike; a declared state's capture records what its steps sent to a blocked host, by step.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, openPage } from '../src/check/browser.ts';
import { blocker } from '../src/check/trackers.ts';
import { VIEWPORTS } from '../src/check/types.ts';
import { captureDeclaredStates } from '../src/convert/declared-states.ts';
import { visiting } from '../src/convert/capture-env.ts';

let room: Server;
let site: Server;
let browser: Browser;
// What reached the other host: plain requests and socket upgrades.
const reached: string[] = [];
const roomOrigin = () => `localhost:${(room.address() as AddressInfo).port}`;
const siteOrigin = () => `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

const PAGE = () => `<!doctype html><html><head><title>Room</title></head><body><main><button type="button" id="start">Start</button><p id="status">idle</p></main>
<script>
document.getElementById('start').addEventListener('click', () => {
	document.getElementById('status').textContent = 'starting';
	const socket = new WebSocket('ws://${roomOrigin()}/socket');
	socket.addEventListener('error', () => void 0);
	fetch('http://${roomOrigin()}/rooms', { method: 'POST', body: '{}' }).catch(() => {});
});
</script></body></html>`;

before(async () => {
	room = createServer((req, res) => {
		reached.push(`${req.method} ${req.url}`);
		res.writeHead(200, { 'access-control-allow-origin': '*' }).end('{}');
	});
	room.on('upgrade', (req, socket) => {
		reached.push(`upgrade ${req.url}`);
		socket.destroy();
	});
	await new Promise<void>((done) => room.listen(0, done));
	site = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE()));
	await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
	browser = await chromium.launch();
});

after(async () => {
	await browser.close();
	room.close();
	site.close();
});

test("a blocked host gets neither the page's requests nor its sockets", async () => {
	reached.length = 0;
	const { context, page } = await openPage(browser, defaultEnv(siteOrigin(), { block: blocker({ add: ['localhost'] }) }), VIEWPORTS[0]!);
	try {
		await page.goto(siteOrigin());
		await page.click('#start');
		await page.waitForTimeout(800);
		assert.equal(await page.textContent('#status'), 'starting');
		assert.deepEqual(reached, [], 'nothing reached the blocked host');
	} finally {
		await context.close();
	}
});

test("a declared state's capture blocks the hosts convert is told to, and records what each step sent there", async () => {
	reached.length = 0;
	const dir = await mkdtemp(join(tmpdir(), 'blocked-hosts-'));
	try {
		await mkdir(dir, { recursive: true });
		await writeFile(join(dir, 'placeholder'), '');
		const captured = await visiting.run({ block: ['localhost'] }, () => captureDeclaredStates(browser, siteOrigin(), '/', dir, [{ name: 'started', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Start', nth: 0 } }] }]));
		assert.deepEqual(reached, [], 'nothing reached the blocked host');
		const state = captured.states.find((s) => s.name === 'started');
		assert.ok(state, JSON.stringify(captured));
		const sent = (state.blocked ?? []).map((b) => `${b.step} ${b.kind} ${b.method} ${new URL(b.url).pathname}`).sort();
		assert.deepEqual(sent, ['1 fetch POST /rooms', '1 websocket GET /socket'], JSON.stringify(state.blocked));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
