// Markup a state inserts (a tool's properties panel) is used like the page's own, with that state on.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { parseFragment } from 'parse5';
import { openPage } from '../check/browser.ts';
import { finishAnimations } from '../check/capture.ts';
import { markHandlers } from '../check/handlers.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { loadWithout, replaySteps, viewportOf, type CapturedState, type DeclaredState, type DeclaredStep } from './declared-states.ts';
import { attr, childrenOf, elementChildren, outer, setAttr, type Element as Tree } from './dom.ts';
import { insideOf, markLoaded } from './inside.ts';
import { documentWords, newWords } from './reached-words.ts';
import { writeRecording } from './recording-file.ts';
import { bodyHash, CONTROLS, press, quiet, reveal, undo, type InsideAt, type Revealed, type Reveal, type StateOwner } from './reveal.ts';
import { trackSettling } from './settle.ts';
import type { Limit } from './limit.ts';
import type { Dependent, ToggleGroup } from './toggles.ts';

const PHONE = VIEWPORTS.find((v) => v.isMobile)!;

/** Where an owner holds a piece of inserted markup: the dependent at load it went into and which of its children it is. */
export interface InsertedRoot {
	readonly holder: { readonly sig: string; readonly nth: number };
	readonly child: number;
}

/** Another owner that inserts the same markup, and where it holds it. */
export type AlsoInserted = InsertedRoot & { readonly owner: StateOwner };

/**
 * A state to turn on, and the children it inserts that a control inside may sit in; each with the later owners that insert
 * the same markup (`also`), where a control that could not be used with this state on is used instead.
 */
export interface InsertedOwner {
	readonly owner: StateOwner;
	readonly roots: readonly (InsertedRoot & { readonly also?: readonly AlsoInserted[] })[];
}

export interface InsertedCapture {
	readonly route: string;
	/** Each control's reveal, `within` the state that inserted it. */
	readonly reveals: readonly Reveal[];
	readonly skipped: readonly string[];
	/** The class and id words the document held after a use that it did not hold at load. */
	readonly reached?: readonly string[];
}

const ownerId = (owner: StateOwner) => ('state' in owner ? `state:${owner.state}` : `control:${owner.control.sig}#${owner.control.nth}${owner.viewport ? `@${owner.viewport}` : ''}`);

/**
 * The state key each dependent records a control's choice under, as one click on a fresh load shows it: the radio's
 * index (with what its tap opened, where the dependent records that), or a toggle's state other than its first.
 */
function choiceOf(groups: readonly ToggleGroup[], control: { readonly sig: string; readonly nth: number }): { group: ToggleGroup; key: (d: Dependent) => string } | undefined {
	for (const group of groups) {
		const k = group.controls.findIndex((c) => c.sig === control.sig && c.nth === control.nth);
		if (k < 0) continue;
		if (group.kind !== 'radio') return { group, key: () => (group.controls[k]!.initial ? 'off' : 'on') };
		return { group, key: (d) => (group.opens?.includes(k) && d.states[`open${k}`] ? `open${k}` : String(k)) };
	}
	return undefined;
}

/** The dependents a state's markup is recorded in, each with the state key holding that state's markup. */
function dependentsIn(owner: StateOwner, groups: readonly ToggleGroup[], states: readonly CapturedState[], phone: readonly ToggleGroup[]): { dependent: Dependent; key: string }[] {
	if ('state' in owner) return (states.find((s) => s.name === owner.state)?.dependents ?? []).filter((d) => !d.inLayer).map((dependent) => ({ dependent, key: 'on' }));
	const choice = choiceOf(owner.viewport ? phone : groups, owner.control);
	return choice ? (choice.group.dependents ?? []).map((dependent) => ({ dependent, key: choice.key(dependent) })) : [];
}

/** The markup the owner inserted as the child `child` of the dependent `holder`; undefined when that child is one the page loaded with. */
export function insertedMarkup(owner: StateOwner, holder: { readonly sig: string; readonly nth: number }, child: number, groups: readonly ToggleGroup[], states: readonly CapturedState[], phone: readonly ToggleGroup[] = []): string | undefined {
	const found = dependentsIn(owner, groups, states, phone).find(({ dependent }) => dependent.sig === holder.sig && dependent.nth === holder.nth && !dependent.inside);
	const held = found?.dependent.states[found.key]?.held?.[child];
	return typeof held === 'string' ? held : undefined;
}

