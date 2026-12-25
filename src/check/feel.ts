// How each press feels, the original and the port side by side: every control picked on the original is used on a page freshly
// opened on each side at the same moment, with the same delay added to every request, and read once a frame (feel-page.ts).
// No request is routed through the checker: routing turns the browser's cache off, and a picture that is only drawn again would
// then be fetched again.
import type { Browser, CDPSession, Locator, Page } from 'playwright';
import { answeredOrigins, contextOptions, sharedAnswer, writeReason, type SideEnv } from './browser.ts';
import { DESTRUCTIVE } from './destructive.ts';
import { DELAYS, judgeStep, newWords, noticesAtEnd, PATIENCE, ticks, times, type FeelRow, type FeelRun, type FeelScenario, type FeelStep } from './feel-compare.ts';
import { installFeel, type FeelWindow, type PageLook } from './feel-page.ts';
import { setRouting, shellRoute, shownUrl } from './hash-routes.ts';
import { sleep } from './infrastructure.ts';
import { describeTarget } from './journeys-compare.ts';
import { candidates, isLayout, locate, pool, snapshotName, type Candidate, type Target } from './journeys.ts';
import { registerStructure } from './structure.ts';
import { recordSwapShots } from './swap-frames.ts';
import { blockedHosts } from './trackers.ts';
import type { Viewport } from './types.ts';

export interface FeelOptions {
	/** One width, the page's first few controls, two delays: about a minute. */
	readonly quick?: boolean;
	/** At most this many controls a page and width. */
	readonly controls?: number;
	/** Controls used at once, each in its own pages. */
	readonly lanes?: number;
	/** Hosts kept from loading. */
	readonly blocked?: readonly string[];
	/** Told each page and width as it ends. */
	readonly log?: (line: string) => void;
	/** Told each round as it ends, for timing the stage itself. */
	readonly trace?: (line: string) => void;
	/** Shared header and sidebar controls an earlier route of the run already used, by width and role. */
	readonly shared?: Set<string>;
}

const CARD_NAME = 40;
const CONTROLS = 12;
const QUICK_CONTROLS = 5;
const LANES = 3;
const ROUNDS = 3;
const MORE_ROUNDS = 5;
const ACT_MS = 2_500;
/** A step is over once nothing has changed and nothing was asked for this long. */
const STILL_MS = 350;
/** A search field asks a while after the last letter: half a second is common. */
const TYPED_STILL_MS = 750;
const STEP_CAP_MS = 6_000;
/** What a person does without waiting for an answer: about as fast as two presses in a row come. */
const FAST_MS = 80;
const TYPED = 'ann';
/** Typed on without waiting: the first letters, and once their results are asked for the rest, a letter every TYPING_MS, so the answer comes between two. */
const TYPED_ON = 'annabel';
const FIRST_LETTERS = 2;
const TYPING_MS = 120;
/** The longest a search field is waited for to ask for its results before typing goes on. */
const PAUSE_MS = 1_000;
const LAYERS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], dialog[open]';

type Act =
	| { readonly do: 'press'; readonly target: Target; readonly inLayer?: true }
	| { readonly do: 'twice'; readonly target: Target; /** How many presses, two when not said. */ readonly times?: number }
	| { readonly do: 'key'; readonly key: string }
	| { readonly do: 'outside'; readonly x: number; readonly y: number }
	| { readonly do: 'type'; readonly target: Target; readonly text: string; readonly pause?: true; readonly enter?: true }
	| { readonly do: 'back' | 'forward' }
	| { readonly do: 'drag'; readonly target: Target; readonly by: readonly [number, number] }
	| { readonly do: 'empty'; readonly field: Target; readonly target: Target }
	| { readonly do: 'range'; readonly to: number }
	| { readonly do: 'then'; readonly target: Target; readonly next: Target | 'Escape' | 'Back' };

interface Step extends FeelStep {
	readonly act: Act;
}

interface Plan {
	readonly control: string;
	readonly steps: readonly Step[];
}

interface Visit {
	readonly page: Page;
	/** Added to each request now, in ms. */
	latency: number;
	readonly cdp: CDPSession;
	readonly inflight: () => number;
	/** The last time a request began or ended. */
	readonly asked: () => number;
	readonly requests: { at: number; what: string }[];
	close(): Promise<void>;
}

/** Other sites a page reads data of without the app's credentials (a widget's API, often limited in how often it answers): asked once a run, as the other stages do. */
const widgets = new Set<string>();
const SIGNED = /^(authorization|cookie|api-?key|x-api-?key)$/i;
const foreign = (r: { url: string; method: string; headers: Record<string, string> }, type: string | undefined, own: string) => r.method === 'GET' && (type === 'XHR' || type === 'Fetch') && new URL(r.url).origin !== own && !Object.keys(r.headers).some((h) => SIGNED.test(h));

const short = (error: unknown) => (error as Error).message.split('\n')[0]!.slice(0, 160);
const at = (url: string) => { const u = new URL(url); return u.pathname + u.search; };

