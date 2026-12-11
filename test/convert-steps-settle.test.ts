// A panel a click opens shows a value only after a debounce of 500 ms (a size read from storage): a declared state's capture
// waits for what its steps started, so the panel is captured with its value on a fast machine as on a slow one.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { captureDeclaredStates } from '../src/convert/declared-states.ts';

let site: Server;
let browser: Browser;
const origin = () => `http://127.0.0.1:${(site.address() as AddressInfo).port}`;

const PAGE = `<!doctype html><html><head><title>Board</title></head><body><main><button type="button" id="stats">Stats</button><section id="panel"></section></main>
<script>
let timer;
document.getElementById('stats').addEventListener('click', () => {
	const panel = document.getElementById('panel');
	panel.innerHTML = '<h2>Storage</h2><p class="size">0 B</p>';
	clearTimeout(timer);
	timer = setTimeout(() => { panel.querySelector('.size').textContent = '480 B'; }, 500);
});
</script></body></html>`;

before(async () => {
	site = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
	await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
	browser = await chromium.launch();
});

after(async () => {
	await browser.close();
	site.close();
});

test("a declared state is captured once what its steps started has run: a value a debounce writes 500 ms after the click is in the capture", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'steps-settle-'));
	try {
		const { states } = await captureDeclaredStates(browser, origin(), '/', dir, [{ name: 'stats-open', routes: '^/$', steps: [{ action: 'click', target: { role: 'button', name: 'Stats', nth: 0 } }] }]);
		const state = states.find((s) => s.name === 'stats-open');
		assert.ok(state, JSON.stringify(states));
		const on = JSON.stringify(state.dependents.map((d) => d.states.on));
		assert.ok(on.includes('480 B'), `the capture holds the debounced value: ${on}`);
		assert.ok(!on.includes('"0 B"') && !on.includes('>0 B<'), `not the value before it: ${on}`);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