/**
 * The states to turn on so each distinct inserted child is looked in once: toggle choices, declared states, then the phone
 * copies' toggle choices. A child is looked in with the first owner that inserts it; the later owners inserting the same
 * markup are kept beside it, in that order.
 */
export function insertedOwners(groups: readonly ToggleGroup[], states: readonly CapturedState[], phone: readonly ToggleGroup[] = []): InsertedOwner[] {
	const seen = new Map<string, AlsoInserted[]>();
	const out: { owner: StateOwner; roots: (InsertedRoot & { also: AlsoInserted[] })[] }[] = [];
	// The radio chosen at load inserts nothing when clicked, unless its tap opens something beside the choice.
	const choices = (list: readonly ToggleGroup[], viewport?: string): StateOwner[] => list.flatMap((g) => g.controls.flatMap((c, k) => (g.kind === 'radio' && c.initial && !g.opens?.includes(k) ? [] : [{ control: { sig: c.sig, nth: c.nth }, ...(viewport ? { viewport } : {}) }])));
	const owners: StateOwner[] = [...choices(groups), ...states.filter((s) => !s.after).map((s) => ({ state: s.name })), ...choices(phone, PHONE.name)];
	for (const owner of owners) {
		const roots: (InsertedRoot & { also: AlsoInserted[] })[] = [];
		for (const { dependent, key } of dependentsIn(owner, groups, states, phone)) {
			if (dependent.inside) continue;
			for (const [child, held] of (dependent.states[key]?.held ?? []).entries()) {
				if (typeof held !== 'string') continue;
				const holder = { sig: dependent.sig, nth: dependent.nth };
				const also = seen.get(held);
				if (also) {
					also.push({ owner, holder, child });
					continue;
				}
				const root = { holder, child, also: [] as AlsoInserted[] };
				seen.set(held, root.also);
				roots.push(root);
			}
		}
		if (roots.length) out.push({ owner, roots });
	}
	return out.map(({ owner, roots }) => ({ owner, roots: roots.map(({ also, ...root }) => (also.length ? { ...root, also } : root)) }));
}

/** Presses a control the page held as loaded, found by its signature, and waits for what it started. */
export async function choose(page: Page, control: { readonly sig: string; readonly nth: number }): Promise<void> {
	const handle = await page.evaluateHandle(([sig, nth]) => {
		const w = window as unknown as { __mmLoadSig: Map<Element, [string, number]> };
		for (const [el, [s, n]] of w.__mmLoadSig) if (s === sig && n === nth) return el;
		return null;
	}, [control.sig, control.nth] as const);
	const el = handle.asElement();
	if (!el) throw new Error(`${control.sig}#${control.nth} is not on the page as loaded`);
	// The page's handling of the press is not timed against finding the control: /examples/dashboard took over 2 s to
	// redraw a chart for "Last 3 months" on one of two recordings (record-twice, run 49092863529).
	await press(el);
	await page.waitForTimeout(150);
	await finishAnimations(page).catch(() => {});
}

const key = (route: string, owners: readonly InsertedOwner[], steps: readonly (readonly [string, readonly DeclaredStep[]])[], without: readonly (readonly [string, readonly string[]])[]) => createHash('sha256').update(`inserted:5:${route}|${JSON.stringify(owners)}|${JSON.stringify(steps)}${without.length ? `|${JSON.stringify(without)}` : ''}`).digest('hex').slice(0, 16);

/** At most this many controls inside inserted markup are used on one route. */
const INSERTED_MAX = 60;

