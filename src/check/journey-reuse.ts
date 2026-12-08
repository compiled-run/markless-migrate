// Control-level reuse, inside a route whose served state changed: a journey's replay on the new page is taken back from an
// earlier check when nothing it uses changed. What it uses, recorded as it was replayed:
//   - each control its steps use: its markup (outerHTML) and the computed style of it and everything inside it, read on
//     the new page once it loaded, before the first step;
//   - the code that answered it: every script the browser ran a function of from the first step to the last (V8's precise
//     coverage), each the pack the build's manifest says that file holds, with a hash of the pack's members' code
//     (interaction-closures.json `packs`), so a changed module anywhere in a pack the journey ran reruns it.
// Scripts that ran and are no pack count too: another same-origin file (the router's link table) by its bytes, and an inline
// script of the page by the text of all of them. It is taken back when every control prints the same now, every pack it ran has
// its members' code unchanged, those files and inline scripts are the same, and the route's server answers are as they were
// (the stage store's check). Anything unreadable reruns: a step that acts on the whole page (Tab, a click outside, a scroll,
// live updates, a cycle, a journey from another page, one that ends the session), a control not found, a pack with no code
// hash, a file that does not answer.
// What this cannot see: a change elsewhere on the page that moves, covers or reorders the control (layout, stacking, focus
// order), a style that reaches the control only through a pseudo-element or a sibling, and a page-wide listener added by
// code that did not run during the journey. The reuse audit (reuse-audit.ts) checks a seeded share of routes in full and
// fails on any difference those make.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { digest } from '../data/codec.ts';
import type { SideEnv } from './browser.ts';
import { CONCURRENCY, inSession, locate, openSession, pool, type Journey, type Step, type StepResult, type Target } from './journeys.ts';
import type { Closures } from './ship-key.ts';
import { isLinkTable, touch } from './ship-key.ts';
import type { Viewport } from './types.ts';

/** What a journey used, as replayed: each control's print, by target, and each pack it ran, with its members' code hash. */
export interface JourneyPrint {
	readonly controls: Readonly<Record<string, string>>;
	readonly packs: Readonly<Record<string, string>>;
	/** Same-origin scripts that ran and are no pack (the router's link table), by path, with the sha256 of their bytes. */
	readonly files?: Readonly<Record<string, string>>;
	/** The page's own inline scripts ran: the hash of all of them as the page served them. */
	readonly inline?: string;
}

export interface JourneyReuse {
	/** The route's folder for kept journeys. */
	readonly dir: string;
	/** What every kept journey's key holds besides the journey: the journeys stage's code, the run's flags, the route. */
	readonly base: string;
	readonly closures: Pick<Closures, 'packs' | 'packOfFile' | 'packMembers'>;
	/** Every module the route's handlers can run, with its code hash (the build's interaction closures for the route). */
	readonly runs?: ReadonlyMap<string, string>;
	/** Whether the route's server answers are as they were when its rows were kept (stage-reuse.ts): if not, nothing is taken back. */
	readonly usable: () => Promise<boolean>;
	/** Journeys taken back and replayed, by name, for the route's reuse line. */
	readonly tally: { taken: number; replayed: number };
	/** Kept journeys written once the route's check ran to its end. */
	readonly pending: { key: string; value: KeptJourney }[];
}

interface KeptJourney {
	readonly print: JourneyPrint;
	readonly steps: readonly StepResult[];
}

const hash = (text: string) => createHash('sha256').update(text).digest('base64url').slice(0, 22);
const targetKey = (t: Target) => digest(t);

/** The controls a journey's steps use, or undefined when a step acts on the whole page, so its replay depends on all of it. */
export function journeyControls(journey: Journey): Target[] | undefined {
	if (journey.cycle?.length || journey.start || journey.destructive) return undefined;
	const out: Target[] = [];
	for (const step of journey.steps as readonly Step[]) {
		switch (step.action) {
			case 'click':
			case 'rightclick':
			case 'press':
			case 'fill':
			case 'select':
			case 'hover':
				out.push(step.target);
				break;
			case 'key':
				if (!step.focus) return undefined;
				out.push(step.target);
				break;
			case 'submit':
				out.push(step.target, ...step.fields.map((f) => f.target));
				break;
			default:
				return undefined;
		}
	}
	return out;
}

/** Runs in the page: a control's markup and the computed style of it and every element inside it (at most 300). */
function printOf(el: Element): string {
	const lines: string[] = [el.outerHTML];
	const walk = (node: Element) => {
		if (lines.length > 300) return;
		const style = getComputedStyle(node);
		let text = '';
		for (let i = 0; i < style.length; i++) text += `${style[i]}:${style.getPropertyValue(style[i]!)};`;
		lines.push(`${node.tagName} ${text}`);
		for (const child of node.children) walk(child);
	};
	walk(el);
	return lines.join('\n');
}

