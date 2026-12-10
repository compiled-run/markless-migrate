// Page states only scripted input reaches (a shape drawn and selected on a canvas, a dialog a menu item opens), declared
// by the site in lib/site/states.json: each is replayed on the old page and recorded as a dependent's states are.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { Browser, BrowserContext, Page, Request, Route } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations } from '../check/capture.ts';
import { DEFAULT_FREEZE, type FreezeOptions } from '../check/freeze.ts';
import type { DrawingJourney, Point } from '../check/drawing-compare.ts';
import { loadPage } from '../check/infrastructure.ts';
import { describeStep } from '../check/journeys-compare.ts';
import { locate, perform, type Step, type Target } from '../check/journeys.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { captureEnv, namedBlocks } from './capture-env.ts';
import { insideOf, markLoaded } from './inside.ts';
import { movedSteps, pointerValues, rightClicks, type MovedRightClick, type PointerValue } from './pointer-values.ts';
import { documentWords, newWords } from './reached-words.ts';
import { writeRecording } from './recording-file.ts';
import { scriptsStill, settle, trackSettling } from './settle.ts';
import type { InsideAt, StateOwner } from './reveal.ts';
import { dependentMarkup, dependentsOf, keepLoaded, loadedSigs, snapshot, type Dependent, type DependentState } from './toggles.ts';

/** A drag in viewport pixels at the state's viewport, as the drawing journey drags: down at `from`, `steps` moves to `to`, up. */
export type DragStep = { readonly action: 'drag' } & Pick<DrawingJourney, 'from' | 'to'> & { readonly steps?: number };

/** The right mouse button pressed at a point in viewport pixels at the state's viewport (a canvas's context menu). */
export type RightClickAtStep = { readonly action: 'rightclick'; readonly at: Point };

/** A step of a declared state: one of check's journey steps (a control found by role, name and occurrence), a drag, or a right click at a point. */
export type DeclaredStep = Step | DragStep | RightClickAtStep;

const atPoint = (step: DeclaredStep): step is RightClickAtStep => step.action === 'rightclick' && 'at' in step;
const isPoint = (p: Point | undefined) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

export interface DeclaredState {
	/** What the port's parts set it by (the `mmstate` event's `name`). */
	readonly name: string;
	/** The routes it is declared on, as a pattern over the route; every route when absent. */
	readonly routes?: string;
	readonly steps: readonly DeclaredStep[];
	/** The state its steps continue from and it is compared with: a declared state's name, or the control whose choice inserted the markup. */
	readonly after?: string | Target;
	/** A control that opens a popover (inside what `after` inserted, or on the page as loaded), used before the steps: the state is compared with that popover open. */
	readonly open?: Target;
	/** The viewport it is replayed at, by name (`mobile`): a state only that layout reaches, bound in the copy written from it. The desktop when absent. */
	readonly viewport?: string;
	/**
	 * Window globals the state's page loads without (`showSaveFilePicker`): what a browser lacking those APIs shows, for
	 * markup the page renders only where a feature check fails (a file name field Firefox and Safari get).
	 */
	readonly without?: readonly string[];
	/**
	 * Other captures of what the same input opens, each reached by steps of its own (a context menu right-clicked on an arrow
	 * rather than a box): each is written as a state of its own, and a part shows one by naming it in `mmstate` (`variant`).
	 */
	readonly variants?: readonly DeclaredVariant[];
	/** Set by `readDeclaredStates` on each capture of a declaration with variants: the declaration's name, and the variant's key (none for the declaration's own steps). */
	readonly variant?: { readonly of: string; readonly key?: string };
}

/** One variant of a declared state: its key, unique in the declaration, and the steps that reach it from a fresh load in place of the declaration's. */
export interface DeclaredVariant {
	readonly key: string;
	readonly steps: readonly DeclaredStep[];
}

/** One declared state as the old page showed it after its steps, against the page as it loaded (or the state it continues from). */
/** A request a declared state's step sent to a host `convert --block` named: stopped before it left, recorded for the port to make. */
export interface BlockedRequest {
	/** Which of the state's own steps sent it, from 1. */
	readonly step: number;
	/** `websocket`, or the request's resource type (`fetch`, `xhr`, `script`...). */
	readonly kind: string;
	readonly method: string;
	readonly url: string;
}

export interface CapturedState {
	readonly name: string;
	/** What its steps sent to hosts `convert --block` named, in the order sent. */
	readonly blocked?: readonly BlockedRequest[];
	/** Elements whose attributes, text or children differ: `off` as loaded, `on` in the state. */
	readonly dependents: readonly Dependent[];
	/** What the state added at the end of the body (a dialog portaled there), in order. */
	readonly layers: readonly string[];
	/** What the page showed at the end of the body as it loaded and the state removed (a dialog open at load, closed), by signature at load. */
	readonly removed?: readonly Removed[];
	/** The state it continued from; a dependent inside what that state inserted says where (`inside`, or `inBody` in what it added at the end of the body). */
	readonly after?: StateOwner;
	/**
	 * Found by convert, not declared: its steps start with all the steps of the declared state `after` names, and the old page
	 * kept every element that state inserted mounted through the rest of them. It is captured continuing from that state, and
	 * that state's markup shows while this one is on too, so the part turns this one on without turning that one off first.
	 */
	readonly implied?: true;
	/** The control `open` used: on the page as loaded, or where it is inside what `after` inserted; a dependent inside its popover says where (`inLayer`). */
	readonly opened?: { readonly control: { readonly sig: string; readonly nth: number } } | { readonly at: InsideAt };
	/** The viewport it was replayed at, when not the desktop: its dependents are named in that viewport's document. */
	readonly viewport?: string;
	/** Inline style values in what it changed that followed its right clicks, found by capturing it again with them moved. */
	readonly values?: readonly PointerValue[];
	/** What else differed in that second capture, whose values are written as captured. */
	readonly valueNotes?: readonly string[];
	/** The old page keeps it in the browser: a reload with its local storage and cookies shows it, a load without them does not. */
	readonly saved?: true;
	/**
	 * When the old page keeps only some of what it changed (a tip it hides for good, an Undo button it enables for the visit),
	 * the indexes into `dependents` a reload with storage restores; `saved` is then absent. Never present with every index.
	 */
	readonly savedDependents?: readonly number[];
	/**
	 * The old page's own local storage key that keeps it: a reload with that key alone restores what it keeps, and every other
	 * state's storage that holds the key restores it too. `off` is what a fresh load leaves in the key.
	 */
	readonly storedIn?: StoredIn;
	/** The declaration it is a variant of, as declared (`DeclaredState['variant']`). */
	readonly variant?: DeclaredState['variant'];
}