async function visit(browser: Browser, env: SideEnv, route: string, viewport: Viewport, options: FeelOptions): Promise<Visit> {
	await registerStructure();
	const context = await browser.newContext({ ...contextOptions(viewport, env.freeze), reducedMotion: 'no-preference', ...(env.storageState ? { storageState: env.storageState } : {}), ...(env.userAgent ? { userAgent: env.userAgent } : {}) });
	env.scope?.track(context);
	if (env.cookies?.length) await context.addCookies(env.cookies.map((c) => ({ ...c, url: env.origin })));
	await context.addInitScript(installFeel);
	const page = await context.newPage();
	setRouting(page, env.routing);
	page.on('dialog', (d) => void d.dismiss().catch(() => {}));
	context.on('page', (other) => void (other !== page && other.close().catch(() => {})));
	const cdp = await context.newCDPSession(page);
	const own = new URL(env.origin).origin;
	const open = new Set<string>();
	const files = new Set<string>();
	const requests: { at: number; what: string }[] = [];
	let asked = Date.now();
	await cdp.send('Network.enable');
	cdp.on('Network.requestWillBeSent', (r) => {
		if (!/^https?:/.test(r.request.url) || r.type === 'EventSource' || r.type === 'Ping') return;
		open.add(r.requestId);
		if (/^(Script|Stylesheet|Image|Font)$/.test(r.type ?? '')) files.add(r.requestId);
		asked = Date.now();
		const url = new URL(r.request.url);
		if (foreign(r.request, r.type, own)) widgets.add(url.origin);
		requests.push({ at: r.wallTime * 1000, what: `${r.request.method} ${url.origin === new URL(env.origin).origin ? '' : url.origin}${url.pathname}` });
	});
	const over = (r: { requestId: string }) => {
		if (open.delete(r.requestId)) asked = Date.now();
	};
	cdp.on('Network.loadingFinished', over);
	cdp.on('Network.loadingFailed', over);
	// The browser does not always tell of a file's end, a preloaded module's above all: its answer, or the page's load, is the end.
	cdp.on('Network.responseReceived', (r) => void (files.has(r.requestId) && over(r)));
	page.on('load', () => files.forEach((requestId) => over({ requestId })));
	const hosts = options.blocked ?? blockedHosts();
	await cdp.send('Network.setBlockedURLs', { urls: hosts.flatMap((h) => [`*://${h}/*`, `*://*.${h}/*`]) }).catch(() => {});
	const asks = [...new Set([...widgets, ...answeredOrigins()])].filter((o) => o !== own);
	if (!env.sendWrites || env.headers || asks.length) {
		cdp.on('Fetch.requestPaused', async (r) => {
			if (foreign(r.request, r.resourceType, own)) {
				const [got] = await Promise.all([sharedAnswer(r.request.url, r.request.headers), sleep(v.latency)]);
				if (got) {
					const headers = Object.entries({ ...got.headers, 'access-control-allow-origin': r.request.headers.Origin ?? r.request.headers.origin ?? own }).map(([name, value]) => ({ name, value: value.replaceAll('\n', ', ') }));
					return void cdp.send('Fetch.fulfillRequest', { requestId: r.requestId, responseCode: got.status, responseHeaders: headers, body: got.body.toString('base64') }).catch(() => {});
				}
			}
			const url = new URL(r.request.url);
			const reason = env.sendWrites ? undefined : writeReason(r.request.method, url, env.origin, env.writeFacts, r.request.headers);
			const document = r.resourceType === 'Document';
			const answer = reason
				? cdp.send('Fetch.fulfillRequest', { requestId: r.requestId, responseCode: document ? 200 : 204, responseHeaders: [{ name: 'access-control-allow-origin', value: '*' }, ...(document ? [{ name: 'content-type', value: 'text/html' }] : [])] })
				: cdp.send('Fetch.continueRequest', { requestId: r.requestId, ...(env.headers && url.origin === own ? { headers: Object.entries({ ...r.request.headers, ...env.headers }).map(([name, value]) => ({ name, value })) } : {}) });
			answer.catch(() => {});
		});
		await cdp.send('Fetch.enable', { patterns: env.headers ? [{ urlPattern: '*' }] : !env.sendWrites ? (['Document', 'XHR', 'Fetch'] as const).map((resourceType) => ({ urlPattern: '*', resourceType })) : asks.flatMap((o) => (['XHR', 'Fetch'] as const).map((resourceType) => ({ urlPattern: `${o}/*`, resourceType }))) });
	}
	const v: Visit = { page, latency: 0, cdp, inflight: () => open.size, asked: () => asked, requests, close: () => context.close().catch(() => {}) };
	try {
		const path = new URL(route, env.origin);
		await page.goto(shellRoute(path.pathname, env.routing) ? `${own}/#${path.pathname}${path.search}` : path.href, { waitUntil: 'load' });
		await atRest(v);
	} catch (error) {
		await v.close();
		throw error;
	}
	return v;
}

