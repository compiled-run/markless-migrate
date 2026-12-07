import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { compareJourneys } from '../src/check/journeys-compare.ts';
import { boxNow, replayAll, type Journey } from '../src/check/journeys.ts';
import { VIEWPORTS } from '../src/check/types.ts';

test('a control no longer in the page has no box and is not waited for', async () => {
	let asked = 0;
	const gone = { count: async () => 0, boundingBox: async () => (asked++, { x: 1, y: 2, width: 3, height: 4 }) };
	assert.equal(await boxNow(gone), null);
	assert.equal(asked, 0, 'the box of a control that is not there is never waited for');
});

test('a control still in the page gives its box', async () => {
	const there = { count: async () => 1, boundingBox: async () => ({ x: 1, y: 2, width: 3, height: 4 }) };
	assert.deepEqual(await boxNow(there), { x: 1, y: 2, width: 3, height: 4 });
});

// A notice whose Dismiss button removes itself and says so; while `broken` is set, the button goes but nothing is said.
const page = (says: boolean) =>
	`<!doctype html><html lang="en"><head><title>Notice</title></head><body><main><p>Saved.</p><button>Dismiss</button><p id="out"></p></main><script>
	document.querySelector('button').addEventListener('click', (e) => {
		e.target.remove();
		${says ? "document.getElementById('out').textContent = 'Dismissed';" : ''}
	});
	</script></body></html>`;

let browser: Browser;
let server: Server;
let broken = false;
before(async () => {
	browser = await chromium.launch();
	server = createServer((req, res) => {
		if (new URL(req.url ?? '/', 'http://x').pathname === '/notice') return res.writeHead(200, { 'content-type': 'text/html' }).end(page(!broken));
		return res.writeHead(404).end();
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
});
after(async () => {
	await browser?.close();
	server?.close();
});

const dismiss: Journey = { name: 'click button "Dismiss"', steps: [{ action: 'click', target: { role: 'button', name: 'Dismiss', nth: 0 } }] };

test('a step that removes its own control is read in full, and a port that leaves out its answer differs (seeded defect)', async () => {
	const env = defaultEnv(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
	const viewport = VIEWPORTS[0]!;
	const olds = [await replayAll(browser, env, '/notice', viewport, [dismiss]), await replayAll(browser, env, '/notice', viewport, [dismiss])];
	const step = olds[0]![0]![0]!;
	assert.equal(step.failed, undefined);
	assert.ok(step.removed.some((line) => line.includes('Dismiss')), step.removed.join('\n'));
	assert.ok(step.added.some((line) => line.includes('Dismissed')), step.added.join('\n'));
	assert.deepEqual(compareJourneys('/notice', olds, [dismiss], await replayAll(browser, env, '/notice', viewport, [dismiss])), []);
	broken = true;
	const next = await replayAll(browser, env, '/notice', viewport, [dismiss]).finally(() => {
		broken = false;
	});
	const failures = compareJourneys('/notice', olds, [dismiss], next);
	assert.ok(failures.some((f) => f.check.includes('Dismiss')), failures.map((f) => `${f.check}: ${f.actual}`).join('\n'));
});
