import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright';
import { defaultEnv, LAUNCH } from '../src/check/browser.ts';
import { judgeFeel, judgeStep, layerMove, oddities, pieces, type FeelRun, type FeelScenario } from '../src/check/feel-compare.ts';
import { observeFeel } from '../src/check/feel.ts';
import type { Viewport } from '../src/check/types.ts';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** What the port does otherwise than the original; none of it is the original. */
interface Faults {
	readonly closesLate?: boolean;
	readonly noFade?: boolean;
	readonly rebuilds?: boolean;
	readonly asks?: boolean;
	readonly spins?: boolean;
	readonly blinks?: boolean;
	readonly scrolls?: boolean;
	readonly dropsFast?: boolean;
	readonly reloads?: boolean;
	readonly drops?: boolean;
	readonly noRange?: boolean;
	readonly mute?: boolean;
	readonly movesLate?: boolean;
	readonly dropsMessage?: boolean;
	readonly ticksOnce?: boolean;
	readonly deafClosing?: boolean;
	readonly hearsFirst?: boolean;
	readonly fillsInPieces?: boolean;
	readonly deafEnter?: boolean;
	readonly losesOther?: boolean;
	readonly otherCount?: boolean;
}

const page = (f: Faults, only?: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Desk</title><style>
body{margin:0;font:16px sans-serif;height:3000px} header{height:48px;background:#eee} header img{width:32px;height:32px} button{display:block;margin:8px}
#shade{position:fixed;inset:0;background:#0008;transition:opacity .2s} [role=dialog]{position:fixed;left:300px;top:150px;width:300px;height:200px;background:#fff;transition:opacity .2s}
.out{opacity:0} ${f.noFade ? '#shade,[role=dialog]{transition:none!important}' : ''} .spinner{width:20px;height:20px;background:#00f}
</style></head><body><header><img src="/face.png" alt="Ada"></header><main><h1>Desk</h1>
${[['New deal', 'deal'], ['Show more', 'more'], ['Refresh', 'fresh'], ['Next view', 'view'], ['Search', 'find'], ['Rows', 'rows'], ['Form', 'form'], ['Page two', 'two'], ['Account', 'menu'], ['1 task', 'tasks']].filter(([name]) => (only ? name === only : name !== '1 task')).map(([name, id]) => (id === 'form' ? '<form id="form" novalidate><input aria-label="Title" value="Plans"><button formnovalidate>Add image</button><p id="error"></p></form><button form="form">Save note</button><a href="/other" id="other">Other notes</a>' : id === 'rows' ? '<fieldset id="rows">' + ['Ann', 'Bo', 'Cy', 'Di', 'Ed'].map((x) => `<label><input type="checkbox">${x}</label>`).join('') + '</fieldset>' : id === 'find' ? '<input type="search" aria-label="Search" id="find">' : `<button id="${id}">${f.otherCount && id === 'tasks' ? '0 tasks' : name}</button>`)).join('')}
<p id="out">Nothing yet</p><p id="steady">Always here</p><p id="far" style="margin-top:1500px">Upcoming tasks${only === '1 task' ? ': 3' : ''}</p></main>
<script>
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const on = (id, f) => ${f.hearsFirst ? `addEventListener('click', (e) => e.target.id === id && f(e), true)` : `$(id)?.addEventListener('click', f)`};
let layers = [], opening = 0;
const shut = async () => {
	if (!layers.length || layers[0].closing) return;
	${f.dropsFast ? 'if (performance.now() - opening < 150) return;' : ''}
	const gone = layers; gone[0].closing = true;
	${f.closesLate ? 'await wait(150);' : ''}
	for (const l of gone) l.classList.add('out');
	${f.noFade ? '' : 'await wait(210);'}
	for (const l of gone) l.remove();
	layers = [];
	$('deal').focus();
};
on('deal', async () => {
	if (layers.length) return;
	opening = performance.now();
	const shade = document.createElement('div'); shade.id = 'shade'; shade.onclick = shut;
	const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'New deal'); d.innerHTML = '<h2>A new deal</h2><button>Close</button>';
	d.querySelector('button').onclick = shut;
	layers = [shade, d];
	for (const l of layers) { l.classList.add('out'); document.body.append(l); l.offsetWidth; l.classList.remove('out'); }
	d.querySelector('button').focus();
	${f.fillsInPieces ? `for (const x of ['Stage', 'Budget', 'Notes']) { await wait(130); const p = document.createElement('p'); p.textContent = x; d.append(p); }` : `for (const x of ['Stage', 'Budget', 'Notes']) { const p = document.createElement('p'); p.textContent = x; d.append(p); }`}
});
addEventListener('keydown', (e) => e.key === 'Escape' && shut());
let n = 0;
on('more', async () => {
	${f.spins ? `const s = document.createElement('div'); s.className = 'spinner'; $('out').after(s); await wait(40);` : ''}
	${f.asks ? `await fetch('/more');` : ''}
	document.querySelector('.spinner')?.remove();
	$('out').textContent = 'More, ' + ++n;
	${f.losesOther ? `$('far').remove();` : ''}
});
on('fresh', async () => {
	$('out').textContent = 'Fresh, ' + ++n;
	${f.rebuilds ? `const i = document.querySelector('img'), j = new Image(); i.remove(); await wait(60); j.alt = 'Ada'; j.src = '/face.png'; document.querySelector('header').append(j);` : ''}
});
on('view', async () => {
	${f.reloads ? `return void (location.href = '/?again=' + Date.now());` : ''}
	$('out').textContent = 'View, ' + ++n;
	${f.blinks ? `$('steady').hidden = true; await wait(60); $('steady').hidden = false;` : ''}
	${f.scrolls ? `scrollTo(0, 400); await wait(60); scrollTo(0, 0);` : ''}
});
$('form')?.addEventListener('submit', (e) => {
	e.preventDefault();
	if (e.submitter?.formNoValidate) return;
	const empty = !e.target.elements[0].value;
	$('error').textContent = empty ${f.mute ? '&& false' : ''} ? 'Required' : '';
	if (empty) return void (e.target.elements[0].style.borderColor = 'red');
	document.querySelector('[role=status]')?.remove();
	const m = document.createElement('div'); m.setAttribute('role', 'status'); m.textContent = 'Note saved'; m.style.cssText = 'position:fixed;bottom:0;left:0'; document.body.append(m);
	setTimeout(() => m.remove(), 4000);
});
on('tasks', () => {
	$('out').textContent = 'Opened';
	$('far').textContent = ${f.otherCount ? `'Upcoming tasks: 4'` : `'Upcoming tasks: 3'`};
});
on('two', async () => {
	${f.movesLate ? `await fetch('/more');` : ''}
	history.pushState(null, '', '/?page=2');
	$('out').textContent = 'The second page';
});
addEventListener('popstate', () => ($('out').textContent = 'Nothing yet'));
on('other', (e) => {
	e.preventDefault();
	history.pushState(null, '', '/other');
	$('out').textContent = 'Other notes are here';
	${f.dropsMessage ? `document.querySelector('[role=status]')?.remove();` : ''}
});
let from = 0, ticked = -1e9;
let menu, deaf = false;
on('menu', async () => {
	if (deaf) return;
	if (!menu) {
		menu = document.createElement('div'); menu.setAttribute('role', 'menu'); menu.style.cssText = 'position:fixed;left:500px;top:60px;width:150px;height:80px;background:#ddd'; menu.innerHTML = '<div role="menuitem" tabindex="-1">Profile</div>';
		return void document.body.append(menu);
	}
	menu.remove(); menu = undefined;
	${f.deafClosing ? 'deaf = true; await wait(125); deaf = false;' : ''}
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu) { menu.remove(); menu = undefined; } });
$('rows')?.addEventListener('click', (e) => {
	const all = [...document.querySelectorAll('#rows input')], i = all.indexOf(e.target);
	if (i < 0) return;
	${f.ticksOnce ? 'if (performance.now() - ticked < 200) return void e.preventDefault(); ticked = performance.now();' : ''}
	${f.noRange ? '' : 'if (e.shiftKey) for (let k = Math.min(from, i); k <= Math.max(from, i); k++) all[k].checked = e.target.checked;'}
	from = i;
});
let due, found = false;
$('find')?.addEventListener('keydown', async (e) => {
	if (e.key !== 'Enter') return;
	clearTimeout(due);
	${f.deafEnter ? 'await wait(500);' : ''}
	$('out').textContent = 'Found at once ' + $('find').value;
});
$('find')?.addEventListener('input', (e) => {
	clearTimeout(due);
	due = setTimeout(async () => {
		const asked = $('find').value;
		await fetch('/find?q=' + asked);
		${f.drops ? `if (found) return; found = true; $('find').value = asked;` : ''}
		$('out').textContent = 'Found ' + asked;
	}, 150);
});
</script></body></html>`;

let browser: Browser;
const servers: Server[] = [];
before(async () => {
	browser = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
});
after(async () => {
	await browser?.close();
	for (const s of servers) {
		s.closeAllConnections();
		s.close();
	}
});

function serve(body: string): Promise<string> {
	const server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		if (path === '/face.png') return void res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'max-age=600' }).end(PNG);
		if (path !== '/') return void res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
	});
	servers.push(server);
	return new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

const DESK: Viewport = { name: 'desktop', width: 1000, height: 700, isMobile: false };

async function felt(faults: Faults, only?: string, quick = true) {
	const [a, b] = await Promise.all([serve(page({}, only)), serve(page(faults, only))]);
	const rows = await observeFeel(browser, { old: defaultEnv(a), new: defaultEnv(b) }, '/', [DESK], { quick, blocked: [] });
	const { failures, feel } = judgeFeel('/', rows);
	return { rows, failures, feel, told: feel.findings.map((f) => `${[f.repeat, ...(f.also ?? [])].join(' and ')} -> ${f.sees.join('; ')}`).join('\n') };
}

test('the original beside itself is quiet, whatever is pressed', async () => {
	const { failures, feel, told } = await felt({}, undefined, false);
	assert.equal(failures.length, 0, told);
	assert.deepEqual(feel.notCompared, []);
	// Eight controls, and the dialog's ways to close, each pressed again and pressed fast.
	assert.ok(feel.presses >= 14, JSON.stringify(feel));
});

test('a dialog that closes late, and one that closes without its fade, are red with both times and the frames', async () => {
	const [late, cut] = await Promise.all([felt({ closesLate: true }, 'New deal'), felt({ noFade: true }, 'New deal')]);
	assert.match(late.told, /press Escape.* -> .*answers \d{3} ms later than the original/);
	const { rows } = late;
	const frames = rows[0]!.scenarios.flatMap((s) => s.frames ?? [])[0]!;
	assert.ok(frames.old.length > 1 && frames.new.length === frames.old.length && frames.new[0]!.subarray(1, 4).toString() === 'PNG', JSON.stringify(rows[0]!.scenarios.map((s) => s.frames?.map((f) => [f.offsets, f.old.length, f.new.length]))));
	assert.match(late.failures[0]!.expected, /^old: first change \d+ ms after it, finished at \d+ ms$/);
	assert.match(cut.told, /the dialog closes at once; the original's takes \d+ ms to go/);
	assert.match(cut.told, /the dialog opens at once; the original's takes \d+ ms to come/);
});

test('an answer that waits for the network where the original has it is red whatever the time, and so is its spinner', async () => {
	const { told, feel } = await felt({ asks: true, spins: true }, 'Show more');
	assert.match(told, /waits for the network, about 1 round trip; the original waits for none/);
	assert.match(told, /a spinner or placeholder shows for \d+ ms/);
	assert.ok(feel.findings.some((f) => f.requests?.some((r) => r.startsWith('GET /more at'))), JSON.stringify(feel.findings));
});

test('a picture built again, a text that blinks, a page that scrolls by itself and a page loaded again are red', async () => {
	const [rebuilt, jumpy, again] = await Promise.all([felt({ rebuilds: true }, 'Refresh'), felt({ blinks: true, scrolls: true }, 'Next view'), felt({ reloads: true }, 'Next view')]);
	assert.match(rebuilt.told, /picture "Ada" goes away and comes back/);
	assert.match(rebuilt.told, /built again where the original keeps it: image "Ada" in the header/);
	assert.match(jumpy.told, /"Always here"[^;]* goes away and comes back/);
	assert.match(jumpy.told, /the page scrolls by itself, 400 px and back/);
	assert.match(again.told, /the whole page is loaded again; the original stays in the page/);
});

test('fast hands: Escape pressed before the dialog has finished opening is dropped by the port', async () => {
	const { told } = await felt({ dropsFast: true }, 'New deal', false);
	assert.match(told, /Escape before it has opened -> .*ends with backdrop, dialog open; the original with nothing/);
	assert.doesNotMatch(told, /then press Escape ->/);
});

test('letters typed while the first results load and thrown away when they come are red, also when only a slow answer shows it', async () => {
	const { told } = await felt({ drops: true }, 'Search');
	assert.match(told, /while its results load -> .*what was typed is not all there: "an\w*", the original's "annabel"/);
	assert.doesNotMatch(told, /type "ann"/);
});

test('a range of boxes ticked with Shift on the original alone is red', async () => {
	const { told } = await felt({ noRange: true }, 'Rows');
	assert.match(told, /tick the first box, then the fourth with Shift held -> 1 more box is ticked by it; the original ticks 3/);
});

test('the check presses nothing before the press it times, also on a page that hears clicks before any other listener', async () => {
	const { told, feel } = await felt({ hearsFirst: true }, 'New deal');
	assert.equal(told, '');
	assert.deepEqual(feel.notCompared, []);
	assert.ok(feel.presses > 2);
});

test('a dialog that opens at once and fills in late and in pieces is red, with the steps of both sides', async () => {
	const { told } = await felt({ fillsInPieces: true }, 'New deal');
	assert.match(told, /press button "New deal"[^>]* -> .*fills in in 4 steps \([\d, ]+ ms; the last thing at \d{3} ms\), the original in 1 step \(\d+ ms;[^)]*\); last comes "Notes"/);
});

test('a count that is another because of what was pressed before is neither gone nor a control that cannot be used', async () => {
	const { told, feel } = await felt({ otherCount: true }, '1 task');
	assert.ok(feel.presses > 1);
	assert.deepEqual(feel.notCompared, []);
	assert.doesNotMatch(told, /gone from the page|cannot be used/);
});

test('a search that answers Enter late is red', async () => {
	const { told } = await felt({ deafEnter: true }, 'Search', false);
	assert.match(told, /type "ann" in searchbox "Search" and press Enter -> .*answers [45]\d\d ms later than the original/);
});

test('content elsewhere on the page, also below the window, that a press takes away is red', async () => {
	const { told } = await felt({ losesOther: true }, 'Show more');
	assert.match(told, /press button "Show more"[^>]* -> .*gone from the page, and the original keeps it: "Upcoming tasks"/);
});

test('a second quick tick that the port ignores is red', async () => {
	const { told } = await felt({ ticksOnce: true }, 'Rows', false);
	assert.match(told, /twice in a row -> .*1 more box is ticked by it; the original ticks 0/);
});

test('five quick presses on a menu button that end the other way round are red', async () => {
	const { told } = await felt({ deafClosing: true }, 'Account', false);
	assert.match(told, /press button "Account" five times in a row[^>]* -> .*ends with/);
	assert.doesNotMatch(told, /button "Account" twice in a row/);
});

test('Back pressed while the next page loads leads out of a port that moves its address late', async () => {
	const { told } = await felt({ movesLate: true }, 'Page two', false);
	assert.match(told, /press button "Page two", then go Back while it loads -> .*ends at the page before this one, out of the site; the original at \/;/);
});

test('a form that does not say what is missing, and a message that goes with the page while the original keeps it, are red', async () => {
	const { told } = await felt({ mute: true, dropsMessage: true }, 'Form', false);
	assert.match(told, /empty textbox "Title" and press button "Save note" -> .*does not say "Required"; the original does/);
	assert.match(told, /press link "Other notes" while the message shows -> .*the message is gone; the original still shows it/);
});

// The judge alone, on runs written by hand.
const scenario = (old: readonly FeelRun[], next: readonly FeelRun[], delays = old.map(() => 0)): FeelScenario => ({ control: 'button "Go"', steps: [{ label: 'press button "Go"' }], runs: old.map((o, i) => ({ delay: delays[i]!, old: [o], new: [next[i]!] })) });
const run = (first: number, last = first, more: Partial<FeelRun> = {}): FeelRun => ({ first, last, focus: 'button', url: '/', tracks: {}, kept: [], rebuilt: [], ...more });
const sees = (s: FeelScenario) => {
	const got = judgeStep(s, 0);
	return typeof got === 'object' ? got.sees : got;
};

test('one slow run, or a lateness nobody notices, is not red; the median of the repeats decides', () => {
	const old = [20, 25, 22, 21, 24].map((t) => run(t));
	assert.equal(sees(scenario(old, [30, 400, 35, 28, 40].map((t) => run(t)))), undefined);
	assert.equal(sees(scenario(old, [60, 65, 68, 62, 66].map((t) => run(t)))), undefined);
	assert.deepEqual(sees(scenario(old, [90, 95, 99, 88, 93].map((t) => run(t)))), ['answers 71 ms later than the original']);
	// Fewer than three runs a delay decide nothing about time.
	assert.equal(sees(scenario(old.slice(0, 2), [run(200), run(210)])), undefined);
});

test('a change that comes early or late by chance on the original too is not a late port', () => {
	// Measured on Atomic CRM's "Clear value", the original beside itself: finished at about 7 or about 170 ms on either side.
	const delays = [0, 100, 300, 0, 100, 300, 0, 100, 300];
	const old = [5, 175, 165, 9, 173, 4, 9, 156, 8].map((t) => run(5, t));
	assert.equal(sees(scenario(old, [172, 10, 176, 170, 157, 8, 171, 172, 8].map((t) => run(5, t)), delays)), undefined);
	assert.equal(sees(scenario(old, [5, 170, 176, 6, 157, 170, 7, 172, 8].map((t) => run(5, t)), delays)), undefined);
});

test('a finished change is late past 100 ms and a fifth of the original\'s own time', () => {
	const old = [900, 910, 905].map((t) => run(20, t));
	assert.equal(sees(scenario(old, [1060, 1070, 1075].map((t) => run(20, t)))), undefined);
	assert.deepEqual(sees(scenario(old, [1160, 1170, 1165].map((t) => run(20, t)))), ['is finished 260 ms later than the original']);
});

test('time that grows with the added delay is a wait for the network, also below the limits', () => {
	const delays = [0, 0, 0, 300, 300, 300];
	const old = delays.map(() => run(400));
	// Faster than the original with no delay, no later than it notices with 300 ms, and still waiting for it.
	const text = sees(scenario(old, delays.map((d) => run(130 + d)), delays));
	assert.deepEqual(text, ['the first change waits for the network, about 1 round trip; the original waits for none']);
	assert.equal(sees(scenario(delays.map((d) => run(20 + d)), delays.map((d) => run(25 + d)), delays)), undefined);
});

test('a layer\'s fade is read from the steps it is drawn in, and an image away for a moment is a blink', () => {
	assert.deepEqual(layerMove([[-1, 1, 0, 0, 9, 9, 1], [16, 1, 0, 0, 9, 9, 0.8], [33, 1, 0, 0, 9, 9, 0.3], [90, 0, 0, 0, 0, 0, 0]]), { way: 'closes', start: 16, end: 90, steps: 3 });
	assert.equal(layerMove([[-1, 1, 0, 0, 9, 9, 1], [16, 1, 0, 0, 9, 9, 0.8], [33, 1, 0, 0, 9, 9, 1]]), undefined);
	const blink = oddities({ tracks: { 'image:ada.png': [[-1, 1, 5, 5, 9, 9, 1], [16, 0, 0, 0, 0, 0, 0], [50, 1, 5, 5, 9, 9, 1]] } });
	assert.deepEqual([...blink.values()], ['picture "ada.png" goes away and comes back (34 ms)']);
	// A message that comes, goes and comes again.
	const twice = oddities({ tracks: { 'text:Saved': [[20, 1, 5, 5, 9, 9, 1], [40, 0, 0, 0, 0, 0, 0], [70, 1, 5, 5, 9, 9, 1]] } });
	assert.deepEqual([...twice.values()], ['"Saved" goes away and comes back (30 ms)']);
});

test('a dialog that slides in is not first drawn elsewhere, however few frames show it; a text further off than the original slides is', () => {
	const run = (from: number, frames: number): FeelRun => ({ first: 20, last: 150, tracks: { 'text:Type here': [...Array.from({ length: frames }, (_, i) => [20 + i * 30, 1, 5, 50 - from + (from * i) / frames, 90, 20, 1] as const), [150, 1, 5, 50, 90, 20, 1]] } });
	const step = (from: number): FeelScenario => ({ control: 'button "Search"', steps: [{ label: 'press button "Search"' }], runs: [5, 5, 5].map((frames) => ({ delay: 0, old: [run(11, frames)], new: [run(from, 2)] })) });
	assert.equal(judgeStep(step(11), 0), undefined);
	const far = judgeStep(step(40), 0);
	assert.ok(typeof far === 'object' && far.sees.some((s) => /"Type here" is first drawn 40 px from its place/.test(s)), JSON.stringify(far));
});

test('after Back the port may be nearer the place the person left than the original, not further; a range of boxes ticked on fewer rows is red', () => {
	const steps = [{ label: 'press link "Ann"' }, { label: 'go Back' }];
	const back = (old: number, next: number): FeelScenario => ({ control: 'link "Ann"', steps, runs: [0, 0, 0].map((delay) => ({ delay, old: [run(20, 20, { scroll: [800, 0, 0] }), run(20, 20, { scroll: [0, old, old] })], new: [run(20, 20, { scroll: [800, 0, 0] }), run(20, 20, { scroll: [0, next, next] })] })) });
	assert.equal(judgeStep(back(400, 800), 1), undefined);
	const far = judgeStep(back(800, 0), 1);
	assert.deepEqual(typeof far === 'object' && far.sees, ['ends scrolled to 0 px; the original to 800']);
	const range = (a: [number, number, number, number], b: [number, number, number, number]) => sees(scenario([0, 0, 0].map(() => run(20, 20, { boxes: a })), [0, 0, 0].map(() => run(20, 20, { boxes: b }))));
	assert.deepEqual(range([25, 1, 25, 4], [25, 1, 25, 2]), ['1 more box is ticked by it; the original ticks 3']);
	// Ticked before the press on one side alone, or another list by now: not the press's doing.
	assert.equal(range([19, 1, 19, 1], [18, 0, 18, 0]), undefined);
	assert.equal(range([19, 1, 25, 0], [18, 0, 25, 3]), undefined);
});

test('a control only the original can use is red, once; a page of them is told once', () => {
	const no = run(NaN, NaN, { failed: 'locator.click: Timeout 2500ms exceeded.' });
	const one = (name: string, next: FeelRun, old = run(20), fast = false): FeelScenario => ({ control: name, steps: [{ label: `press ${name}`, fast }], runs: [0, 100, 300].map((delay) => ({ delay, old: [old], new: [next] })) });
	const judged = (scenarios: FeelScenario[]) => judgeFeel('/', [{ viewport: 'desktop', leftOut: [], scenarios }]);
	const some = judged([one('A', no), one('A', no, run(20), true), one('B', run(20)), one('C', run(20)), one('D', run(20), run(20)), one('D', no, run(20), true)]);
	assert.deepEqual(some.feel.findings.map((f) => f.repeat), ['press A']);
	assert.equal(some.failures.length, 1);
	assert.equal(some.feel.notCompared.length, 1);
	// Not usable on the original either: nothing to compare with.
	assert.equal(judged([one('A', no, no)]).failures.length, 0);
	assert.deepEqual(judged(['A', 'B', 'C'].map((n) => one(n, no)).concat(one('D', run(20)))).failures.map((f) => f.actual), ["new: 3 of the page's 4 controls cannot be used; the original's can"]);
});

test('content is counted by the moments it comes in: what grows or fades frame by frame is one, and a moment under 50 ms from the last is none', () => {
	const at = (t: number, h = 20, o = 1): [number, number, number, number, number, number, number] => [t, 1, 5, 5, 90, h, o];
	const ats = (tracks: FeelRun['tracks']) => pieces({ tracks }).map((p) => p.at);
	assert.deepEqual(ats({ 'text:A': [at(10)], 'text:B': [at(40)], 'text:C': [at(200)], 'text:Old': [at(-1)] }), [10, 200]);
	// A dialog that zooms in, its words with it; then a line that makes it taller.
	assert.deepEqual(ats({ 'layer:dialog': [at(10, 50, 0.1), at(26, 60, 0.4), at(42, 70, 0.8), at(58, 80), at(300, 120)], 'text:A': [at(10, 12, 0.1), at(26, 16, 0.4), at(42, 20)] }), [10, 300]);
	// Moved or faded only.
	assert.deepEqual(ats({ 'text:A': [at(-1), [20, 1, 50, 5, 90, 20, 1], [40, 1, 50, 5, 90, 20, 0.5]] }), []);
	const fills = (times: number[]) => run(times[0]!, times.at(-1)!, { tracks: Object.fromEntries(times.map((t, i) => [`text:${i}`, [at(t)]])) });
	const both = (old: number[][], next: number[][]) => sees(scenario(old.map(fills), next.map(fills)));
	assert.deepEqual(both([[20], [22], [21]], [[20, 90], [22, 92], [21, 91]]), ['fills in in 2 steps (21, 91 ms; the last thing at 91 ms), the original in 1 step (21 ms; the last thing at 21 ms); last comes "1"']);
	// About 50 ms apart on both sides, or in steps now and then on the original too.
	assert.equal(both([[20, 68], [22, 70], [21, 69]], [[20, 73], [22, 75], [21, 74]]), undefined);
	assert.equal(both([[20, 90], [22], [21, 95]], [[20, 90], [22, 92], [21, 91]]), undefined);
});

test('steps of one control that show nothing new are told under the first', () => {
	const steps = [{ label: 'press button "Go"' }, { label: 'press button "Go" again' }];
	const o = [run(20), run(20)];
	const n = [run(200), run(210)];
	const { failures, feel } = judgeFeel('/', [{ viewport: 'desktop', leftOut: [], scenarios: [{ control: 'button "Go"', steps, runs: [0, 0, 0].map((delay) => ({ delay, old: o, new: n })) }] }]);
	assert.equal(failures.length, 1);
	assert.deepEqual(feel.findings[0]!.also, ['press button "Go"']);
});