/** Loaded, with no request open and the page unchanged for a while. */
async function atRest(v: Visit): Promise<void> {
	const until = Date.now() + 8_000;
	let was = '';
	let since = Date.now();
	while (Date.now() < until) {
		const now = await v.page.evaluate(() => `${document.readyState}|${document.getElementsByTagName('*').length}|${document.body?.innerText.length}|${document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity).length}`).catch(() => String(Math.random()));
		if (now !== was || v.inflight()) since = Date.now();
		was = now;
		if (Date.now() - since >= 400 && Date.now() - v.asked() >= 400) return;
		await sleep(50);
	}
}

const slowed = (v: Visit, latency: number) => ((v.latency = latency), v.cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: -1, uploadThroughput: -1 }));

const find = (page: Page, target: Target, inLayer?: boolean): Locator => (inLayer ? page.locator(LAYERS).filter({ visible: true }).last().getByRole(target.role as 'button', { name: target.name, exact: true }).nth(target.nth) : locate(page, target));

/** The control, or the one of its kind whose name differs in a number only: "1 task" is "0 tasks" where an earlier press left other data. */
async function found(page: Page, target: Target, inLayer?: boolean): Promise<Locator> {
	const own = find(page, target, inLayer);
	if (!/\d/.test(target.name) || target.structure || inLayer || (await own.waitFor({ state: 'attached', timeout: ACT_MS }).then(() => true, () => false))) return own;
	const like = page.getByRole(target.role as 'button', { name: new RegExp(`^${target.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\d+ (\p{L}+?)s?(?!\p{L})/gu, '\\d+ $1s?').replace(/(?<!\\)\d+/g, '\\d+')}$`, 'u') });
	return (await like.count()) === 1 ? like : own;
}

async function middle(page: Page, control: Locator, touch: boolean): Promise<{ x: number; y: number }> {
	// Not Playwright's trial click: a page that listens on the window from its first script hears it, and Atomic CRM's port
	// opened its dialog by it before the press that is timed.
	await control.scrollIntoViewIfNeeded({ timeout: ACT_MS });
	const by = Date.now() + ACT_MS;
	for (let was = ''; ; await sleep(30)) {
		const box = await control.boundingBox({ timeout: ACT_MS });
		const at = box && box.width > 0 && box.height > 0 ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : undefined;
		const now = JSON.stringify(box);
		// At rest, not disabled, and nothing else on top of it there.
		const free = at && now === was && (await control.evaluate((e, p) => {
			const top = document.elementFromPoint(p.x, p.y);
			const label = top?.closest('label') as HTMLLabelElement | null | undefined;
			return !e.matches(':disabled') && !!top && (e.contains(top) || top.contains(e) && top.localName !== 'body' && top.localName !== 'html' && getComputedStyle(e).pointerEvents !== 'none' && top.closest('a,button,label') === top || label?.control === e);
		}, at, { timeout: ACT_MS }));
		if (at && free) {
			if (!touch) await page.mouse.move(at.x, at.y);
			return at;
		}
		if (Date.now() > by) throw new Error(at ? 'locator.click: something else lies over it' : 'locator.click: it is not shown');
		was = now;
	}
}