/** An element at the end of the body as loaded that a state removed: its signature and occurrence at load, and its attributes then. */
export interface Removed {
	readonly sig: string;
	readonly nth: number;
	readonly attrs: Readonly<Record<string, string>>;
}

/** A local storage key the old page reads a state from as it loads, and the values it leaves there with the state off. */
export interface StoredIn {
	readonly key: string;
	readonly off: readonly string[];
	/**
	 * What the old page leaves in the key once the state is on, when it leaves the same value reached again at another moment with
	 * other randomness (a flag such as `true`). A value holding what the visit made (a saved scene with fresh ids) is absent: only
	 * the page's own code can write it.
	 */
	readonly on?: string;
}

/** Values a page leaves in a key for nothing: absent, empty, or an empty JSON value. */
export const EMPTY_STORED: readonly string[] = ['', 'null', 'undefined', '[]', '{}', '""', 'false', '0'];

/** Whether a stored value says the state is on: present, not empty, and not what a fresh load leaves. */
export const storedOn = (value: string | null | undefined, off: readonly string[]): boolean => value != null && !EMPTY_STORED.includes(value.trim()) && !off.includes(value);

export interface StatesCapture {
	readonly route: string;
	readonly states: readonly CapturedState[];
	/** The class and id words the document held in a state that it did not hold at load. */
	readonly reached?: readonly string[];
}

const DRAG_STEPS = 12;

/** The name a declaration's variant is captured and continued from by (`after`): the declaration's name and the variant's key. */
export const variantName = (of: string, key: string) => `${of}:${key}`;

/**
 * The states the site declares (lib/site/states.json), checked for shape; none when the file is absent. A declaration with
 * variants is one state per capture: its own steps under its name, each variant's under `variantName`, each marked `variant`.
 */
export async function readDeclaredStates(app: string): Promise<DeclaredState[]> {
	const text = await readFile(join(app, 'lib', 'site', 'states.json'), 'utf8').catch(() => undefined);
	if (text === undefined) return [];
	const declared = JSON.parse(text) as unknown;
	if (!Array.isArray(declared)) throw new Error('lib/site/states.json: not a list of states');
	const checkSteps = (name: string, steps: readonly DeclaredStep[]) => {
		if (!Array.isArray(steps) || !steps.length) throw new Error(`lib/site/states.json: "${name}" has no steps`);
		for (const step of steps) {
			if (step.action === 'drag' ? !(isPoint(step.from) && isPoint(step.to)) : atPoint(step) ? !isPoint(step.at) : typeof step.target?.role !== 'string' || typeof step.target?.name !== 'string') throw new Error(`lib/site/states.json: "${name}" has a step that is neither a drag with from and to, a right click at a point, nor a step with a target`);
			if (step.action !== 'drag' && !atPoint(step) && step.target.structure) throw new Error(`lib/site/states.json: "${name}" finds a control by structure, which convert cannot`);
		}
	};
	const list: DeclaredState[] = [];
	for (const s of declared as DeclaredState[]) {
		if (typeof s?.name !== 'string' || !s.name) throw new Error('lib/site/states.json: a state has no name');
		checkSteps(s.name, s.steps);
		if (s.variant !== undefined) throw new Error(`lib/site/states.json: "${s.name}" sets "variant", which convert sets; a declaration lists its variants in "variants"`);
		if (s.variants === undefined) {
			list.push(s);
			continue;
		}
		if (!Array.isArray(s.variants) || !s.variants.length) throw new Error(`lib/site/states.json: "${s.name}" has variants that are not a list of them`);
		const { variants, ...own } = s;
		list.push({ ...own, variant: { of: s.name } });
		const keys = new Set<string>();
		for (const v of variants) {
			if (typeof v?.key !== 'string' || !v.key) throw new Error(`lib/site/states.json: "${s.name}" has a variant with no key`);
			if (keys.has(v.key)) throw new Error(`lib/site/states.json: "${s.name}" has the variant "${v.key}" twice`);
			keys.add(v.key);
			const name = variantName(s.name, v.key);
			checkSteps(name, v.steps);
			list.push({ ...own, name, steps: v.steps, variant: { of: s.name, key: v.key } });
		}
	}
	const names = new Set<string>();
	for (const s of list) {
		if (names.has(s.name)) throw new Error(`lib/site/states.json: "${s.name}" is declared twice`);
		names.add(s.name);
	}
	const desktop = VIEWPORTS.find((v) => !v.isMobile)!.name;
	for (const s of list) {
		if (s.viewport !== undefined) {
			if (!VIEWPORTS.some((v) => v.name === s.viewport)) throw new Error(`lib/site/states.json: "${s.name}" is replayed at viewport "${s.viewport}", which is none of ${VIEWPORTS.map((v) => `"${v.name}"`).join(', ')}`);
		}
		if (s.without !== undefined && (!Array.isArray(s.without) || !s.without.length || s.without.some((g) => typeof g !== 'string' || !g))) throw new Error(`lib/site/states.json: "${s.name}" loads without something that is not a list of window globals`);
		if (s.open !== undefined && (typeof s.open?.role !== 'string' || typeof s.open.name !== 'string' || !Number.isInteger(s.open.nth) || s.open.structure)) throw new Error(`lib/site/states.json: "${s.name}" opens something that is not a control found by role, name and occurrence`);
		if (s.after === undefined) continue;
		if (typeof s.after === 'string') {
			const owner = list.find((o) => o.name === s.after);
			if (!owner || owner === s) throw new Error(`lib/site/states.json: "${s.name}" continues from "${s.after}", which is not another declared state`);
			if (owner.after !== undefined) throw new Error(`lib/site/states.json: "${s.name}" continues from "${s.after}", which continues from another state itself`);
			if ((owner.routes ?? null) !== (s.routes ?? null)) throw new Error(`lib/site/states.json: "${s.name}" continues from "${s.after}", which is declared on other routes`);
			if ((owner.viewport ?? desktop) !== (s.viewport ?? desktop)) throw new Error(`lib/site/states.json: "${s.name}" continues from "${s.after}", which is replayed at another viewport`);
			if (withoutKey(owner) !== withoutKey(s)) throw new Error(`lib/site/states.json: "${s.name}" continues from "${s.after}", which loads without other window globals`);
		} else if (typeof s.after?.role !== 'string' || typeof s.after.name !== 'string' || !Number.isInteger(s.after.nth) || s.after.structure) throw new Error(`lib/site/states.json: "${s.name}" continues from something that is neither a state's name nor a control found by role, name and occurrence`);
	}
	return list;
}

