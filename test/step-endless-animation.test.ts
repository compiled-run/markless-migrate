import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { replay } from '../src/check/journeys.ts';
import { armMotion } from '../src/check/motion.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A press shows a mark that blinks for ever, seen for the first tenth of each turn only, beside a line that fades in once.
const PAGE = `<!doctype html><html lang="en"><head><title>Code</title><style>
@keyframes blink { 0%, 10% { opacity: 1 } 11%, 100% { opacity: 0 } } @keyframes fade { from { opacity: 0 } }
#mark { width: 64px; height: 64px; background: rgb(200, 30, 30); animation: blink 2s linear infinite } #line { animation: fade 0.2s linear }
</style></head><body><main><button>Send</button><div id="out"></div></main><script>
document.querySelector('button').addEventListener('click', () => { document.getElementById('out').innerHTML = '<div id="mark"></div><p id="line">Enter the code</p>'; });
</script></body></html>`;

let browser: Browser;
let server: Server;
let origin: string;
before(async () => {
	browser = await chromium.launch();
	server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE));
	origin = await new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
});
after(async () => {
	await browser?.close();
	server.closeAllConnections();
	server.close();
});

test('a mark that blinks for ever is read as shown by the step, wherever in its turn the picture falls', async () => {
	const [sent] = await replay(browser, defaultEnv(origin), '/', VIEWPORTS[0]!, { name: 'send', steps: [{ action: 'click', target: { role: 'button', name: 'Send', nth: 0 } }] });
	assert.ok(sent?.reaction?.regions.some((b) => b.width >= 64 && b.height >= 64), JSON.stringify(sent?.reaction?.regions));
});

test('while motion is compared at held moments, an animation that never ends is held at them too', async () => {
	const page = await browser.newPage();
	await page.goto(origin);
	await page.evaluate(armMotion, true);
	await page.click('button');
	const opacity = () => page.evaluate(() => getComputedStyle(document.getElementById('mark')!).opacity);
	const seek = (t: number) => page.evaluate((at) => (window as unknown as { __mmMotionRecorder: { seek(t: number): void } }).__mmMotionRecorder.seek(at), t);
	await page.waitForTimeout(700);
	await seek(0);
	assert.equal(await opacity(), '1', 'at its start 0.7 s after it began');
	await seek(1000);
	assert.equal(await opacity(), '0', 'half way through its turn');
	const span = await page.evaluate(() => (window as unknown as { __mmMotionRecorder: { span(): number } }).__mmMotionRecorder.span());
	assert.equal(span, 200, 'the moments follow the animations that end');
	await page.close();
});