/** Does one act and reads what the page showed from the press until it was still. */
async function perform(v: Visit, act: Act, delay: number, touch: boolean): Promise<FeelRun> {
	const { page } = v;
	try {
		await slowed(v, delay);
		const press = (p: { x: number; y: number }) => (touch ? page.touchscreen.tap(p.x, p.y) : page.mouse.click(p.x, p.y));
		let own: Locator | undefined;
		let go: () => Promise<unknown>;
		if (act.do === 'press' || act.do === 'twice') {
			own = await found(page, act.target, act.do === 'press' && act.inLayer);
			const p = await middle(page, own, touch);
			go = act.do === 'press' ? () => press(p) : async () => {
				await press(p);
				for (let i = 1; i < (act.times ?? 2); i++) await sleep(FAST_MS), await press(p);
			};
		} else if (act.do === 'then') {
			own = await found(page, act.target);
			const { next } = act;
			const second = typeof next === 'string' ? undefined : await middle(page, await found(page, next as Target), touch);
			const p = await middle(page, own, touch);
			go = async () => (await press(p), await sleep(FAST_MS), await (second ? press(second) : next === 'Back' ? page.evaluate(() => void setTimeout(() => history.back())).catch(() => {}) : page.keyboard.press('Escape')));
		} else if (act.do === 'empty') {
			await find(page, act.field).fill('', { timeout: ACT_MS });
			await atRest(v);
			own = await found(page, act.target);
			const p = await middle(page, own, touch);
			go = () => press(p);
		} else if (act.do === 'range') {
			const boxes = page.getByRole('checkbox').filter({ visible: true });
			await boxes.first().click({ timeout: ACT_MS });
			await atRest(v);
			own = boxes.nth(act.to);
			const p = await middle(page, own, false);
			go = async () => (await page.keyboard.down('Shift'), await press(p), await page.keyboard.up('Shift'));
		} else if (act.do === 'key') go = () => page.keyboard.press(act.key);
		else if (act.do === 'outside') {
			if (!touch) await page.mouse.move(act.x, act.y);
			go = () => press(act);
		} else if (act.do === 'type') {
			own = await found(page, act.target);
			await press(await middle(page, own, touch));
			await atRest(v);
			if (act.enter) await page.keyboard.insertText(act.text);
			go = async () => {
				// Enter is what is timed: the letters are in before the recorder is armed.
				if (act.enter) return page.keyboard.press('Enter');
				if (!act.pause) return page.keyboard.type(act.text, { delay: FAST_MS });
				// The rest comes while the answer to the first letters is on its way.
				const asked = v.requests.length;
				await page.keyboard.type(act.text.slice(0, FIRST_LETTERS), { delay: FAST_MS });
				for (const until = Date.now() + PAUSE_MS; Date.now() < until && v.requests.length === asked; ) await sleep(10);
				await page.keyboard.type(act.text.slice(FIRST_LETTERS), { delay: TYPING_MS });
			};
		} else if (act.do === 'drag') {
			own = await found(page, act.target);
			const p = await middle(page, own, false);
			go = async () => {
				await page.mouse.down();
				for (let i = 1; i <= 15; i++) {
					await page.mouse.move(p.x + (act.by[0] * i) / 15, p.y + (act.by[1] * i) / 15);
					await sleep(16);
				}
				await sleep(150);
				await page.mouse.up();
			};
		} else {
			const way = act.do === 'back' ? -1 : 1;
			go = () => page.evaluate((n) => ((window as unknown as FeelWindow).__mmFeel!.start(), setTimeout(() => history.go(n))), way);
		}
		// What the pointer over the control changes is over before the press.
		await sleep(150);
		if (own) await own.evaluate((e) => (window as unknown as FeelWindow).__mmFeel!.arm(e), undefined, { timeout: ACT_MS });
		else await page.evaluate(() => (window as unknown as FeelWindow).__mmFeel!.arm());
		await sleep(120);
		const from = Date.now();
		await go();
		const pressedFor = Date.now() - from;
		while (Date.now() - from < STEP_CAP_MS + pressedFor) {
			await sleep(40);
			// Back past the page the visit began on: the person is out of the site.
			if (page.url() === 'about:blank') return { url: 'the page before this one, out of the site', tracks: {}, first: Date.now() - from, last: Date.now() - from };
			const s = await page.evaluate(() => (window as unknown as FeelWindow).__mmFeel?.state()).catch(() => undefined);
			if (!s?.pressed || v.inflight() || Date.now() - v.asked() < (act.do === 'type' ? TYPED_STILL_MS : 200)) continue;
			if (s.changed ? s.since >= (act.do === 'type' ? TYPED_STILL_MS : STILL_MS) : s.elapsed >= PATIENCE) break;
		}
		const look = await page.evaluate(() => (window as unknown as FeelWindow).__mmFeel!.read());
		const requests = v.requests.filter((r) => r.at >= look.pressedAt - 1).slice(0, 8).map((r) => [Math.round(r.at - look.pressedAt), r.what] as const);
		return { ...look, url: at(shownUrl(page)), requests };
	} catch (error) {
		return { failed: short(error) };
	}
}

const layersOpen = (look: FeelRun) => Object.entries(look.tracks ?? {}).filter(([k, s]) => /^layer:(dialog|alertdialog|menu|listbox)$/.test(k) && (s.at(-1)?.[1] ?? 0) > 0).map(([k]) => k.slice(6));

/** A point off every open layer and over no link or button, for the press outside. */
const outside = (layers: string) => {
	const boxes = [...document.querySelectorAll(layers)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect());
	const [w, h] = [innerWidth, innerHeight];
	for (const [x, y] of [[15, h / 2], [w - 25, h / 2], [w / 2, h - 12], [w / 2, 12], [15, h - 15], [w - 25, h - 15]] as const) {
		if (boxes.some((b) => x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4)) continue;
		if (!document.elementFromPoint(x, y)?.closest('a, button, input, select, textarea, [role="button"], label')) return { x, y };
	}
	return null;
};

const CLOSE = /^(close|dismiss|×|x)$/i;
const CANCEL = /^(cancel|discard|back|no)\b/i;
const SAVE = /^(save|submit|apply|ok|done|update|create|add)\b/i;
const SENDS = /^(save|submit|update|create|add|send|continue|log ?in|sign ?(in|up)|reset|launch)\b/i;
const SEARCH = /search|filter|find/i;
const TEXT = new Set(['textbox', 'searchbox']);

/** A control in words; one without a name by its place among its kind. */
const named = (t: Target) => (t.name ? describeTarget(t) : `${t.role} with no name, number ${t.nth + 1} of the page`);

