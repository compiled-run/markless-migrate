import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { replayAll, type Journey } from '../src/check/journeys.ts';
import { compareJourneys } from '../src/check/journeys-compare.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A copy button whose label says "Copied" and goes back after 1.5 s; the reset reports itself to the server. While `broken` is set the reset never comes.
const page = (resets: boolean) =>
	`<!doctype html><html lang="en"><head><title>Copy</title></head><body><main><button>Copy</button></main><script>
	const button = document.querySelector('button');
	button.addEventListener('click', () => {
		button.textContent = 'Copied';
		${resets ? "setTimeout(() => { button.textContent = 'Copy'; fetch('/reset'); }, 1500);" : ''}
	});
	</script></body></html>`;

let browser: Browser;
let server: Server;
let resets = 0;
let broken = false;
before(async () => {
	browser = await chromium.launch();
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path === '/reset') {
			resets++;
			return res.writeHead(204).end();
		}
		if (path === '/copy') return res.writeHead(200, { 'content-type': 'text/html' }).end(page(!broken));
		return res.writeHead(404).end();
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
});
after(async () => {
	await browser?.close();
	server?.close();
});

const copy = { action: 'click', target: { role: 'button', name: 'Copy', nth: 0 } } as const;
const twice: Journey = { name: 'click button "Copy", used again', steps: [copy], cycle: ['again'] };
const once: Journey = { name: 'click button "Copy"', steps: [copy] };

test("a step's 1 to 3 s timeouts are waited out before the next step, and not after the journey's last step, which nothing reads", async () => {
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	resets = 0;
	const [used] = (await replayAll(browser, defaultEnv(origin), '/copy', VIEWPORTS[0]!, [once]))[0]!;
	assert.equal(used!.failed, undefined);
	assert.equal(resets, 0, 'the last step set a reset that nothing would read: the session closes without waiting for it');
	const [steps] = await replayAll(browser, defaultEnv(origin), '/copy', VIEWPORTS[0]!, [twice]);
	assert.equal(resets, 1, 'the first use reset the label before the second use; the second use is the last step');
	// The second use starts from "Copy" again, so it changes the label as the first did.
	assert.deepEqual(steps![1]!.added, steps![0]!.added);
	assert.deepEqual(steps![1]!.removed, steps![0]!.removed);
});

test('a port whose label never goes back differs at the second use (seeded defect)', async () => {
	const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const env = defaultEnv(origin);
	const viewport = VIEWPORTS[0]!;
	const olds = [await replayAll(browser, env, '/copy', viewport, [twice]), await replayAll(browser, env, '/copy', viewport, [twice])];
	broken = true;
	const next = await replayAll(browser, env, '/copy', viewport, [twice]).finally(() => {
		broken = false;
	});
	const failures = compareJourneys('/copy', olds, [twice], next);
	assert.ok(failures.some((f) => f.check.includes('use 2') || f.check.includes('step 2')), failures.map((f) => `${f.check}: ${f.actual}`).join('\n'));
});