/** Uses each control inside inserted markup with its state on, on fresh loads at the state's viewport; cached by route, owners and declarations. */
export async function captureInserted(browser: Browser, origin: string, route: string, dir: string, groups: readonly ToggleGroup[], states: readonly CapturedState[], declared: readonly DeclaredState[], limit: Limit = (task) => task(), phone: readonly ToggleGroup[] = []): Promise<InsertedCapture> {
	const planned = insertedOwners(groups, states, phone);
	if (!planned.length) return { route, reveals: [], skipped: [] };
	// The declared states turned on: the planned owners, then those holding the same markup, each once.
	const turned = [...new Set([...planned.map(({ owner }) => owner), ...planned.flatMap(({ roots }) => roots.flatMap((r) => (r.also ?? []).map((a) => a.owner)))].flatMap((owner) => ('state' in owner ? [owner.state] : [])))];
	const steps = turned.map((name) => [name, declared.find((s) => s.name === name)?.steps ?? []] as const);
	const without = turned.map((name) => [name, declared.find((s) => s.name === name)?.without ?? []] as const).filter(([, w]) => w.length);
	const file = join(dir, `${key(route, planned, steps, without)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as InsertedCapture, () => undefined);
	if (cached?.route === route) return cached;
	// A state replayed at another viewport is used there, where its controls are.
	const viewportFor = (owner: StateOwner) => ('state' in owner ? viewportOf(states.find((s) => s.name === owner.state) ?? {}) : owner.viewport ? PHONE : VIEWPORTS[0]!);
	const open = async (owner: StateOwner) => {
		const { context, page } = await openPage(browser, captureEnv(origin), viewportFor(owner));
		try {
			// A state that loads without some window globals is used on such a page, where its markup is.
			if ('state' in owner) await loadWithout(context, declared.find((s) => s.name === owner.state));
			await trackSettling(context);
			await loadPage(page, new URL(route, origin).href);
			await quiet(page, 300);
			const atLoad = await documentWords(page);
			await markLoaded(page);
			if ('state' in owner) await replaySteps(page, `declared state "${owner.state}"`, steps.find(([name]) => name === owner.state)?.[1] ?? []);
			else await choose(page, owner.control);
			await page.mouse.move(1, 1).catch(() => {});
			await quiet(page, 150);
			await markInsertedHover(page);
			return { context, page, atLoad, baseline: await bodyHash(page) };
		} catch (error) {
			await context.close().catch(() => {});
			throw error;
		}
	};
	// Every owner is opened: an element whose own listener shows something on hover carries no mark in the markup.
	const owners = planned;
	const selectors = CONTROLS.filter(([, action]) => action === 'click' || action === 'hover');
	const find = async (page: Page, roots: InsertedOwner['roots']) => {
		const found = await page.evaluate((controls) => {
			const w = window as unknown as { __mmLoadSig: Map<Element, unknown>; __mmFound: Element[] };
			const pathOf = (el: Element): number[] => {
				const out: number[] = [];
				for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) out.unshift([...node.parentElement!.children].indexOf(node));
				return out;
			};
			w.__mmFound = [];
			const out: { path: number[]; action: string; visible: boolean; listener?: true }[] = [];
			const push = (el: Element, action: string, listener: boolean) => {
				const rect = el.getBoundingClientRect();
				const style = getComputedStyle(el);
				w.__mmFound.push(el);
				out.push({ path: pathOf(el), action, visible: rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.pointerEvents !== 'none', ...(listener ? { listener: true as const } : {}) });
			};
			for (const [selector, action] of controls) {
				for (const el of document.body.querySelectorAll(selector)) {
					if (w.__mmLoadSig.has(el) || el.closest('template') || w.__mmFound.includes(el)) continue;
					push(el, action, false);
				}
			}
			const hover = (globalThis as { __markless_migrate_hover__?: WeakSet<Element> }).__markless_migrate_hover__;
			const fields = 'a[href], input, select, textarea, label';
			const controlsFound = [...w.__mmFound];
			for (const el of document.body.querySelectorAll('*')) {
				if (!hover?.has(el) || w.__mmLoadSig.has(el) || el.closest('template') || el.closest(fields) || controlsFound.some((c) => c.contains(el))) continue;
				push(el, 'hover', true);
			}
			return out;
		}, selectors as unknown as [string, string][]);
		const at = await insideOf(page, () => (window as unknown as { __mmFound: Element[] }).__mmFound, undefined);
		return found.map((f, i) => ({ ...f, at: at[i] })).filter((f): f is typeof f & { at: InsideAt } => f.visible && f.at !== null && roots.some((r) => r.holder.sig === f.at!.holder.sig && r.holder.nth === f.at!.holder.nth && r.child === f.at!.child));
	};
	type Found = Awaited<ReturnType<typeof find>>[number];
	type Opened = NonNullable<Awaited<ReturnType<typeof open>>>;
	/** Uses one control with its owner's state on: its reveal, or why it could not be used; undefined when it added nothing. */
	const use = async (opened: Opened, owner: StateOwner, c: Found, reached: Set<string>): Promise<Reveal | string | undefined> => {
		const id = `mm-in-${createHash('sha256').update(`${ownerId(owner)}|${JSON.stringify(c.at)}`).digest('hex').slice(0, 10)}`;
		await opened.page.evaluate(() => void ((window as unknown as { __mmBeforeUse: Set<Element> }).__mmBeforeUse = new Set(document.body.querySelectorAll('*'))));
		const used = await reveal(opened.page, { path: c.path, key: id, sig: '', nth: 0, action: c.action as 'click' | 'hover', visible: true });
		const added = c.listener && typeof used !== 'string' ? used.filter((a) => a.into === 'body') : used;
		if (typeof added === 'string') return `${ownerId(owner)} ${id}: ${added}`;
		if (!added.length) return undefined;
		// Where each piece mounted, when that is inside the markup that holds the control (a popover rendered in its panel): written there.
		const mounts = await insideOf(opened.page, (paths) => paths.map((p) => {
			let el: Element | undefined = document.body;
			for (const i of p ?? []) el = el?.children[i];
			return p && el ? el : document.body;
		}), added.map((a) => (Array.isArray(a.into) ? (a.into as number[]) : null)));
		const inOwn = (m: InsideAt | null | undefined): m is InsideAt => Boolean(m && m.holder.sig === c.at.holder.sig && m.holder.nth === c.at.holder.nth && m.child === c.at.child);
		const loaded = (await asLoaded(opened.page, added)).map((a, i) => (a.into === 'body' && inOwn(mounts[i]) ? { ...a, mounted: mounts[i] } : a));
		const found: Reveal = { key: id, path: [-1], action: c.action as 'click' | 'hover', viewport: viewportFor(owner).name, added: loaded, within: { owner, at: c.at } };
		for (const w of newWords(opened.atLoad, await documentWords(opened.page))) reached.add(w);
		return found;
	};
	/**
	 * A control its owner could not use, used with each later owner that inserts the same markup in turn, until one can:
	 * what another state left over it (a hint covering it) is not what the control does. The first use that is not refused.
	 */
	const useElsewhere = async (at: InsideAt, also: readonly AlsoInserted[], reached: Set<string>): Promise<Reveal | undefined | false> => {
		for (const other of also) {
			const opened = await open(other.owner).catch(() => undefined);
			if (!opened) continue;
			try {
				const root = { holder: other.holder, child: other.child };
				const c = (await find(opened.page, [root])).find((f) => f.at.holder.sig === root.holder.sig && f.at.holder.nth === root.holder.nth && f.at.child === root.child && f.at.tag === at.tag && f.at.path.join() === at.path.join());
				if (!c) continue;
				const got = await use(opened, other.owner, c, reached);
				if (typeof got !== 'string') return got;
			} finally {
				await opened.context.close().catch(() => {});
			}
		}
		return false;
	};
	const alsoAt = (roots: InsertedOwner['roots'], at: InsideAt) => roots.find((r) => r.holder.sig === at.holder.sig && r.holder.nth === at.holder.nth && r.child === at.child)?.also ?? [];
	// Each state on a page of its own, in a slot of `limit`, joined in the owners' order.
	const used = await Promise.all(
		owners.map(({ owner, roots }) =>
			limit(async () => {
				const reveals: Reveal[] = [];
				const skipped: string[] = [];
				const reached = new Set<string>();
				// Why a control could not be used, unless a later owner inserting the same markup can use it; its reveal kept in this one's place.
				const refused = async (at: InsideAt, why: string) => {
					const elsewhere = await useElsewhere(at, alsoAt(roots, at), reached);
					if (elsewhere === false) skipped.push(why);
					else if (elsewhere) reveals.push(elsewhere);
				};
				let opened = await open(owner).catch((error: Error) => void skipped.push(`${ownerId(owner)}: ${error.message.split('\n')[0]}`));
				if (!opened) return { reveals, skipped, reached };
				try {
					const inside = await find(opened.page, roots);
					for (const [n, first] of inside.slice(0, INSERTED_MAX).entries()) {
						if (n > 0 && !opened) opened = await open(owner).catch(() => undefined);
						if (!opened) break;
						const c = n === 0 ? first : (await find(opened.page, roots)).find((f) => JSON.stringify(f.at) === JSON.stringify(first.at));
						if (!c) {
							await refused(first.at, `${ownerId(owner)}: a control inside what it inserted was not found again`);
							continue;
						}
						const got = await use(opened, owner, c, reached);
						if (typeof got === 'string') await refused(c.at, got);
						else if (got) reveals.push(got);
						if (!(await undo(opened.page, undefined, opened.baseline))) {
							await opened.context.close().catch(() => {});
							opened = undefined;
						}
					}
				} finally {
					await opened?.context.close().catch(() => {});
				}
				return { reveals, skipped, reached };
			}),
		),
	);
	const reached = [...new Set(used.flatMap((u) => [...u.reached]))].sort();
	const capture: InsertedCapture = { route, reveals: used.flatMap((u) => u.reveals).slice(0, INSERTED_MAX), skipped: used.flatMap((u) => u.skipped), ...(reached.length ? { reached } : {}) };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

const HOVER_PROBE = 'data-mm-hover-probe';

/** Marks, as check's markHandlers does, the inserted elements that listen for the pointer arriving over them. */
async function markInsertedHover(page: Page): Promise<void> {
	const marked = await page.evaluate((probe) => {
		const w = window as unknown as { __mmLoadSig: Map<Element, unknown> };
		let n = 0;
		for (const el of document.body.querySelectorAll('*')) {
			if (w.__mmLoadSig.has(el) || el.closest('template') || (el.parentElement && el.parentElement !== document.body && !w.__mmLoadSig.has(el.parentElement))) continue;
			el.setAttribute(probe, '');
			n++;
		}
		return n;
	}, HOVER_PROBE);
	if (!marked) return;
	await markHandlers(page, `[${HOVER_PROBE}]`);
	await page.evaluate((probe) => {
		for (const el of document.querySelectorAll(`[${probe}]`)) el.removeAttribute(probe);
	}, HOVER_PROBE);
}

/** What a use added, its paths as the page loaded; what went into the inserted markup itself goes to the end of the body. */
async function asLoaded(page: Page, added: readonly Revealed[]): Promise<Revealed[]> {
	return page.evaluate((added) => {
		const w = window as unknown as { __mmLoadKids: Map<Element, Element[]>; __mmBeforeUse: Set<Element> };
		return added.map((a) => {
			if (!Array.isArray(a.into)) return a;
			let el: Element | undefined = document.body;
			for (const i of a.into as number[]) el = el?.children[i];
			const ancestors: string[] = [];
			for (let node = el; node && node !== document.body; node = node.parentElement ?? undefined) ancestors.unshift((node.cloneNode(false) as Element).outerHTML);
			const atBody = { ...a, into: 'body' as const, before: -1, ...(ancestors.length ? { ancestors } : {}) };
			if (!el || !w.__mmLoadKids.has(el)) return atBody;
			const path: number[] = [];
			for (let node: Element = el; node !== document.body; node = node.parentElement!) {
				const at = w.__mmLoadKids.get(node.parentElement!)?.indexOf(node) ?? -1;
				if (at < 0) return atBody;
				path.unshift(at);
			}
			const loaded = w.__mmLoadKids.get(el)!;
			const siblings = [...el.children].filter((c) => w.__mmBeforeUse.has(c));
			const from = a.before >= 0 ? siblings.indexOf(siblings[a.before]!) : -1;
			const next = from < 0 ? undefined : siblings.slice(from).find((c) => loaded.includes(c));
			return { ...a, into: path, before: next ? loaded.indexOf(next) : -1 };
		});
	}, added as Revealed[]);
}

/** A mark convert writes on an element of inserted markup: an attribute, at a path below the inserted child. */
interface Mark {
	readonly path: readonly number[];
	readonly tag: string;
	readonly name: string;
	readonly value: string;
}

/** Marks every copy of a piece of inserted markup; a mark whose element is not there is named in `notes`. */
function marked(html: string, marks: readonly Mark[], notes: string[]): string {
	const fragment = parseFragment(html) as unknown as Tree;
	const top = elementChildren(fragment)[0];
	if (!top) return html;
	for (const m of marks) {
		let el: Tree | undefined = top;
		for (const i of m.path) el = el ? elementChildren(el)[i] : undefined;
		if (!el || el.tagName !== m.tag) {
			notes.push(`a <${m.tag}> inside inserted markup is not where its capture found it (${m.name}="${m.value}")`);
			continue;
		}
		// Several layers may mount in one element: each is named.
		if (m.name === LAYER_AT) {
			const named = attr(el, LAYER_AT)?.split(' ') ?? [];
			if (!named.includes(m.value)) setAttr(el, LAYER_AT, [...named, m.value].join(' '));
			continue;
		}
		// Several continuing states may change one element (a declaration's variants): each is named.
		if (m.name === INSIDE) {
			const named = insideChanges(el);
			if (!named.includes(m.value)) setAttr(el, INSIDE, [...named, m.value].join(' '));
			continue;
		}
		setAttr(el, m.name, m.value);
	}
	return childrenOf(fragment).map((n) => outer(n)).join('');
}

/** What a declared state that continues from another changes inside that one's inserted markup, by the mark (data-mm-inside) on the element. */
export interface InsideChange {
	readonly state: string;
	readonly dependent: Dependent;
}

/** Marks every copy of inserted markup: a captured control with its layer's key (data-mm-key), a continuing state's change with data-mm-inside. */
export function markInserted(groups: readonly ToggleGroup[], states: readonly CapturedState[], reveals: readonly Reveal[], notes: string[], phone: readonly ToggleGroup[] = []): { groups: ToggleGroup[]; states: CapturedState[]; phone: ToggleGroup[]; changes: Map<string, InsideChange> } {
	const marks = new Map<string, Mark[]>();
	const add = (owner: StateOwner, at: InsideAt, name: string, value: string) => {
		const html = insertedMarkup(owner, at.holder, at.child, groups, states, phone);
		if (html === undefined) return notes.push(`${ownerId(owner)} inserted nothing at ${at.holder.sig}#${at.holder.nth} child ${at.child}, where ${name}="${value}" was captured`);
		(marks.get(html) ?? marks.set(html, []).get(html)!).push({ path: at.path, tag: at.tag, name, value });
	};
	for (const r of reveals) {
		if (!r.within) continue;
		add(r.within.owner, r.within.at, 'data-mm-key', r.key);
		r.added.forEach((a, i) => a.mounted && add(r.within!.owner, a.mounted, LAYER_AT, layerAtId(r.key, i)));
	}
	const changes = new Map<string, InsideChange>();
	for (const s of states) {
		if (!s.after) continue;
		const owner = s.after;
		s.dependents.forEach((dependent, i) => {
			const id = `${s.name}#${i}`;
			if (dependent.inside) {
				changes.set(id, { state: s.name, dependent });
				add(owner, dependent.inside, 'data-mm-inside', id);
				return;
			}
			const at = dependent.inBody;
			if (!at || !('state' in owner)) return;
			// Inside what the state it continues from added at the end of the body (a dialog it portaled there).
			const html = states.find((o) => o.name === owner.state)?.layers[at.layer];
			if (html === undefined) return void notes.push(`state:${owner.state} added nothing at the end of the body as its layer ${at.layer}, where data-mm-inside="${id}" was captured`);
			changes.set(id, { state: s.name, dependent });
			(marks.get(html) ?? marks.set(html, []).get(html)!).push({ path: at.path, tag: at.tag, name: 'data-mm-inside', value: id });
		});
	}
	if (!marks.size) return { groups: [...groups], states: [...states], phone: [...phone], changes };
	const done = new Map<string, string>();
	const mark = (html: string) => (marks.has(html) ? (done.get(html) ?? done.set(html, marked(html, marks.get(html)!, notes)).get(html)!) : html);
	const withMarks = (d: Dependent): Dependent => (d.inside || !Object.values(d.states).some((st) => st.held?.some((h) => typeof h === 'string' && marks.has(h))) ? d : { ...d, states: Object.fromEntries(Object.entries(d.states).map(([k, st]) => [k, st.held ? { ...st, held: st.held.map((h) => (typeof h === 'string' ? mark(h) : h)) } : st])) });
	const marking = (g: ToggleGroup) => (g.dependents ? { ...g, dependents: g.dependents.map(withMarks) } : g);
	return {
		groups: groups.map(marking),
		states: states.map((s) => ({ ...s, dependents: s.dependents.map(withMarks), layers: s.layers.map(mark) })),
		phone: phone.map(marking),
		changes,
	};
}