/** What using the control on the original shows it to be, and so the steps to compare. */
async function plan(browser: Browser, env: SideEnv, route: string, viewport: Viewport, c: Candidate, beside: Target | undefined, options: FeelOptions): Promise<Plan[] | string> {
	const touch = viewport.isMobile;
	const what = named(c.target);
	const said = `${touch ? 'tap' : 'press'} ${what}`;
	const v = await visit(browser, env, route, viewport, options);
	try {
		const press: Step = { label: said, act: { do: 'press', target: c.target } };
		if (TEXT.has(c.target.role) || (c.target.role === 'combobox' && SEARCH.test(c.target.name) && c.type !== undefined)) {
			const step: Step = { label: `type "${TYPED}" in ${what}`, act: { do: 'type', target: c.target, text: TYPED } };
			const got = await perform(v, step.act, 0, touch);
			if (got.failed) return got.failed;
			const asks = got.requests?.some(([, r]) => r.startsWith('GET'));
			// Enter soon after the last letter, before a search that waits for the person to stop has begun. In another field it sends a form.
			const entered: Plan[] = options.quick || !(c.target.role === 'searchbox' || SEARCH.test(c.target.name)) ? [] : [{ control: what, steps: [{ label: `type "${TYPED}" in ${what} and press Enter`, act: { do: 'type', target: c.target, text: TYPED, enter: true } as Act }] }];
			return [{ control: what, steps: [step] }, ...entered, ...(asks ? [{ control: what, steps: [{ label: `type "${TYPED_ON.slice(0, FIRST_LETTERS)}" in ${what} and "${TYPED_ON.slice(FIRST_LETTERS)}" while its results load`, fast: true, act: { do: 'type', target: c.target, text: TYPED_ON, pause: true } as Act }] }] : [])];
		}
		const start = at(shownUrl(v.page));
		const got = await perform(v, press.act, 0, touch);
		if (got.failed) return got.failed;
		if (times(got, false).first === undefined) return 'nothing answers it on the original';
		const twice: Plan = { control: what, steps: [{ label: `${said} twice in a row`, fast: true, act: { do: 'twice', target: c.target } }] };
		/** A press that shows a message, and another page gone to while it shows. */
		const after = (look: FeelRun, steps: readonly Step[]): Plan[] => (beside && !options.quick && noticesAtEnd(look).length ? [{ control: what, steps: [...steps, { label: `${touch ? 'tap' : 'press'} ${describeTarget(beside)} while the message shows`, words: true, act: { do: 'press', target: beside } }] }] : []);
		const moved: Plan[] = [];
		const opened = layersOpen(got);
		if (opened.length) {
			const steps: Step[] = [press];
			const kind = opened.includes('dialog') || opened.includes('alertdialog') ? 'dialog' : opened[0]!;
			const again = async () => {
				const r = await perform(v, press.act, 0, touch);
				return !r.failed && layersOpen(r).length > 0;
			};
			/** Tries a way to close on the original; only one that closes there is compared. */
			const close = async (label: string, act: Act): Promise<boolean> => {
				const r = await perform(v, act, 0, touch);
				if (r.failed || layersOpen(r).length) return false;
				steps.push({ label, repeat: `${said}, then ${label}`, act });
				moved.push(...after(r, [press, { label, act }]));
				return true;
			};
			let open = true;
			const reopened = async () => {
				if (open) return true;
				open = await again();
				if (open) steps.push({ ...press, label: `${said} again`, repeat: `${said}, close it and ${said} again` });
				return open;
			};
			const buttons = async () => {
				const out: Target[] = [];
				for (const b of await v.page.locator(LAYERS).filter({ visible: true }).last().getByRole('button').all()) {
					const name = snapshotName(((await b.ariaSnapshot({ timeout: ACT_MS }).catch(() => '')) || '').split('\n')[0] ?? '');
					if (name && !DESTRUCTIVE.test(name) && !out.some((t) => t.name === name)) out.push({ role: 'button', name, nth: 0 });
				}
				return out;
			};
			const inside = await buttons();
			const point = await v.page.evaluate(outside, LAYERS);
			const ways: [string, Act][] = [['press Escape', { do: 'key', key: 'Escape' }]];
			if (point) ways.push([`press beside the ${kind}`, { do: 'outside', ...point }]);
			for (const re of kind === 'dialog' ? [CLOSE, CANCEL, ...(env.sendWrites ? [SAVE] : [])] : []) {
				const b = inside.find((t) => re.test(t.name));
				if (b) ways.push([`press "${b.name}" in the ${kind}`, { do: 'press', target: b, inLayer: true }]);
			}
			if (kind !== 'dialog') {
				const items = await v.page.locator(LAYERS).filter({ visible: true }).last().getByRole(kind === 'listbox' ? 'option' : 'menuitem').all();
				for (const [i, item] of items.entries()) {
					const name = snapshotName(((await item.ariaSnapshot({ timeout: ACT_MS }).catch(() => '')) || '').split('\n')[0] ?? '');
					if (!name || DESTRUCTIVE.test(name) || (i === 0 && items.length > 1 && kind === 'listbox')) continue;
					ways.push([`choose "${name}"`, { do: 'press', target: { role: kind === 'listbox' ? 'option' : 'menuitem', name, nth: 0 }, inLayer: true }]);
					break;
				}
			}
			for (const [label, act] of ways.slice(0, options.quick ? 2 : 6)) {
				if (!(await reopened())) break;
				if (await close(label, act)) open = false;
				// Not closed by it on the original, or it is something else now: the ways left start from a page of its own.
				else if (!layersOpen(await perform(v, { do: 'key', key: 'Escape' }, 0, touch)).length) break;
			}
			if (at(shownUrl(v.page)) !== start && steps.length > 1) steps.push({ label: 'go Back', act: { do: 'back' } });
			const fast: Plan[] = options.quick ? [] : [twice, { control: what, steps: [{ label: `${said} and Escape before it has opened`, fast: true, act: { do: 'then', target: c.target, next: 'Escape' } }] }];
			// An impatient person's many presses: a menu that drops one of them ends the other way round.
			if (!options.quick && kind !== 'dialog') fast.push({ control: what, steps: [{ label: `${said} five times in a row`, fast: true, act: { do: 'twice', target: c.target, times: 5 } }] });
			return [{ control: what, steps }, ...fast, ...moved.slice(0, 1)];
		}
		if (at(got.url ? new URL(got.url, env.origin).href : v.page.url()) !== start) {
			const steps: Step[] = [press, { label: 'go Back', act: { do: 'back' } }, { label: 'go Forward', act: { do: 'forward' } }];
			const other = beside && !options.quick ? [{ control: what, steps: [{ label: `${said}, then ${describeTarget(beside)} while it loads`, fast: true, act: { do: 'then', target: c.target, next: beside } as Act }] }] : [];
			const back = options.quick ? [] : [{ control: what, steps: [{ label: `${said}, then go Back while it loads`, fast: true, act: { do: 'then', target: c.target, next: 'Back' } as Act }] }];
			return [{ control: what, steps }, ...other, ...back];
		}
		return [{ control: what, steps: [press, { ...press, label: `${said} again` }] }, ...(options.quick ? [] : [twice]), ...after(got, [press])];
	} finally {
		await v.close();
	}
}

