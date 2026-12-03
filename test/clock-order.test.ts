import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv } from '../src/check/browser.ts';
import { checkClock, clockLooks, type ClockLook } from '../src/check/clock-shift.ts';
import { VIEWPORTS } from '../src/check/types.ts';

// A page's text for a look, given the server's real time in whole seconds.
type Page = (look: ClockLook, second: number) => string[];
type Step = { pick: number; tick: number };
type Outcome = { followed: string[]; baked: string[]; schedule: string };

const flush = () => new Promise<void>((done) => setImmediate(done));

// Replays one schedule: whenever clockLooks waits on loads, the server answers one pending load of its choosing, its clock
// first moving forward by `tick` seconds; returns the open choices when the schedule runs out first.
async function play(page: Page, steps: readonly Step[]): Promise<Outcome | { open: Step[] }> {
	let second = 55;
	const pending: { look: ClockLook; answer: (text: string[]) => void }[] = [];
	const served: string[] = [];
	let result: Awaited<ReturnType<typeof clockLooks>> | undefined;
	void clockLooks((look) => new Promise((answer) => pending.push({ look, answer }))).then((r) => (result = r));
	for (let i = 0; ; i++) {
		await flush();
		if (result) return { followed: result.followed, baked: result.baked, schedule: served.join(', ') };
		const step = steps[i];
		if (!step) return { open: pending.flatMap((_, pick) => [0, 1, 2].map((tick) => ({ pick, tick }))) };
		second += step.tick;
		const [load] = pending.splice(step.pick, 1);
		served.push(`${load!.look} at :${second}`);
		load!.answer(page(load!.look, second));
	}
}

async function everySchedule(page: Page): Promise<Outcome[]> {
	const out: Outcome[] = [];
	const walk = async (steps: Step[]): Promise<void> => {
		const r = await play(page, steps);
		if ('open' in r) for (const s of r.open) await walk([...steps, s]);
		else out.push(r);
	};
	await walk([]);
	return out;
}

const stamp = (second: number) => `Rendered at 2026-12-03T20:36:${second}Z`;
const date = (look: ClockLook, port: 'follows' | 'baked') => (look === 'old' || (look === 'new moved' && port === 'baked') ? 'January 15, 2026' : 'February 25, 2026');

test('a server timestamp to the second is never read as clock-driven text, however the loads fall on second boundaries', async () => {
	const outcomes = await everySchedule((_, second) => ['Menu', stamp(second)]);
	assert.ok(outcomes.length > 50, `${outcomes.length} schedules`);
	for (const o of outcomes) assert.deepEqual(o.baked, [], o.schedule);
	const beside = await everySchedule((look, second) => ['Menu', date(look, 'follows'), stamp(second)]);
	for (const o of beside) assert.deepEqual(o.baked, [], o.schedule);
});

test('a port that froze the clock is red in every schedule, server timestamp beside it or not, and one that follows it is green', async () => {
	for (const o of await everySchedule((look) => ['Menu', date(look, 'baked')])) assert.deepEqual(o, { followed: ['February 25, 2026'], baked: ['January 15, 2026'], schedule: o.schedule });
	for (const o of await everySchedule((look, second) => ['Menu', date(look, 'baked'), stamp(second)])) assert.deepEqual(o.baked, ['January 15, 2026'], o.schedule);
	for (const o of await everySchedule((look) => ['Menu', date(look, 'follows')])) assert.deepEqual(o.baked, [], o.schedule);
});

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch();
});
after(async () => {
	await browser?.close();
	for (const s of servers) s.close();
});

function serve(handle: (path: string) => string | undefined): Promise<string> {
	const server = createServer((req, res) => {
		const page = handle(new URL(req.url ?? '/', 'http://x').pathname);
		if (page === undefined) return void res.writeHead(404).end();
		res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang="en"><title>Clock</title><main>${page}</main></html>`);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

test('end to end, a server stamp that ticks between any two of the old page\'s loads is green on a port that renders it per request', async () => {
	for (const tickAfter of [1, 2]) {
		let second = 55;
		let loads = 0;
		const old = await serve((path) => {
			if (path !== '/') return undefined;
			const text = `<p>${stamp(second)}</p>`;
			if (++loads === tickAfter) second++;
			return text;
		});
		const port = await serve((path) => (path === '/' ? `<p>${stamp(second)}</p>` : undefined));
		assert.deepEqual(await checkClock(browser, { old: defaultEnv(old), new: defaultEnv(port) }, '/', VIEWPORTS[0]!), [], `tick after old load ${tickAfter}`);
	}
});