/** The mark on the element of inserted markup a layer mounted in (several, space-separated): the layer is written there, in place. */
export const LAYER_AT = 'data-mm-layer-at';
/** A layer's id in LAYER_AT: its reveal's key and which piece of what the use added it is. */
export const layerAtId = (key: string, piece: number) => `${key}#${piece}`;
/** The layers an element of inserted markup holds, by LAYER_AT. */
export const layersAt = (el: Tree): string[] => attr(el, LAYER_AT)?.split(' ').filter(Boolean) ?? [];

/** The mark on an element of inserted markup that continuing states change: each change's id, space-separated. */
export const INSIDE = 'data-mm-inside';
/** The changes continuing states make to an element of inserted markup, by id (none when it is no such element). */
export const insideChanges = (el: Tree): string[] => attr(el, INSIDE)?.split(' ').filter(Boolean) ?? [];

/** A change a declared state makes inside the popover it opened: which element of the popover's reveal (as `inLayer` counts them), the path below it, and the change's id. */
export interface PopoverMark {
	readonly top: number;
	readonly path: readonly number[];
	readonly tag: string;
	readonly id: string;
}

/** What each declared state that opens a popover changes inside it, by the key of each reveal that captured that popover. */
export function popoverChanges(groups: readonly ToggleGroup[], states: readonly CapturedState[], reveals: readonly Reveal[], notes: string[], phone: readonly ToggleGroup[] = []): { marks: Map<string, PopoverMark[]>; changes: Map<string, InsideChange> } {
	const marks = new Map<string, PopoverMark[]>();
	const changes = new Map<string, InsideChange>();
	const markup = (owner: StateOwner, at: InsideAt) => insertedMarkup(owner, at.holder, at.child, groups, states, phone);
	for (const s of states) {
		const opened = s.opened;
		if (!opened || !s.dependents.some((d) => d.inLayer)) continue;
		const keys = reveals
			.filter((r) => {
				if (r.viewport !== viewportOf(s).name) return false;
				if ('control' in opened) return !r.within && r.sig === opened.control.sig && (r.nth ?? 0) === opened.control.nth;
				if (!r.within || !s.after || r.within.at.tag !== opened.at.tag || r.within.at.path.join() !== opened.at.path.join()) return false;
				const html = markup(s.after, opened.at);
				return html !== undefined && markup(r.within.owner, r.within.at) === html;
			})
			.map((r) => r.key);
		if (!keys.length) notes.push(`declared state "${s.name}" opens a popover no capture holds; what it changes there is not written`);
		s.dependents.forEach((dependent, i) => {
			const at = dependent.inLayer;
			if (!at) return;
			const id = `${s.name}#${i}`;
			// The popover's own element is placed by its part: where the old page put it is not the state's.
			changes.set(id, { state: s.name, dependent: at.path.length ? dependent : { ...dependent, states: Object.fromEntries(Object.entries(dependent.states).map(([k, st]) => [k, { ...st, attrs: Object.fromEntries(Object.entries(st.attrs).filter(([a]) => a !== 'style')) }])) } });
			for (const key of keys) (marks.get(key) ?? marks.set(key, []).get(key)!).push({ top: at.top, path: at.path, tag: at.tag, id });
		});
	}
	return { marks, changes };
}