const DRAGGED = '[draggable="true"], [data-rfd-draggable-id], [data-rbd-draggable-id], [aria-roledescription*="drag" i], [aria-roledescription*="sortable" i]';

/** The first thing that can be dragged, and the way to the column or row beside it. */
async function dragPlan(browser: Browser, env: SideEnv, route: string, viewport: Viewport, options: FeelOptions): Promise<Plan[]> {
	if (viewport.isMobile) return [];
	const v = await visit(browser, env, route, viewport, options);
	try {
		const found = await v.page.evaluate((sel) => {
			const all = [...document.querySelectorAll(sel)].filter((e) => e.checkVisibility() && !e.querySelector(sel)).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.top >= 0 && r.bottom <= innerHeight && r.width > 20);
			const a = all[0];
			if (!a) return null;
			const b = all.find(({ r }) => Math.abs(r.left - a.r.left) > a.r.width / 2) ?? all.find((x) => x !== a);
			const text = (a.e.textContent ?? '').replace(/\s+/g, ' ').trim();
			const leaf = [...a.e.querySelectorAll('*')].find((x) => !x.childElementCount && (x.textContent ?? '').trim());
			return b && text ? { name: (leaf?.textContent ?? text).replace(/\s+/g, ' ').trim().slice(0, 80), by: [b.r.left + b.r.width / 2 - (a.r.left + a.r.width / 2), b.r.top - a.r.top + 10] as const } : null;
		}, DRAGGED);
		if (!found) return [];
		const target: Target = { role: 'clickable', name: found.name, nth: 0 };
		const step: Step = { label: `drag "${found.name}" ${Math.round(Math.abs(found.by[0]) > 20 ? found.by[0] : found.by[1])} px ${Math.abs(found.by[0]) > 20 ? 'across' : 'down'} and drop it`, act: { do: 'drag', target, by: found.by } };
		const got = await perform(v, step.act, 0, false);
		return got.failed || times(got, false).first === undefined ? [] : [{ control: `"${found.name}"`, steps: [step] }];
	} finally {
		await v.close();
	}
}

/** One of each role in turn, so a page of many buttons still has its link and its field used. */
function byTurns(all: readonly Candidate[]): Candidate[] {
	const turn = new Map<string, number>();
	const placed = all.map((c) => {
		const n = turn.get(c.target.role) ?? 0;
		turn.set(c.target.role, n + 1);
		return { c, n };
	});
	return placed.sort((a, b) => a.n - b.n).map(({ c }) => c);
}

const RANGE = 3;

/** The page's form sent with its first field empty: what it says about it. Compared only where the original says something and stays. */
async function emptyPlan(browser: Browser, env: SideEnv, route: string, viewport: Viewport, all: readonly Candidate[], options: FeelOptions): Promise<Plan[]> {
	const field = all.find((c) => c.target.role === 'textbox' && c.target.name && !SEARCH.test(c.target.name) && !isLayout(c) && !c.covered)?.target;
	const named = all.filter((c) => c.target.role === 'button' && SENDS.test(c.target.name) && !isLayout(c) && !c.covered && !c.destructive).map((c) => c.target);
	if (!field || !named.length) return [];
	const v = await visit(browser, env, route, viewport, options);
	try {
		const start = at(shownUrl(v.page));
		// The button that sends the field's own form: Epic Stack's note form has its "Submit" outside, and in it "Add image", which sends it unchecked (formnovalidate).
		const input = await find(v.page, field).elementHandle({ timeout: ACT_MS });
		let target = named[0]!;
		for (const t of named) {
			if (!(await find(v.page, t).evaluate((b, i) => b instanceof HTMLButtonElement && b.type === 'submit' && !b.formNoValidate && !!b.form && b.form === (i as HTMLInputElement).form, input, { timeout: ACT_MS }).catch(() => false))) continue;
			target = t;
			break;
		}
		const step: Step = { label: `empty ${describeTarget(field)} and ${viewport.isMobile ? 'tap' : 'press'} ${describeTarget(target)}`, words: true, act: { do: 'empty', field, target } };
		const got = await perform(v, step.act, 0, viewport.isMobile);
		return got.failed || got.url !== start || !newWords(got).length ? [] : [{ control: describeTarget(target), steps: [step] }];
	} finally {
		await v.close();
	}
}