/** Each control's print on the page as it is now, by target; a control not found is left out. */
export async function controlPrints(page: Page, targets: readonly Target[]): Promise<Map<string, string>> {
	const out = new Map<string, string>();
	for (const t of targets) {
		const key = targetKey(t);
		if (out.has(key)) continue;
		const text = await locate(page, t).first().evaluate(printOf, undefined, { timeout: 2_000 }).catch(() => undefined);
		if (text !== undefined) out.set(key, hash(text));
	}
	return out;
}

/**
 * The packs the scripts that ran hold, with their members' code hash, and the rest of the page's own scripts that ran: other
 * same-origin files by path, and whether an inline script of a page did (its URL is the page's). Undefined when a pack file
 * has no code hash.
 */
/**
 * A pack's code as a journey on this route can run it: the members the route's handlers can run (its interaction
 * closures), each with its code hash. A member no handler of the route can reach (another route's code bundled in the same
 * pack) is left out, so a fix to it leaves this journey's key alone. Without the route's closures, every member counts.
 * Undefined when a member that counts has no code hash.
 */
export function packCode(pack: string, closures: JourneyReuse['closures'], runs?: ReadonlyMap<string, string>): string | undefined {
	const members = closures.packMembers?.get(pack);
	if (!runs || !members) return closures.packs?.get(pack) || undefined;
	const mine = members.filter((m) => runs.has(m)).sort();
	if (mine.some((m) => !runs.get(m))) return undefined;
	return hash(mine.map((m) => `${m} ${runs.get(m)}`).join('\n'));
}

export function packsRan(urls: readonly string[], origin: string, closures: JourneyReuse['closures'], runs?: ReadonlyMap<string, string>): { packs: Record<string, string>; files: string[]; inline: boolean } | undefined {
	const out: Record<string, string> = {};
	const files = new Set<string>();
	let inline = false;
	for (const raw of urls) {
		// The checker's own scripts (its init scripts, Playwright's evaluations) have no http address: not the page's code.
		let url: URL;
		try {
			url = new URL(raw);
		} catch {
			continue;
		}
		if (!url.protocol.startsWith('http') || url.origin !== new URL(origin).origin) continue;
		const pack = closures.packOfFile?.get(url.pathname);
		// The router's link table says where links lead, the other routes' code: a journey that follows a link reaches that page, which the audit covers.
		if (pack === undefined && isLinkTable(url.pathname)) continue;
		if (pack === undefined) {
			// A script that is a page: one of its inline scripts ran. Any other file is kept by its bytes.
			if (url.pathname.endsWith('.js') || url.pathname.endsWith('.mjs')) files.add(url.pathname);
			else inline = true;
			continue;
		}
		const code = packCode(pack, closures, runs);
		if (code === undefined) return undefined;
		out[pack] = code;
	}
	return { packs: out, files: [...files].sort(), inline };
}

/** Runs in the page: the text of every inline script, in order. */
function inlineScripts(): string {
	return [...document.querySelectorAll('script:not([src])')].map((s) => `${s.getAttribute('type') ?? ''}\n${s.textContent ?? ''}`).join('\n\u0000\n');
}

/** The sha256 of a file's bytes as `origin` serves it now; undefined when it does not answer 200. */
async function fileHash(origin: string, path: string, headers: Readonly<Record<string, string>> = {}): Promise<string | undefined> {
	try {
		const res = await fetch(new URL(path, origin), { headers: { ...headers } });
		return res.status === 200 ? createHash('sha256').update(new Uint8Array(await res.arrayBuffer())).digest('base64url') : undefined;
	} catch {
		return undefined;
	}
}

/** One journey replayed on `env` as replay() does, with what it used read alongside: the controls before the first step, the scripts that ran from it to the last. */
export function watchedReplay(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journey: Journey, controls: readonly Target[], closures: JourneyReuse['closures'], runs?: ReadonlyMap<string, string>): Promise<{ steps: StepResult[]; print?: JourneyPrint }> {
	return inSession(() => watchedOnce(browser, env, route, viewport, journey, controls, closures, runs));
}

async function watchedOnce(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journey: Journey, controls: readonly Target[], closures: JourneyReuse['closures'], runs?: ReadonlyMap<string, string>): Promise<{ steps: StepResult[]; print?: JourneyPrint }> {
	const session = await openSession(browser, env, route, viewport);
	try {
		const prints = await controlPrints(session.page, controls);
		const inlineNow = hash(await session.page.evaluate(inlineScripts).catch(() => ''));
		const cdp = await session.context.newCDPSession(session.page).catch(() => undefined);
		const started = cdp && (await cdp.send('Profiler.enable').then(() => cdp.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false })).then(() => cdp.send('Profiler.takePreciseCoverage')).then(() => true, () => false));
		const steps: StepResult[] = [];
		for (const [i, step] of journey.steps.entries()) {
			const result = await session.run(step, Boolean(journey.destructive) && i === journey.steps.length - 1, journey.patience);
			steps.push(result);
			if (result.failed) break;
		}
		if (!cdp || !started) return { steps };
		const taken = (await cdp.send('Profiler.takePreciseCoverage').catch(() => undefined)) as { result: { url: string; functions: { ranges: { count: number }[] }[] }[] } | undefined;
		const ran = (taken?.result ?? []).filter((s) => s.functions.some((f) => f.ranges.some((r) => r.count > 0))).map((s) => s.url);
		const got = taken ? packsRan(ran, env.origin, closures, runs) : undefined;
		const files = got ? await Promise.all(got.files.map(async (path) => [path, await fileHash(env.origin, path, env.headers)] as const)) : [];
		const readable = got && files.every(([, sha]) => sha) && controls.every((t) => prints.has(targetKey(t)));
		return { steps, ...(readable ? { print: { controls: Object.fromEntries([...prints].sort(([a], [b]) => (a < b ? -1 : 1))), packs: got.packs, ...(files.length ? { files: Object.fromEntries(files as [string, string][]) } : {}), ...(got.inline ? { inline: inlineNow } : {}) } } : {}) };
	} finally {
		await session.close();
	}
}