const withoutKey = (s: Pick<DeclaredState, 'without'>) => [...new Set(s.without ?? [])].sort().join(' ');

/** Removes the state's `without` globals from the context's pages before any of their scripts runs: from the window and every prototype it inherits them from. */
export async function loadWithout(context: BrowserContext, state: Pick<DeclaredState, 'without'> | undefined): Promise<void> {
	if (!state?.without?.length) return;
	await context.addInitScript((names: string[]) => {
		for (const name of names) for (let o: object | null = window; o; o = Object.getPrototypeOf(o)) if (Object.prototype.hasOwnProperty.call(o, name)) delete (o as Record<string, unknown>)[name];
	}, [...state.without]);
}

/** The steps that reach the state `after` names from a fresh load: the named state's, or a click on the control. */
export const stepsOf = (after: string | Target, states: readonly DeclaredState[]): readonly DeclaredStep[] => (typeof after === 'string' ? (states.find((s) => s.name === after)?.steps ?? []) : [{ action: 'click', target: after }]);

/** The declared states whose `routes` match the route. */
export const statesOn = (states: readonly DeclaredState[], route: string): DeclaredState[] => states.filter((s) => s.routes === undefined || new RegExp(s.routes).test(route));

const describe = (step: DeclaredStep | MovedRightClick) => ('by' in step ? `${describeStep({ action: 'rightclick', target: step.target })}, ${step.by.x}, ${step.by.y} from its centre` : step.action === 'drag' ? `drag from (${step.from.x}, ${step.from.y}) to (${step.to.x}, ${step.to.y})` : atPoint(step) ? `right-click at (${step.at.x}, ${step.at.y})` : describeStep(step));

/** Replays steps in order; a step that fails throws, naming what they reach (`label`) and the step. */
export async function replaySteps(page: Page, label: string, steps: readonly (DeclaredStep | MovedRightClick)[], onStep?: (step: number) => void): Promise<void> {
	for (const [i, step] of steps.entries()) {
		onStep?.(i + 1);
		const failed = await replay(page, step).then(() => undefined, (error: Error) => error.message.split('\n')[0]!);
		if (failed) throw new Error(`${label}: step ${i + 1} (${describe(step)}) failed: ${failed}`);
	}
	// The marks check's steps leave on what they used are this tool's, not the page's.
	await page.evaluate(() => {
		for (const el of document.querySelectorAll('*')) for (const a of [...el.attributes]) if (a.name.startsWith('data-markless-migrate-')) el.removeAttribute(a.name);
	});
}

async function replay(page: Page, step: DeclaredStep | MovedRightClick): Promise<void> {
	if ('by' in step) {
		// A right click away from the control's centre, inside its box, as a person's pointer lands anywhere on it.
		const control = locate(page, step.target);
		await control.scrollIntoViewIfNeeded({ timeout: 2000 });
		const box = await control.boundingBox();
		if (!box) throw new Error('the control has no box');
		// At most a quarter of its size from the centre, so the point stays well inside what the pointer hits.
		const inside = (extent: number, by: number) => extent / 2 + Math.sign(by) * Math.min(Math.abs(by), extent / 4);
		await control.click({ button: 'right', position: { x: inside(box.width, step.by.x), y: inside(box.height, step.by.y) }, timeout: 2000 });
	} else if (step.action === 'drag') {
		await page.mouse.move(step.from.x, step.from.y);
		await page.mouse.down();
		await page.mouse.move(step.to.x, step.to.y, { steps: step.steps ?? DRAG_STEPS });
		await page.mouse.up();
	} else if (atPoint(step)) await page.mouse.click(step.at.x, step.at.y, { button: 'right' });
	else await perform(page, step);
	await page.waitForTimeout(150);
	await finishAnimations(page).catch(() => {});
}