/** A list of boxes that ticks a run of them on Shift: the first and the fourth are pressed. */
async function rangePlan(browser: Browser, env: SideEnv, route: string, viewport: Viewport, options: FeelOptions): Promise<Plan[]> {
	if (viewport.isMobile) return [];
	const v = await visit(browser, env, route, viewport, options);
	try {
		if ((await v.page.getByRole('checkbox').filter({ visible: true }).count()) <= RANGE) return [];
		const step: Step = { label: 'tick the first box, then the fourth with Shift held', act: { do: 'range', to: RANGE } };
		const got = await perform(v, step.act, 0, false);
		return got.failed || (ticks(got) ?? 0) < 2 ? [] : [{ control: 'the list of boxes', steps: [step] }];
	} finally {
		await v.close();
	}
}

/** The controls of a page a person meets, one of each group of alike ones, its own before the shared header's. */
function picked(all: readonly Candidate[], viewport: Viewport, options: FeelOptions, role: string): { take: Candidate[]; leftOut: string[] } {
	const leftOut: string[] = [];
	const groups = new Map<string, number>();
	const take: Candidate[] = [];
	for (const c of [...all].sort((a, b) => b.importance - a.importance)) {
		if (c.covered) continue;
		const what = describeTarget(c.target);
		if (c.destructive) {
			leftOut.push(`${what}: it ends the session or deletes`);
			continue;
		}
		// A card is named by all it says: the cards of a board or list are alike, and one stands for them.
		const card = !isLayout(c) && c.target.name.length > CARD_NAME;
		const key = c.group ?? `${c.region}|${c.target.role}|${card ? 'a card' : c.target.name}`;
		const n = groups.get(key) ?? 0;
		groups.set(key, n + 1);
		if (n >= (isLayout(c) && c.target.role === 'link' ? 2 : 1)) continue;
		const text = TEXT.has(c.target.role);
		if (text && !SEARCH.test(c.target.name) && c.target.role !== 'searchbox') {
			// One field a page stands for its plain fields.
			if (groups.has('field')) continue;
			groups.set('field', 1);
		}
		if (isLayout(c)) {
			const known = `${viewport.name}|${role}|${c.signature}`;
			if (options.shared?.has(known)) continue;
			options.shared?.add(known);
		}
		take.push(c);
	}
	const most = options.controls ?? (options.quick ? QUICK_CONTROLS : CONTROLS);
	// Every other one of what is left is the header's or sidebar's, so a full page does not leave them out.
	const mine = byTurns(take.filter((c) => !isLayout(c)));
	const layout = byTurns(take.filter(isLayout));
	const kept = new Set([...layout.slice(0, Math.max(options.quick ? 1 : 2, most - mine.length)), ...mine].slice(0, most));
	for (const c of take) if (!kept.has(c)) leftOut.push(`${describeTarget(c.target)}: over ${most} controls a page`);
	return { take: [...kept], leftOut };
}

async function once(browser: Browser, env: SideEnv, route: string, viewport: Viewport, steps: readonly Step[], delay: number, options: FeelOptions, film?: number): Promise<{ runs: FeelRun[]; shots?: { at: number; png: Buffer }[] }> {
	let v: Visit;
	try {
		v = await visit(browser, env, route, viewport, options);
	} catch (error) {
		return { runs: steps.map(() => ({ failed: short(error) })) };
	}
	try {
		const runs: FeelRun[] = [];
		for (const [k, s] of steps.entries()) {
			const stop = film === k ? await recordSwapShots(v.page, () => 0) : undefined;
			const run = await perform(v, s.act, delay, viewport.isMobile);
			runs.push(run);
			if (stop) return { runs, shots: (await stop()).map((f) => ({ ...f, at: f.at - (run.pressedAt ?? 0) })) };
			if (run.failed) break;
		}
		return { runs };
	} finally {
		await v.close();
	}
}

/** The moments worth a picture: the press, each side's first and last change, and when something went away or came back on the port. */
function offsets(old: FeelRun, next: FeelRun): number[] {
	const [a, b] = [times(old, false), times(next, false)];
	const gone = Object.entries((next.tracks ?? {}) as PageLook['tracks']).filter(([k]) => /^(image|text|blank|spinner):/.test(k)).flatMap(([, stays]) => (stays.length > 2 ? stays.filter((s) => s[0] >= 0).slice(0, 2).map((s) => s[0]) : []));
	const all = [0, a.first, a.last, b.first, b.last, ...gone.slice(0, 2)].filter((x): x is number => x !== undefined).map((x) => Math.round(x) + (x ? 20 : 0)).sort((x, y) => x - y);
	return all.filter((x, i) => !i || x - all[i - 1]! >= 15).slice(0, 7);
}

