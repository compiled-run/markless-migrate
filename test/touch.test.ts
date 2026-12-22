import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { runCheck } from '../src/check/run.ts';
import { judgeTouch, tappedControls, type Tap } from '../src/check/touch-compare.ts';
import type { RecordedJourney, StepResult } from '../src/check/journeys.ts';

const page = (script: string) => `<!doctype html><html lang="en"><head><title>Touch</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Plans</h1><button id="details">Show details</button><button id="both">Show price</button><p id="out"></p><p id="price"></p></main><script>${script}document.getElementById("both").addEventListener("click", () => { document.getElementById("price").textContent = "Price: 10 EUR"; });</script></body></html>`;
// The port answers the mouse only: a pointerdown handler that ignores touch, so a finger's tap does nothing.
const OLD = page('document.getElementById("details").addEventListener("click", () => { document.getElementById("out").textContent = "Details shown"; });');
const NEW = page('document.getElementById("details").addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse") document.getElementById("out").textContent = "Details shown"; });');

function serve(html: string): Promise<{ server: Server; origin: string }> {
	return new Promise((done) => {
		const server = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
		server.listen(0, '127.0.0.1', () => done({ server, origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
	});
}

// The iPhone (WebKit) half of this test is in test/e2e/touch.test.ts: the unit job installs Chromium alone.
const [profile, label] = ['android', 'an Android phone (Chromium)'] as const;
test('a control that answers a mouse click but not a finger tap is red on the phone, and one that answers both is not', { timeout: 300_000 }, async () => {
	const [old, next] = await Promise.all([serve(OLD), serve(NEW)]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: { profiles: [profile] } })).routes[0]!;
		const taps = route.failures.filter((f) => f.check.startsWith('tap '));
		assert.deepEqual(taps.map((f) => `${f.check} (${f.viewport}): ${f.actual.split('; in turn')[0]}`), [`tap button "Show details" on ${label} (${profile}): nothing changes: button "Show details" answers a mouse click but not a tap`]);
		assert.match(taps[0]!.actual, /in turn under the same load, the old page answered 5 of 5 taps, the new page 0 of 5 \(p = 0\.004\)/);
		// Each tap keeps what happened inside the page: the finger landed on the control, the port's one listener there ran and did nothing for a touch.
		const [, newSide, oldSide] = taps[0]!.actual.split(/; inside the (?:new|old) page: /);
		assert.match(newSide!, /^hit button "Show details" \(complete\); listening pointerdown 1; events [^;]*click[^;]*; ran pointerdown on button#details x1$/, newSide);
		assert.match(oldSide!, /^hit button "Show details" \(complete\); listening click 1; events [^;]*click[^;]*; ran click on button#details x1$/, oldSide);
		assert.equal(route.failures.filter((f) => f.dimension === 'behaviour' && !f.check.startsWith('tap ')).length, 0, 'the desktop click answers alike on both sides');
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});

test('what the old page varies between two taps is not held against the port', () => {
	const tap = (added: string[]): Tap => ({ url: '/', navigated: false, added, removed: [] });
	const target = { role: 'button', name: 'Roll', nth: 0 };
	const row = { profiles: [{ profile: 'android' as const, controls: [{ targets: [target], old: [[tap(['- paragraph: Rolled', '- paragraph: 4'])], [tap(['- paragraph: Rolled', '- paragraph: 2'])]], new: [tap(['- paragraph: Rolled', '- paragraph: 5'])] }] }] };
	assert.deepEqual(judgeTouch('/', row), []);
	const silent = { profiles: [{ profile: 'android' as const, controls: [{ targets: [target], old: [[tap(['- paragraph: Rolled'])], [tap(['- paragraph: Rolled'])]], new: [tap([])] }] }] };
	assert.equal(judgeTouch('/', silent).length, 1);
	// What a control reveals is tapped too: a menu item the port answers only for a mouse is red at that tap, named after the taps that led to it.
	const item = { role: 'menuitem', name: 'Archive', nth: 0 };
	const nested = { profiles: [{ profile: 'android' as const, controls: [{ targets: [target, item], old: [[tap(['- menu']), tap(['- paragraph: Archived'])]], new: [tap(['- menu']), tap([])] }] }] };
	assert.deepEqual(judgeTouch('/', nested).map((f) => f.check), ['tap button "Roll", then tap menuitem "Archive" on an Android phone (Chromium)']);
});

test("a tap that answers with one line other than the original's is red naming that line, also past the lines the report prints", () => {
	const target = { role: 'link', name: 'Back', nth: 0 };
	const removed = ['- heading "A"', '- heading "B"', '- heading "C"', '- heading "D"', '- text: 3 devices'];
	const tap = (last: string): Tap => ({ url: '/home', navigated: true, added: [], removed: [...removed.slice(0, -1), last] });
	const row = { profiles: [{ profile: 'android' as const, controls: [{ targets: [target], old: [[tap('- text: 3 devices')], [tap('- text: 3 devices')]], new: [tap('- text: 7 devices')] }] }] };
	const [failure] = judgeTouch('/', row);
	assert.match(failure!.actual, /\(and 2 more\); without - - text: 3 devices/);
});

test('tappedControls: a journey of clicks the old page answered on the desktop is tapped; one it answered with nothing is not, as a tap there is held to nothing too', () => {
	const result = (added: string[]): StepResult => ({ url: '/', added, removed: [], requests: [], errors: [], announcements: [], focus: 'body', navigated: false });
	const journey = (name: string, added: string[]): RecordedJourney => ({ name, steps: [{ action: 'click', target: { role: 'button', name, nth: 0 } }], expected: [result(added)] });
	assert.deepEqual(tappedControls([journey('Open', ['- dialog "Hi"']), journey('Idle', [])]).map((t) => t[0]!.name), ['Open']);
});

test('a tap the port missed once on a busy machine, answering it in the rounds taken in turn, is no row; one it misses in every round is', () => {
	const tap = (added: string[]): Tap => ({ url: '/', navigated: false, added, removed: [] });
	const target = { role: 'button', name: 'Menu', nth: 0 };
	const shown = tap(['- dialog: Menu']);
	const control = (news: Tap[]) => ({ targets: [target], old: news.map(() => [shown]), new: [news[0]!], news: news.slice(1).map((n) => [n]) });
	const once = { profiles: [{ profile: 'iphone' as const, controls: [control([tap([]), shown, shown, shown, shown])] }] };
	assert.deepEqual(judgeTouch('/', once), []);
	const twice = { profiles: [{ profile: 'iphone' as const, controls: [control([tap([]), tap([]), shown, shown, shown])] }] };
	assert.deepEqual(judgeTouch('/', twice), [], 'two of five is within what chance gives');
	const always = { profiles: [{ profile: 'iphone' as const, controls: [control([tap([]), tap([]), tap([]), tap([]), tap([])])] }] };
	const [row] = judgeTouch('/', always);
	assert.match(row!.actual, /^nothing changes: .*the old page answered 5 of 5 taps, the new page 0 of 5 \(p = 0\.004\)$/);
	// The old page's own miss under the same load counts on its side.
	const both = { profiles: [{ profile: 'iphone' as const, controls: [{ ...control([tap([]), tap([]), tap([]), shown, shown]), old: [[tap([])], [shown], [tap([])], [shown], [shown]] }] }] };
	assert.deepEqual(judgeTouch('/', both), []);
});

test('a value the old page draws at random (its second tap, under the drawn seed, draws another) is held to its shape, not to the characters of one draw', () => {
	const tap = (token: string): Tap => ({ url: '/', navigated: false, added: [`- link "Browse": /url: https://example.com/library?token=${token}&theme=light`, '- button "Close"'], removed: ['- button "Library"'] });
	const target = { role: 'button', name: 'Library', nth: 0 };
	// OLD: the shared seed's draw, then the drawn seed's (round 0), then the shared seed's again; the port draws its own value with each seed.
	const olds = [tap('OIhHg7azVXPmAbxkdPbzY'), tap('akvYnhOufbqVebmMu1vmn'), tap('OIhHg7azVXPmAbxkdPbzY'), tap('OIhHg7azVXPmAbxkdPbzY'), tap('OIhHg7azVXPmAbxkdPbzY')];
	const news = [tap('u6hTtTR5wPXoPmOGS-wOL'), tap('u7ebqyalNcL6Uqewc0sIV'), tap('u6hTtTR5wPXoPmOGS-wOL'), tap('u6hTtTR5wPXoPmOGS-wOL'), tap('u6hTtTR5wPXoPmOGS-wOL')];
	const control = (n: Tap[]) => ({ targets: [target], old: olds.map((t) => [t]), new: [n[0]!], news: n.slice(1).map((t) => [t]), drawn: true as const });
	assert.deepEqual(judgeTouch('/', { profiles: [{ profile: 'android' as const, controls: [control(news)] }] }), []);
	// What surrounds the drawn value is still held: another address is red.
	const elsewhere = news.map((t) => ({ ...t, added: t.added.map((l) => l.replace('example.com', 'example.org')) }));
	assert.equal(judgeTouch('/', { profiles: [{ profile: 'android' as const, controls: [control(elsewhere)] }] }).length, 1);
	// A port that writes one constant where the original draws (the same value under both seeds) is red.
	const constant = news.map(() => tap('u6hTtTR5wPXoPmOGS-wOL'));
	assert.equal(judgeTouch('/', { profiles: [{ profile: 'android' as const, controls: [control(constant)] }] }).length, 1);
});

// A link whose address holds a token each page draws with its own code: the same shape, other characters.
const drawing = (alphabet: string) => `<!doctype html><html lang="en"><head><title>Touch</title><meta name="viewport" content="width=device-width"></head><body><main><h1>Library</h1><button id="open">Library</button><p id="out"></p></main><script>const token = Array.from({ length: 21 }, () => ${JSON.stringify(alphabet)}[Math.floor(Math.random() * ${alphabet.length})]).join(""); document.getElementById("open").addEventListener("click", () => { document.getElementById("out").innerHTML = '<a href="https://example.com/library?token=' + token + '">Browse libraries</a>'; });</script></body></html>`;
test('a token the page draws at random in what a tap reveals is compared by its shape, as a journey compares it', { timeout: 300_000 }, async () => {
	const [old, next] = await Promise.all([serve(drawing('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789')), serve(drawing('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-'))]);
	const browser = await chromium.launch();
	try {
		const route = (await runCheck({ oldOrigin: old.origin, newOrigin: next.origin, routes: ['/'], viewports: [{ name: 'desktop', width: 1280, height: 800, isMobile: false }], browser, touch: { profiles: [profile] } })).routes[0]!;
		assert.deepEqual(route.failures.filter((f) => f.check.startsWith('tap ')).map((f) => `${f.check}: ${f.actual}`), []);
	} finally {
		await browser.close();
		old.server.close();
		next.server.close();
	}
});