const keyOf = (reuse: JourneyReuse, journey: Journey, viewport: Viewport) => hash(`journey 1\0${reuse.base}\0${digest(journey)}\0${digest(viewport)}`);

/**
 * The new page's replays of `journeys`, each taken back when nothing it used changed, replayed (and kept for the next check)
 * otherwise. `replayed`: the plain replay, for the journeys no control-level key holds.
 */
export async function replayReusing(browser: Browser, env: SideEnv, route: string, viewport: Viewport, journeys: readonly Journey[], reuse: JourneyReuse, replayed: (journeys: readonly Journey[]) => Promise<readonly (readonly StepResult[])[]>): Promise<StepResult[][]> {
	const controls = journeys.map(journeyControls);
	const kept = new Map<number, KeptJourney>();
	if (await reuse.usable()) {
		for (const [i, journey] of journeys.entries()) {
			if (!controls[i]) continue;
			try {
				const path = join(reuse.dir, `${keyOf(reuse, journey, viewport)}.json`);
				kept.set(i, JSON.parse(await readFile(path, 'utf8')) as KeptJourney);
				await touch(path);
			} catch {}
		}
	}
	// What each kept journey used, read now: its controls on a fresh load of the page, its packs in this build.
	const taken = new Map<number, readonly StepResult[]>();
	if (kept.size) await inSession(async () => {
		const session = await openSession(browser, env, route, viewport);
		try {
			const now = await controlPrints(session.page, [...kept.keys()].flatMap((i) => controls[i]!));
			const inlineNow = hash(await session.page.evaluate(inlineScripts).catch(() => ''));
			const files = new Map<string, string | undefined>();
			for (const path of new Set([...kept.values()].flatMap((e) => Object.keys(e.print.files ?? {})))) files.set(path, await fileHash(env.origin, path, env.headers));
			for (const [i, entry] of kept) {
				const same =
					Object.entries(entry.print.controls).every(([k, v]) => now.get(k) === v) &&
					Object.entries(entry.print.packs).every(([pack, code]) => packCode(pack, reuse.closures, reuse.runs) === code) &&
					Object.entries(entry.print.files ?? {}).every(([path, sha]) => files.get(path) === sha) &&
					(entry.print.inline === undefined || entry.print.inline === inlineNow);
				if (same) taken.set(i, entry.steps);
			}
		} finally {
			await session.close();
		}
	});
	const watched = journeys.flatMap((j, i) => (!taken.has(i) && controls[i] ? [i] : []));
	const plain = journeys.flatMap((_, i) => (!taken.has(i) && !controls[i] ? [i] : []));
	const out: StepResult[][] = new Array(journeys.length);
	await Promise.all([
		// As many at once as replayAll runs, the plain ones sharing the browser alongside.
		pool(watched, CONCURRENCY, async (i) => {
			const got = await watchedReplay(browser, env, route, viewport, journeys[i]!, controls[i]!, reuse.closures, reuse.runs);
			out[i] = got.steps;
			if (got.print) reuse.pending.push({ key: keyOf(reuse, journeys[i]!, viewport), value: { print: got.print, steps: got.steps } });
		}),
		(async () => {
			const runs = plain.length ? await replayed(plain.map((i) => journeys[i]!)) : [];
			plain.forEach((i, k) => (out[i] = [...runs[k]!]));
		})(),
	]);
	for (const [i, steps] of taken) out[i] = [...steps];
	reuse.tally.taken += taken.size;
	reuse.tally.replayed += watched.length + plain.length;
	return out;
}

/** Writes the journeys a route's check replayed and could read, once its check ran to its end. */
export async function keepJourneys(reuse: JourneyReuse): Promise<number> {
	const pending = reuse.pending.splice(0);
	if (!pending.length) return 0;
	await mkdir(reuse.dir, { recursive: true });
	for (const { key, value } of pending) {
		const path = join(reuse.dir, `${key}.json`);
		await writeFile(`${path}.tmp`, JSON.stringify(value));
		await rename(`${path}.tmp`, path);
	}
	return pending.length;
}