export async function observeFeel(browser: Browser, sides: { readonly old: SideEnv; readonly new: SideEnv }, route: string, viewports: readonly Viewport[], options: FeelOptions = {}, role = ''): Promise<FeelRow[]> {
	const rows: FeelRow[] = [];
	const lanes = options.lanes ?? LANES;
	const delays = options.quick ? [DELAYS[0]!, DELAYS.at(-1)!] : DELAYS;
	for (const viewport of options.quick ? viewports.slice(0, 1) : viewports) {
		const began = Date.now();
		const v = await visit(browser, sides.old, route, viewport, options);
		const landed = at(shownUrl(v.page));
		const known = `page|${viewport.name}|${role}|${landed}`;
		// Signed out, most pages lead to the login: it is used once a run.
		if (options.shared?.has(known) && landed !== route) {
			await v.close();
			rows.push({ viewport: viewport.name, scenarios: [], leftOut: [`the page: it leads to ${landed}, already used in this run`] });
			continue;
		}
		options.shared?.add(known);
		const all = await candidates(v.page, new URL(sides.old.origin).origin).finally(() => v.close());
		options.trace?.(`${all.length} controls found at ${viewport.name}`);
		const { take, leftOut } = picked(all, viewport, options, role);
		const links = all.filter((c) => c.target.role === 'link' && !c.covered && !c.destructive);
		const beside = (c: Candidate) => links.find((l) => l.region === c.region && l.href !== c.href && l.target.name !== c.target.name)?.target;
		const planned = await Promise.all([
			pool(take, lanes, (c) => plan(browser, sides.old, route, viewport, c, beside(c), options).then((p) => (typeof p === 'string' ? (leftOut.push(`${describeTarget(c.target)}: ${p}`), []) : p), (e: unknown) => (leftOut.push(`${describeTarget(c.target)}: ${short(e)}`), []))),
			dragPlan(browser, sides.old, route, viewport, options).catch(() => []),
			rangePlan(browser, sides.old, route, viewport, options).catch(() => []),
			options.quick ? [] : emptyPlan(browser, sides.old, route, viewport, all, options).catch(() => []),
		]);
		const plans = [...planned[1], ...planned[2], ...planned[3], ...planned[0].flat()];
		options.trace?.(`${plans.length} plans of ${take.length} controls`);
		const scenarios = await pool(plans, lanes, async (p): Promise<FeelScenario> => {
			const runs: FeelScenario['runs'][number][] = [];
			const round = async (delay: number) => {
				const [old, next] = await Promise.all([once(browser, sides.old, route, viewport, p.steps, delay, options), once(browser, sides.new, route, viewport, p.steps, delay, options)]);
				runs.push({ delay, old: old.runs, new: next.runs });
				options.trace?.(`${p.steps[0]!.label} (${p.steps.length} steps) at ${delay} ms`);
			};
			const now = (): FeelScenario => ({ control: p.control, steps: p.steps.map(({ label, repeat, words, fast }) => ({ label, ...(repeat ? { repeat } : {}), ...(words ? { words } : {}), ...(fast ? { fast } : {}) })), runs });
			const suspect = (strict: boolean) => p.steps.some((_, k) => typeof judgeStep(now(), k, strict) === 'object');
			for (const d of delays) await round(d);
			// Looked at again only where one run showed something: a verdict takes the median of at least three runs a delay.
			if (suspect(false)) for (let i = 1; i < ROUNDS; i++) for (const d of delays) await round(d);
			if (runs.length > delays.length && suspect(true) && !options.quick) for (let i = ROUNDS; i < MORE_ROUNDS; i++) await round(delays[0]!);
			const found = p.steps.map((_, k) => judgeStep(now(), k)).filter((f) => typeof f === 'object').sort((a, b) => b.weight - a.weight)[0];
			if (!found) return now();
			const filmed = await Promise.all([sides.old, sides.new].map((env) => once(browser, env, route, viewport, p.steps, found.delay, options, found.step)));
			const [a, b] = filmed.map((f) => f.runs[found.step]);
			if (!a || !b || a.failed || b.failed) return now();
			const when = offsets(a, b);
			const pick = (shots: readonly { at: number; png: Buffer }[] = []) => (shots.length ? when.map((t) => (shots.filter((s) => s.at <= t).at(-1) ?? shots[0]!).png) : []);
			return { ...now(), frames: [{ step: found.step, delay: found.delay, offsets: when, old: pick(filmed[0]!.shots), new: pick(filmed[1]!.shots) }] };
		});
		rows.push({ viewport: viewport.name, scenarios, leftOut });
		const red = scenarios.filter((s) => s.steps.some((_, k) => typeof judgeStep(s, k) === 'object')).length;
		options.log?.(`feel ${route} ${viewport.name}: ${plans.length} controls and fast presses, ${red} worse, ${Math.round((Date.now() - began) / 1000)} s`);
	}
	return rows;
}