/** The body's children the page has now that it did not at load (`keepBody`), each as markup with its attributes in name order. */
async function addedToBody(page: Page): Promise<string[]> {
	return page.evaluate(() => {
		const w = window as unknown as { __mmBodyKids: Element[] };
		const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		const canon = (n: Node): string => {
			if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent ?? '');
			if (!(n instanceof Element)) return '';
			const tag = n.tagName.toLowerCase();
			const list = [...n.attributes].sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => ` ${a.name}="${value(n, a).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
			return /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/.test(tag) ? `<${tag}${list}>` : `<${tag}${list}>${[...n.childNodes].map(canon).join('')}</${tag}>`;
		};
		const had = new Set(w.__mmBodyKids);
		const markup = new Set(w.__mmBodyKids.map((el) => el.outerHTML));
		// What a library adds around a layer for focus handling is not the layer; its Markless port adds its own.
		const guard = (el: Element) => [...el.attributes].some((a) => a.name.startsWith('data-') && a.name.endsWith('focus-guard'));
		return [...document.body.children].filter((el) => !had.has(el) && !markup.has(el.outerHTML) && !['script', 'style', 'link', 'template', 'noscript'].includes(el.tagName.toLowerCase()) && !guard(el) && !el.hasAttribute('data-mm-layer')).map(canon);
	});
}

/** The body's children at load (`__mmBodyKids`, signed by `markLoaded`) the page no longer holds, as `addedToBody` reads what it added. */
async function removedFromBody(page: Page): Promise<Removed[]> {
	return page.evaluate(() => {
		const w = window as unknown as { __mmBodyKids: Element[]; __mmLoadSig: Map<Element, [string, number]> };
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		const guard = (el: Element) => [...el.attributes].some((a) => a.name.startsWith('data-') && a.name.endsWith('focus-guard'));
		const now = new Set(document.body.children);
		// One put back as it was (a framework rendering it anew) is not removed.
		const markup = new Set([...document.body.children].map((el) => el.outerHTML));
		return w.__mmBodyKids
			.filter((el) => !now.has(el) && !markup.has(el.outerHTML) && w.__mmLoadSig.has(el) && !['script', 'style', 'link', 'template', 'noscript'].includes(el.tagName.toLowerCase()) && !guard(el) && !el.hasAttribute('data-mm-layer'))
			.map((el) => {
				const [sig, nth] = w.__mmLoadSig.get(el)!;
				return { sig, nth, attrs: Object.fromEntries([...el.attributes].map((a) => [a.name, value(el, a)])) };
			});
	});
}

/**
 * Notes what the state a capture continues from inserted, once its steps are replayed: the body's children it added (as
 * `addedToBody` lists them, so their order is that of its `layers`) and the elements it put into elements the page loaded with.
 */
async function markOwnerInserted(page: Page): Promise<void> {
	await page.evaluate(() => {
		const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]>; __mmLoadKids: Map<Element, Element[]>; __mmOwnerLayers: Element[]; __mmOwnerTops: Element[] };
		const skipped = (el: Element) => ['script', 'style', 'link', 'template', 'noscript'].includes(el.tagName.toLowerCase()) || [...el.attributes].some((a) => a.name.startsWith('data-') && a.name.endsWith('focus-guard'));
		const had = w.__mmLoadKids.get(document.body) ?? [];
		const markup = new Set(had.map((el) => el.outerHTML));
		w.__mmOwnerLayers = [...document.body.children].filter((el) => !had.includes(el) && !markup.has(el.outerHTML) && !skipped(el) && !el.hasAttribute('data-mm-layer'));
		const inPlace = [...document.body.querySelectorAll('*')].filter((el) => !w.__mmLoadSig.has(el) && el.parentElement && el.parentElement !== document.body && w.__mmLoadSig.has(el.parentElement) && !skipped(el) && !el.closest('template, [data-mm-layer]'));
		w.__mmOwnerTops = [...w.__mmOwnerLayers, ...inPlace];
	});
}

/** Where each element sits in what the state a capture continues from added at the end of the body (`markOwnerInserted`); null elsewhere. */
async function inOwnerLayers(page: Page, indexes: readonly number[]): Promise<(Dependent['inBody'] | null)[]> {
	return page.evaluate((indexes) => {
		const w = window as unknown as { __mmAll: Element[]; __mmOwnerLayers?: Element[] };
		return indexes.map((i) => {
			const el = w.__mmAll[i]!;
			const path: number[] = [];
			let node = el;
			while (node.parentElement && node.parentElement !== document.body) {
				path.unshift([...node.parentElement.children].indexOf(node));
				node = node.parentElement;
			}
			const layer = node.parentElement ? (w.__mmOwnerLayers ?? []).indexOf(node) : -1;
			return layer < 0 ? null : { layer, path, tag: el.tagName.toLowerCase() };
		});
	}, indexes);
}

/** Whether the state a capture continues from inserted something and every element of it is still mounted. */
async function ownerKept(page: Page): Promise<boolean> {
	return page.evaluate(() => {
		const tops = (window as unknown as { __mmOwnerTops?: Element[] }).__mmOwnerTops ?? [];
		return tops.length > 0 && tops.every((el) => el.isConnected);
	});
}

/** Uses the control that opens the state's popover, noting what the page held before and what the opening added. */
async function openPopover(page: Page, name: string, open: Target): Promise<NonNullable<CapturedState['opened']>> {
	const control = await locate(page, open).elementHandle({ timeout: 2000 }).catch(() => null);
	if (!control) throw new Error(`declared state "${name}": the control that opens its popover is not on the page`);
	const loaded = await control.evaluate((el) => (window as unknown as { __mmLoadSig: Map<Element, [string, number]> }).__mmLoadSig.get(el) ?? null);
	const [at] = loaded ? [null] : await insideOf(page, (el) => [el as unknown as Element], control);
	if (!loaded && !at) throw new Error(`declared state "${name}": the control that opens its popover is neither on the page as loaded nor inside what the state it continues from inserted`);
	await page.evaluate(() => void ((window as unknown as { __mmBeforeOpen: Set<Element> }).__mmBeforeOpen = new Set(document.querySelectorAll('*'))));
	await replaySteps(page, `declared state "${name}", opening its popover`, [{ action: 'click', target: open }]);
	await page.evaluate(() => {
		const w = window as unknown as { __mmBeforeOpen: Set<Element>; __mmOpened: Element[] };
		const guard = (el: Element) => [...el.attributes].some((a) => a.name.startsWith('data-') && a.name.endsWith('focus-guard'));
		w.__mmOpened = [...document.querySelectorAll('*')].filter((el) => !w.__mmBeforeOpen.has(el) && el.parentElement && w.__mmBeforeOpen.has(el.parentElement) && !guard(el) && !['script', 'style', 'link', 'template', 'noscript'].includes(el.tagName.toLowerCase()));
	});
	return loaded ? { control: { sig: loaded[0], nth: loaded[1] } } : { at: at! };
}

/** Where each element sits in what opening the popover added: null for one the page held before. */
async function inPopover(page: Page, indexes: readonly number[]): Promise<(Dependent['inLayer'] | null)[]> {
	return page.evaluate((indexes) => {
		const w = window as unknown as { __mmAll: Element[]; __mmOpened: Element[] };
		return indexes.map((i) => {
			const el = w.__mmAll[i]!;
			const path: number[] = [];
			for (let node: Element | null = el; node; node = node.parentElement) {
				const top = w.__mmOpened.indexOf(node);
				if (top >= 0) return { top, path, tag: el.tagName.toLowerCase() };
				if (!node.parentElement) break;
				path.unshift([...node.parentElement.children].indexOf(node));
			}
			return null;
		});
	}, indexes);
}

/** A changed element's tag (from its signature) and its markup with the state on and off. */
type Changed = { readonly tag: string; readonly on: DependentState; readonly off: DependentState };

/**
 * What the state changed on each element, as the elements it put there and took away (each one's tag, attributes and own text, with how
 * many more or fewer the state left), and how many of each the document shows now.
 */
async function showing(page: Page, changed: readonly Changed[]): Promise<{ readonly delta: number; readonly count: number }[][]> {
	return page.evaluate((changed) => {
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		const own = (el: Element, attrs: readonly (readonly [string, string])[]) =>
			JSON.stringify([el.tagName.toLowerCase(), [...attrs].sort(([a], [b]) => (a < b ? -1 : 1)), [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('')]);
		const keyOf = (el: Element) => own(el, [...el.attributes].map((a) => [a.name, value(el, a)] as const));
		// The captured markup is read in a document of its own, which loads nothing it names.
		const inert = document.implementation.createHTMLDocument('');
		const tally = (tag: string, state: DependentState) => {
			const counts = new Map<string, number>();
			const add = (key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);
			const root = inert.createElement(tag);
			root.innerHTML = state.inner;
			add(own(root, Object.entries(state.attrs)));
			for (const el of root.querySelectorAll('*')) add(keyOf(el));
			return counts;
		};
		const live = new Map<string, number>();
		for (const el of document.body.querySelectorAll('*')) if (!el.closest('template')) live.set(keyOf(el), (live.get(keyOf(el)) ?? 0) + 1);
		return changed.map(({ tag, on, off }) => {
			const [withOn, withOff] = [tally(tag, on), tally(tag, off)];
			return [...new Set([...withOn.keys(), ...withOff.keys()])].map((key) => ({ delta: (withOn.get(key) ?? 0) - (withOff.get(key) ?? 0), count: live.get(key) ?? 0 })).filter((d) => d.delta !== 0);
		});
	}, changed);
}

/** How many of the body's children have each removed element's tag and attributes. */
async function atBodyEnd(page: Page, removed: readonly Removed[]): Promise<number[]> {
	return page.evaluate((removed) => {
		const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
		const attrsOf = (el: Element) => JSON.stringify([...el.attributes].map((a) => [a.name, value(el, a)]).sort(([a], [b]) => (a! < b! ? -1 : 1)));
		return removed.map(({ sig, attrs }) => {
			const want = JSON.stringify(Object.entries(attrs).sort(([a], [b]) => (a < b ? -1 : 1)));
			return [...document.body.children].filter((el) => el.tagName.toLowerCase() === sig.slice(0, sig.indexOf('|')) && attrsOf(el) === want).length;
		});
	}, removed);
}

type Counts = Awaited<ReturnType<typeof showing>>;

/** How far a load shows element `k`'s change toward the state, against `fresh`: each difference counts up to how many the state changed. */
const toward = (now: Counts, fresh: Counts, k: number) => now[k]!.reduce((sum, { delta, count }, j) => sum + Math.sign(delta) * Math.max(-Math.abs(delta), Math.min(Math.abs(delta), count - fresh[k]![j]!.count)), 0);

/** What `keptInBrowser` found, with what a later check of the key against other states' storage needs. */
interface Kept {
	readonly restored: number[];
	/** Whether what the state removed from the end of the body stays away on the kept load. */
	readonly removedKept?: boolean;
	/** The page's local storage once a reload has let it write what it saves on leaving. */
	readonly stored?: Readonly<Record<string, string>>;
	readonly storedIn?: StoredIn;
	readonly changed?: readonly Changed[];
	readonly fresh?: Counts;
	/** How much of what the state removes its key's own value takes away again, loaded alone (`backOf`). */
	readonly back?: number;
}

/**
 * How much of what the restored elements lost a load takes away again, against a fresh load: what a kept state removes is what is
 * hidden before first paint. A state that removes nothing is measured on all it changed.
 */
function backOf(now: Counts, fresh: Counts, restored: readonly number[]): number {
	const removes = restored.some((k) => now[k]!.some((d) => d.delta < 0));
	return restored.reduce((sum, k) => sum + now[k]!.reduce((part, { delta, count }, j) => (removes && delta >= 0 ? part : part + Math.sign(delta) * Math.max(-Math.abs(delta), Math.min(Math.abs(delta), count - fresh[k]![j]!.count))), 0), 0);
}

/** The page's local storage after a reload, which lets it write what it saves as it unloads. */
async function storedAfterReload(page: Page, url: string): Promise<Record<string, string>> {
	await page.evaluate(() => sessionStorage.clear());
	await loadPage(page, url);
	return storageOf(page);
}

/** The page's local storage, every key. */
const storageOf = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k) ?? ''])));

/** At most how long a reload is waited on to be still before it is judged. */
const RESTORE_CAP_MS = 5000;
/** At most this long a declared state's capture waits for what its steps started: a timeout of up to a second counts as pending, as the freeze counts it. */
const STEPS_SETTLE_MS = 1000;

/**
 * The page loaded again and judged once its scripts are still (at most RESTORE_CAP_MS): a page restores what it keeps at its own
 * pace (a saved scene read once its fonts are in, a timer), and one read at a fixed moment before that looks like a first visit.
 * Its context tracks what pages have left to run (`trackSettling`) from before the first reload.
 */
async function loadStill(page: Page, url: string): Promise<void> {
	await loadPage(page, url);
	await page.waitForTimeout(300);
	await scriptsStill(page, RESTORE_CAP_MS).catch(() => undefined);
	await finishAnimations(page).catch(() => {});
}

/**
 * The page loaded again with only `store` in its local storage (and no session storage or cookies). The page is left first, for an
 * empty document at its own address, and the storage set there: a page that saves what it holds as it unloads (a scene written on
 * pagehide, or a save still waiting on its timer) would write over what was set while it was open, on some loads and not others.
 */
async function loadWith(page: Page, url: string, store: Readonly<Record<string, string>>): Promise<void> {
	await leave(page, url);
	await page.context().clearCookies();
	await page.evaluate((store) => {
		localStorage.clear();
		sessionStorage.clear();
		for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
	}, store);
	await loadStill(page, url);
}

/** Leaves the page for an empty document served at `url` itself, so the next load starts from a page that runs nothing as it unloads. */
async function leave(page: Page, url: string): Promise<void> {
	const at = (u: URL) => u.href === url;
	const empty = (route: Route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title></title>' });
	await page.route(at, empty, { times: 1 });
	try {
		await page.goto(url, { waitUntil: 'load' });
	} finally {
		await page.unroute(at, empty);
	}
}

/**
 * Which of the elements a state changed the old page keeps in the browser past the visit (indexes into `dependents`): reloaded
 * with its local storage and cookies, the page shows more of what the state put on that element, and less of what it took away, than
 * on a load without them, and what it removed from the end of the body stays away. Only what the state changed is compared: the rest of the element (an id the page makes anew on each load, an
 * Undo inside it that every load starts disabled) shows alike on both loads. For a kept state, the local storage key that keeps it on
 * its own, when one does: the page reads what it keeps from there as it loads.
 */
async function keptInBrowser(page: Page, url: string, dependents: readonly Dependent[], removed: readonly Removed[], elsewhen: () => Promise<Readonly<Record<string, string>>>, leftElsewhen: (key: string) => Promise<string | undefined>): Promise<Kept> {
	const changed: Changed[] = dependents.filter((d) => !d.inside && !d.inLayer && JSON.stringify(d.states.on) !== JSON.stringify(d.states.off)).map((d) => ({ tag: d.sig.slice(0, d.sig.indexOf('|')), on: d.states.on!, off: d.states.off! }));
	if ((!changed.length && !removed.length) || changed.length !== dependents.length) return { restored: [], stored: await storedAfterReload(page, url) };
	await trackSettling(page.context());
	const settle = () => loadStill(page, url);
	// What lasts past the visit: a state the page keeps for the tab only is not one storage() keeps.
	await page.evaluate(() => sessionStorage.clear());
	await settle();
	// What the state left: a page may save on a timer or only as it unloads, so the storage is read after the reload.
	const left = await storageOf(page);
	const kept = await showing(page, changed);
	const keptEnd = await atBodyEnd(page, removed);
	await loadWith(page, url, {});
	const fresh = await showing(page, changed);
	const freshEnd = await atBodyEnd(page, removed);
	const removedKept = removed.length > 0 && keptEnd.every((n, i) => n < freshEnd[i]!);
	const restored = kept.flatMap((_, k) => (toward(kept, fresh, k) > 0 ? [k] : []));
	if (!restored.length && !removedKept) return { restored, stored: left };
	// The key that keeps it: one the state left a value in that a fresh load does not, which on its own takes away what the state
	// removes about as much as the whole storage does.
	const freshStore = await storageOf(page);
	let other: Readonly<Record<string, string>> | undefined;
	for (const key of Object.keys(left).sort()) {
		const off = freshStore[key] === undefined ? [] : [freshStore[key]!];
		if (!storedOn(left[key], off)) continue;
		// What a fresh load leaves that another moment or other randomness changes (a name stamped with the date) is the visit's own:
		// a visitor's fresh load leaves a value no list holds, which would read as the state on.
		if (off.length && (other ??= await elsewhen())[key] !== off[0]) continue;
		await loadWith(page, url, { [key]: left[key]! });
		const alone = await showing(page, changed);
		const aloneEnd = await atBodyEnd(page, removed);
		// Judged on what the state removes, as the check against other states' values is: a small part of what it added may differ
		// from one load to the next (a toolbar icon a saved scene enables), and what is hidden before first paint is what it removed.
		const back = backOf(alone, fresh, restored);
		if ((!restored.length || (back > 0 && back * 2 >= backOf(kept, fresh, restored))) && (!removedKept || aloneEnd.every((n, i) => n < freshEnd[i]!))) {
			// The value the port writes as the state turns on, for a page whose own code that wrote it is replaced (a part closing a
			// dialog): only one the old page leaves alike at another moment and with other randomness, so it holds nothing of the visit.
			const same = (await leftElsewhen(key).catch(() => undefined)) === left[key];
			return { restored, removedKept, stored: left, storedIn: { key, off, ...(same ? { on: left[key]! } : {}) }, changed, fresh, back };
		}
	}
	return { restored, removedKept, stored: left };
}

// Another moment and other randomness for a fresh load: a day, an hour and a minute later, the seed turned.
const ELSEWHEN: FreezeOptions = { ...DEFAULT_FREEZE, time: DEFAULT_FREEZE.time + 25 * 3_600_000 + 60_000, seed: DEFAULT_FREEZE.seed ^ 0x5bd1e995 };

/**
 * What the state's steps leave in `key` on a page whose clock and randomness start elsewhere than the capture's, read as the
 * capture reads it: after a reload once the page's scripts are still.
 */
async function leftElsewhen(browser: Browser, origin: string, url: string, state: DeclaredState, viewport: Viewport, key: string): Promise<string | undefined> {
	const { context, page } = await openPage(browser, captureEnv(origin, { freeze: ELSEWHEN }), viewport);
	try {
		await loadWithout(context, state);
		await trackSettling(context);
		await loadPage(page, url);
		await page.waitForTimeout(300);
		await finishAnimations(page).catch(() => {});
		await replaySteps(page, `declared state "${state.name}", at another moment`, state.steps);
		await page.waitForTimeout(150);
		await page.evaluate(() => sessionStorage.clear());
		await loadStill(page, url);
		return (await storageOf(page))[key];
	} finally {
		await context.close().catch(() => {});
	}
}

/** The local storage a fresh load leaves on a page whose clock and randomness start elsewhere than the capture's. */
async function freshElsewhen(browser: Browser, origin: string, url: string, viewport: Viewport): Promise<Readonly<Record<string, string>>> {
	const { context, page } = await openPage(browser, captureEnv(origin, { freeze: ELSEWHEN }), viewport);
	try {
		await trackSettling(context);
		await loadStill(page, url);
		return await storageOf(page);
	} finally {
		await context.close().catch(() => {});
	}
}

// The declarations are part of the key: a state declared anew is captured anew.
const key = (route: string, states: readonly DeclaredState[]) => createHash('sha256').update(`states:16:${route}|${JSON.stringify(states)}`).digest('hex').slice(0, 16);

/** The viewport a declared state is replayed at. */
export const viewportOf = (state: Pick<DeclaredState, 'viewport'>): Viewport => VIEWPORTS.find((v) => v.name === state.viewport) ?? VIEWPORTS.find((v) => !v.isMobile)!;

/** A state declared with none of `after`, `open`, `variants` or right clicks: one a later state's steps may extend. */
const plain = (s: DeclaredState) => s.after === undefined && s.open === undefined && s.variant === undefined && !rightClicks(s.steps);

/** Whether `a`'s steps are the first of `b`'s, and `b` has more, on the same routes, viewport and missing globals. */
const extendsSteps = (b: DeclaredState, a: DeclaredState) => a !== b && a.steps.length < b.steps.length && (a.routes ?? null) === (b.routes ?? null) && viewportOf(a).name === viewportOf(b).name && withoutKey(a) === withoutKey(b) && a.steps.every((step, i) => isDeepStrictEqual(step, b.steps[i]));

/**
 * The declared state whose steps `state`'s extend, when both are plain: the one with the most steps among those that extend
 * no other themselves, so a state continues from one that continues from none, as a declared `after` does.
 */
export function extendedFrom(state: DeclaredState, declared: readonly DeclaredState[]): DeclaredState | undefined {
	if (!plain(state)) return undefined;
	const roots = declared.filter((a) => plain(a) && !declared.some((z) => plain(z) && extendsSteps(a, z)));
	return roots.filter((a) => extendsSteps(state, a)).sort((x, y) => y.steps.length - x.steps.length)[0];
}

/**
 * `state` captured continuing from `owner`, whose steps its own extend: the rest of its steps replayed once the owner's are,
 * and compared with the owner's state. Undefined, so it is captured on its own, when the old page did not keep every element
 * the owner inserted mounted through the rest, or when it changes outside them an element the owner's own capture changes
 * (that element would show the owner's change or this one's by which state the part left on).
 */
async function captureNested(browser: Browser, origin: string, route: string, state: DeclaredState, owner: DeclaredState, declared: readonly DeclaredState[], ownerCapture: CapturedState | undefined, reached: Set<string>, probes: Map<string, Probe>): Promise<CapturedState | undefined> {
	if (!ownerCapture) return undefined;
	const rest = state.steps.slice(owner.steps.length);
	const words = new Set<string>();
	const nested = await captureState(browser, origin, route, { ...state, after: owner.name, steps: rest }, declared, rest, words, false, probes, true).catch(() => undefined);
	if (!nested?.implied) return undefined;
	const changedByOwner = new Set(ownerCapture.dependents.map((d) => `${d.sig}#${d.nth}`));
	if (nested.dependents.some((d) => !d.inside && !d.inBody && !d.inLayer && changedByOwner.has(`${d.sig}#${d.nth}`))) return undefined;
	for (const w of words) reached.add(w);
	return nested;
}

/** Replays each declared state on a fresh load of the route at its viewport (the desktop's unless it names one) and records what it changed. Cached by route and declarations. */
export async function captureDeclaredStates(browser: Browser, origin: string, route: string, dir: string, declared: readonly DeclaredState[]): Promise<StatesCapture> {
	const file = join(dir, `${key(route, declared)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as StatesCapture, () => undefined);
	if (cached?.route === route) return cached;
	const states: CapturedState[] = [];
	const reached = new Set<string>();
	const probes = new Map<string, Probe>();
	const captured: CapturedState[] = [];
	const owners = new Map(declared.map((s) => [s, extendedFrom(s, declared)] as const));
	// A state whose steps extend another's is captured once that one is: what it changes there is compared with that capture.
	for (const state of [...declared.filter((s) => !owners.get(s)), ...declared.filter((s) => owners.get(s))]) {
		const owner = owners.get(state);
		const nested = owner && (await captureNested(browser, origin, route, state, owner, declared, captured.find((c) => c.name === owner.name), reached, probes));
		if (nested) {
			captured.push(nested);
			continue;
		}
		const first = await captureState(browser, origin, route, state, declared, state.steps, reached, false, probes);
		// Where a right click opens something may follow the pointer: a second capture with the right clicks moved tells which inline values do.
		if (!rightClicks(state.steps) || (!first.dependents.length && !first.layers.length)) {
			captured.push(first);
			continue;
		}
		// The second capture only refines the first: when it cannot be made, the state is written as captured.
		const moved = await captureState(browser, origin, route, state, declared, movedSteps(state.steps, viewportOf(state)), new Set(), true).catch((error: Error) => error.message.split('\n')[0]!);
		const { values, notes } = typeof moved === 'string' ? { values: [], notes: [`${moved}, with its right clicks moved; where it opens is written as captured`] } : pointerValues(first, moved);
		captured.push({ ...first, ...(values.length ? { values } : {}), ...(notes.length ? { valueNotes: notes } : {}) });
	}
	// In the order declared: each state's variable is named in that order.
	for (const state of declared) states.push(captured.find((c) => c.name === state.name)!);
	await checkStoredIn(browser, origin, route, states, probes);
	const capture: StatesCapture = { route, states, ...(reached.size ? { reached: [...reached].sort() } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

/** What one state's capture left for the check of other states' keys: its local storage after its steps and, kept, how to judge it. */
interface Probe {
	readonly viewport: string;
	readonly store: Readonly<Record<string, string>>;
	readonly restored: readonly number[];
	readonly changed?: readonly Changed[];
	readonly fresh?: Counts;
	readonly back?: number;
}

/** At most this many other states' storage are tried against a state's key (each a load of the page). */
const STORED_IN_TRIES = 6;

/**
 * A key that keeps a state on its own may still not be what decides it: a page keeps all its settings in one key, and any visit
 * fills it. Each value other states left in the key that says on is loaded alone. One that takes away less than half as much of
 * what the state removes (what is hidden before first paint) as the key's own value did shows the key holds another setting, and
 * the state loses `storedIn`. One that takes away as much holds the same setting with other contents (a saved scene of other
 * shapes), which may differ in some small part of what the state added.
 */
async function checkStoredIn(browser: Browser, origin: string, route: string, states: CapturedState[], probes: ReadonlyMap<string, Probe>): Promise<void> {
	for (const [i, captured] of states.entries()) {
		const own = probes.get(captured.name);
		const { storedIn } = captured;
		if (!storedIn || !own?.changed || !own.fresh) continue;
		// Each other value of the key alone: what else a state left in storage may change the page for reasons of its own.
		const others = [...new Set([...probes].filter(([name, p]) => name !== captured.name && p.viewport === own.viewport && storedOn(p.store[storedIn.key], storedIn.off)).map(([, p]) => p.store[storedIn.key]!))].slice(0, STORED_IN_TRIES);
		if (!others.length) continue;
		const { context, page } = await openPage(browser, captureEnv(origin), viewportOf({ viewport: captured.viewport }));
		await trackSettling(context);
		try {
			const url = new URL(route, origin).href;
			await loadPage(page, url);
			for (const value of others) {
				await loadWith(page, url, { [storedIn.key]: value });
				const now = await showing(page, own.changed);
				// The same setting with other contents (another scene saved) takes away as much of what the state removes as the key's
				// own value; another setting in one shared key takes away next to none of it.
				if (backOf(now, own.fresh!, own.restored) * 2 >= (own.back ?? 0)) continue;
				const { storedIn: _, ...without } = captured;
				states[i] = without;
				break;
			}
		} finally {
			await context.close().catch(() => {});
		}
	}
}

/** One declared state replayed with the given steps on a fresh load of the route, against the page as loaded (or the state it continues from); the class and id words it reached go into `reached`. */
async function captureState(browser: Browser, origin: string, route: string, state: DeclaredState, declared: readonly DeclaredState[], steps: readonly (DeclaredStep | MovedRightClick)[], reached: Set<string>, refining = false, probes?: Map<string, Probe>, nest = false): Promise<CapturedState> {
	const viewport = viewportOf(state);
	const { context, page, log } = await openPage(browser, captureEnv(origin), viewport);
	try {
		// What the page has left to run, tracked from its load: the capture waits for what the steps started.
		await trackSettling(context);
		await loadWithout(context, state);
		await loadPage(page, new URL(route, origin).href);
		await page.waitForTimeout(300);
		await finishAnimations(page).catch(() => {});
		const atLoad = await documentWords(page);
		let after: StateOwner | undefined;
		let opened: CapturedState['opened'];
		// Signed at load as well for a state reached from the page as loaded: what it removes from the end of the body is named so.
		await markLoaded(page);
		if (state.after !== undefined) {
			if (typeof state.after !== 'string') {
				const control = await locate(page, state.after).elementHandle({ timeout: 2000 }).catch(() => null);
				const at = control && (await control.evaluate((el) => (window as unknown as { __mmLoadSig: Map<Element, [string, number]> }).__mmLoadSig.get(el) ?? null));
				if (!at) throw new Error(`declared state "${state.name}": the control it continues from is not on the page as loaded`);
				after = { control: { sig: at[0], nth: at[1] }, ...(viewport.isMobile ? { viewport: viewport.name } : {}) };
			} else after = { state: state.after };
			await replaySteps(page, `declared state "${state.name}", reaching the state it continues from`, stepsOf(state.after, declared));
			if (typeof state.after === 'string') await markOwnerInserted(page);
		}
		if (state.open !== undefined) opened = await openPopover(page, state.name, state.open);
		const base = await snapshot(page);
		await keepLoaded(page);
		await page.evaluate(() => void ((window as unknown as { __mmBodyKids: Element[] }).__mmBodyKids = [...document.body.children]));
		// What its steps sent to a host convert was told to block: stopped, and recorded with the step that sent it, for the port to send.
		const blocked: BlockedRequest[] = [];
		const named = namedBlocks();
		let step = 0;
		const sent = (kind: string, method: string, url: string) => {
			if (step && named(new URL(url).hostname)) blocked.push({ step, kind, method, url });
		};
		const onRequest = (request: Request) => sent(request.resourceType(), request.method(), request.url());
		context.on('request', onRequest);
		// A socket never reaches the request route: the page's log lists those to blocked hosts, read as each step starts.
		let socketsSeen = log.blockedSockets.length;
		const socketsUpTo = () => {
			for (const url of log.blockedSockets.slice(socketsSeen)) sent('websocket', 'GET', url);
			socketsSeen = log.blockedSockets.length;
		};
		await replaySteps(page, `declared state "${state.name}"`, steps, (i) => {
			socketsUpTo();
			step = i;
		});
		await page.waitForTimeout(150);
		// A debounce the last step started (a panel that reads a size 500 ms after it opens) has run before the capture, on a
		// fast machine as on a slow one: otherwise which value is captured depends on how long the steps took.
		await settle(page, STEPS_SETTLE_MS);
		socketsUpTo();
		context.off('request', onRequest);
		const now = await snapshot(page);
		const found = await dependentsOf(page, [], base, [now], base);
		const [on, off, sigs, inside] = await Promise.all([dependentMarkup(page, found), dependentMarkup(page, found, true), loadedSigs(page, found.map((f) => f.index)), after ? insideOf(page, (indexes) => indexes.map((i) => (window as unknown as { __mmAll: Element[] }).__mmAll[i]!), found.map((f) => f.index)) : []]);
		const inLayer = opened ? await inPopover(page, found.map((f) => f.index)) : [];
		const inBody = typeof state.after === 'string' ? await inOwnerLayers(page, found.map((f) => f.index)) : [];
		const dependents = found.map((d, k) => ({ ...sigs[k]!, states: { on: on[k]!, off: off[k]! }, ...(d.loaded ? { loaded: d.loaded } : {}), ...(inLayer[k] ? { inLayer: inLayer[k] } : inside[k] ? { inside: inside[k] } : inBody[k] ? { inBody: inBody[k] } : {}) }));
		// Found continuing: only when every element the state it continues from inserted is still the one mounted.
		const implied = nest && (await ownerKept(page));
		const layers = await addedToBody(page);
		const removed = !after && !opened ? await removedFromBody(page) : [];
		for (const w of newWords(atLoad, await documentWords(page))) reached.add(w);
		// Only a state reached from the page as loaded, changing elements in place, and one at a time (no variants), can be told apart on a reload.
		// Each element is judged on its own: a state can keep one thing (a tip hidden for good) and not another (an Undo enabled for the visit).
		const url = new URL(route, origin).href;
		const kept: Kept = !refining && !after && !opened && !layers.length && !state.variant ? await keptInBrowser(page, url, dependents, removed, () => freshElsewhen(browser, origin, url, viewport), (key) => leftElsewhen(browser, origin, url, state, viewport, key)) : { restored: [] };
		const { restored, storedIn, removedKept } = kept;
		// What it removed from the end of the body belongs to the whole state: it is kept only when the state is kept whole.
		if (probes) probes.set(state.name, { viewport: viewport.name, store: kept.stored ?? (await storedAfterReload(page, url)), ...(kept.changed && kept.fresh ? { changed: kept.changed, fresh: kept.fresh } : {}), ...(kept.back !== undefined ? { back: kept.back } : {}), restored });
		const saved = restored.length === dependents.length && (removed.length ? Boolean(removedKept) : restored.length > 0);
		const partly = restored.length > 0 && !saved;
		return { name: state.name, dependents, layers, ...(removed.length ? { removed } : {}), ...(after ? { after } : {}), ...(implied ? { implied: true as const } : {}), ...(opened ? { opened } : {}), ...(viewport.isMobile ? { viewport: viewport.name } : {}), ...(state.variant ? { variant: state.variant } : {}), ...(saved ? { saved: true as const } : {}), ...(partly ? { savedDependents: restored } : {}), ...(storedIn ? { storedIn } : {}), ...(blocked.length ? { blocked } : {}) };
	} finally {
		await context.close().catch(() => {});
	}
}
