// Scratch only: screenshots at 450 px of both sites on a hosted runner, as the check's freeze opens the page, and their difference.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { defaultEnv, LAUNCH, openPage } from '../../src/check/browser.ts';
import { blocker } from '../../src/check/trackers.ts';
const out = process.env.OUT ?? '/tmp/w450';
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
const shots: Record<number, Buffer> = {};
for (const port of [4560, 4561]) {
	const { page, context } = await openPage(b as never, defaultEnv(`http://127.0.0.1:${port}`, { block: blocker({ add: ['excalidraw.com', 'googleapis.com', 'firebaseio.com'] }) }), { width: 450, height: 800, isMobile: false, name: 'w' } as never);
	await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
	await page.waitForTimeout(3000);
	shots[port] = await page.screenshot();
	writeFileSync(`${out}/shot-${port}.png`, shots[port]!);
	await context.close();
}
const a = PNG.sync.read(shots[4560]!), c = PNG.sync.read(shots[4561]!);
let n = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
	const i = (y * a.width + x) * 4;
	if (Math.max(Math.abs(a.data[i]! - c.data[i]!), Math.abs(a.data[i + 1]! - c.data[i + 1]!), Math.abs(a.data[i + 2]! - c.data[i + 2]!)) > 16) { n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
}
console.log(`450 diff px ${n} bbox ${x0},${y0} ${x1},${y1}`);
await b.close();
