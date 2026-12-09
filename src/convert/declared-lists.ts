// Lists whose rows the page computes while it is used (search results, one row per match), declared by the site in
// lib/site/lists.json: the old page's row markup is the template of a keyed @for over items a part supplies.
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseFragment } from 'parse5';
import type { Browser } from 'playwright';
import { openPage } from '../check/browser.ts';
import { finishAnimations } from '../check/capture.ts';
import { loadPage } from '../check/infrastructure.ts';
import type { Target } from '../check/journeys.ts';
import { VIEWPORTS } from '../check/types.ts';
import { captureEnv } from './capture-env.ts';
import { loadWithout, replaySteps, stepsOf, type DeclaredState, type DeclaredStep } from './declared-states.ts';
import { attr, childrenOf, elementChildren, isElement, isText, outer, remove, walk, type Element as HtmlElement, type Node as HtmlNode, type ParentNode as HtmlParent } from './dom.ts';
import { writeRecording } from './recording-file.ts';
import { lit, mergeBindings, type Binding } from './tsrx.ts';

/** What varies from row to row: the text of an element of the row, an attribute's value, or an element's whole markup. */
export type ListField =
	/** The text of the element `text` selects in the row (`:scope` for the row); around its child elements, one string per gap. */
	| { readonly text: string }
	/** The value of attribute `attr` on the element `in` selects (the row when absent); null removes it. */
	| { readonly attr: string; readonly in?: string }
	/** Which of the markups the element `markup` selects showed in the capture, named by the row's `by` field there. */
	| { readonly markup: string; readonly by: string };

export interface DeclaredList {
	/** What the port's parts supply its items by (the `mmlist` event's `name`). */
	readonly name: string;
	/** The routes it is declared on, as a pattern over the route; every route when absent. */
	readonly routes?: string;
	/** A declared state's name, or a control clicked, whose steps run before `steps`. */
	readonly after?: string | Target;
	/** What reaches a page showing rows from a fresh load, as a declared state's steps; none for rows shown at load. */
	readonly steps?: readonly DeclaredStep[];
	/** A CSS selector for the element that holds the rows (or the groups), matching one element once the steps ran. */
	readonly container: string;
	/** Children of the container that each hold a group's rows, and the element in one whose text is the group's name. */
	readonly group?: { readonly element: string; readonly heading: string };
	/** A CSS selector a row matches, a child of the container (or of a group). */
	readonly row: string;
	/** The field whose value keys the rows shown at load; their order when absent. */
	readonly key?: string;
	readonly fields?: Readonly<Record<string, ListField>>;
	/**
	 * `false` when the site's part answers presses on the rows itself: the container gets no handler that dispatches
	 * `mmpick`. A container that holds the page's own children beside the rows (an editor root) would otherwise route
	 * every click and key inside it through that handler.
	 */
	readonly pick?: false;
}

type Value = string | readonly string[] | null;

/** One declared list as the old page showed it after its steps. */
export interface CapturedList {
	readonly name: string;
	/** The container and its ancestors up to the body's child, each as tag and class. */
	readonly chain: readonly { readonly tag: string; readonly cls: string }[];
	/** The container's children, with the rows (or groups) cut out and `<mm-list-rows>` where the first one was. */
	readonly container: string;
	/** The selector the container's children cut out match: the declared row, or the group's element. */
	readonly cut: string;
	/** The first group with its rows cut out the same way, its heading marked `data-mm-list-heading`. */
	readonly group?: string;
	/** The first row holding every field's element, each marked `data-mm-list` with the fields it shows. */
	readonly row: string;
	/** Each row shown, in order: its group's name and its fields' values. */
	readonly rows: readonly { readonly group?: string; readonly values: Readonly<Record<string, Value>> }[];
	/** Whether the rows shown are the page's as loaded (no steps ran). */
	readonly atLoad: boolean;
	/** The field keying the rows shown at load, as declared. */
	readonly key?: string;
	/** Each markup field's `by` field, as declared. */
	readonly by?: Readonly<Record<string, string>>;
	/** As declared (`DeclaredList['pick']`): no `mmpick` handler on the container. */
	readonly pick?: false;
}

export interface ListsCapture {
	readonly route: string;
	readonly lists: readonly CapturedList[];
}

const FILE = 'lib/site/lists.json';
const MARK = 'data-mm-list';
const HEADING = 'data-mm-list-heading';
const ROWS = 'mm-list-rows';

/** The lists the site declares (lib/site/lists.json), checked for shape against the declared states; none when absent. */
export async function readDeclaredLists(app: string, states: readonly DeclaredState[]): Promise<DeclaredList[]> {
	const text = await readFile(join(app, 'lib', 'site', 'lists.json'), 'utf8').catch(() => undefined);
	if (text === undefined) return [];
	const list = JSON.parse(text) as unknown;
	if (!Array.isArray(list)) throw new Error(`${FILE}: not a list of lists`);
	const names = new Set<string>();
	for (const l of list as DeclaredList[]) {
		if (typeof l?.name !== 'string' || !l.name) throw new Error(`${FILE}: a list has no name`);
		if (names.has(l.name)) throw new Error(`${FILE}: "${l.name}" is declared twice`);
		names.add(l.name);
		if (typeof l.container !== 'string' || !l.container || typeof l.row !== 'string' || !l.row) throw new Error(`${FILE}: "${l.name}" needs a container and a row selector`);
		if (l.group && (typeof l.group.element !== 'string' || typeof l.group.heading !== 'string')) throw new Error(`${FILE}: "${l.name}" has a group without an element and a heading selector`);
		if (l.pick !== undefined && l.pick !== false) throw new Error(`${FILE}: "${l.name}" has a pick that is not false (leave it out for rows that dispatch mmpick)`);
		if (l.steps !== undefined && (!Array.isArray(l.steps) || l.steps.some((s) => typeof s?.action !== 'string'))) throw new Error(`${FILE}: "${l.name}" has steps that are not a list of steps`);
		if (typeof l.after === 'string' && !states.some((s) => s.name === l.after)) throw new Error(`${FILE}: "${l.name}" continues from "${l.after}", which is not a declared state`);
		if (typeof l.after === 'string' && states.some((s) => s.name === l.after && s.viewport !== undefined && s.viewport !== VIEWPORTS[0]!.name)) throw new Error(`${FILE}: "${l.name}" continues from "${l.after}", which is replayed at another viewport than the desktop the list is read at`);
		if (l.after !== undefined && typeof l.after !== 'string' && (typeof l.after?.role !== 'string' || typeof l.after.name !== 'string' || !Number.isInteger(l.after.nth))) throw new Error(`${FILE}: "${l.name}" continues from something that is neither a state's name nor a control found by role, name and occurrence`);
		const fields = Object.entries(l.fields ?? {});
		for (const [name, f] of fields) {
			if (name === 'key' || name === 'group') throw new Error(`${FILE}: "${l.name}" names a field "${name}", which items hold for themselves`);
			const kinds = ['text', 'attr', 'markup'].filter((k) => typeof (f as Record<string, unknown>)?.[k] === 'string');
			if (kinds.length !== 1) throw new Error(`${FILE}: "${l.name}" field "${name}" is not one of text, attr or markup`);
			if ('markup' in f && !fields.some(([n, g]) => n === f.by && !('markup' in g))) throw new Error(`${FILE}: "${l.name}" field "${name}" picks its markup by "${f.by}", which is not a text or attribute field`);
		}
		if (l.key !== undefined && !fields.some(([n, g]) => n === l.key && !('markup' in g))) throw new Error(`${FILE}: "${l.name}" keys its rows by "${l.key}", which is not a text or attribute field`);
	}
	return list as DeclaredList[];
}

/** The declared lists whose `routes` match the route. */
export const listsOn = (lists: readonly DeclaredList[], route: string): DeclaredList[] => lists.filter((l) => l.routes === undefined || new RegExp(l.routes).test(route));

// The declarations are part of the key: a list declared anew is captured anew.
const key = (route: string, lists: readonly DeclaredList[], states: readonly DeclaredState[]) => createHash('sha256').update(`lists:2:${route}|${JSON.stringify(lists)}|${JSON.stringify(states)}`).digest('hex').slice(0, 16);

/** Replays each declared list's steps on a fresh load of the route at the desktop viewport and records its rows. Cached by route and declarations. */
export async function captureDeclaredLists(browser: Browser, origin: string, route: string, dir: string, declared: readonly DeclaredList[], states: readonly DeclaredState[]): Promise<ListsCapture> {
	const file = join(dir, `${key(route, declared, states)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as ListsCapture, () => undefined);
	if (cached?.route === route) return cached;
	const lists: CapturedList[] = [];
	for (const list of declared) {
		const { context, page } = await openPage(browser, captureEnv(origin), VIEWPORTS[0]!);
		try {
			// A list continuing from a state that loads without some window globals is read on such a page.
			if (typeof list.after === 'string') await loadWithout(context, states.find((s) => s.name === list.after));
			await loadPage(page, new URL(route, origin).href);
			await page.waitForTimeout(300);
			await finishAnimations(page).catch(() => {});
			const steps = [...(list.after !== undefined ? reach(list.after, states) : []), ...(list.steps ?? [])];
			if (steps.length) await replaySteps(page, `declared list "${list.name}"`, steps);
			const got = await page.evaluate(readList, { list, mark: MARK, heading: HEADING, rows: ROWS });
			if ('error' in got) throw new Error(`declared list "${list.name}": ${got.error}`);
			const by = Object.fromEntries(Object.entries(list.fields ?? {}).flatMap(([name, f]) => ('markup' in f ? [[name, f.by]] : [])));
			lists.push({ name: list.name, ...got, atLoad: !steps.length, ...(list.key !== undefined ? { key: list.key } : {}), ...(Object.keys(by).length ? { by } : {}), ...(list.pick === false ? { pick: false as const } : {}) });
		} finally {
			await context.close().catch(() => {});
		}
	}
	const capture: ListsCapture = { route, lists };
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify(capture));
	return capture;
}

// The whole way to a declared state from a fresh load: what it continues from, its popover opened, then its own steps.
function reach(after: string | Target, states: readonly DeclaredState[]): DeclaredStep[] {
	const state = typeof after === 'string' ? states.find((s) => s.name === after) : undefined;
	if (!state) return [...stepsOf(after, states)];
	return [...(state.after !== undefined ? stepsOf(state.after, states) : []), ...(state.open ? [{ action: 'click' as const, target: state.open }] : []), ...state.steps];
}

type Read = Omit<CapturedList, 'name' | 'atLoad' | 'key' | 'by' | 'pick'> | { error: string };

// Runs in the old page: everything it uses is defined inside.
function readList({ list, mark, heading, rows: marker }: { list: DeclaredList; mark: string; heading: string; rows: string }): Read {
	const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const value = (n: Element, a: Attr) => (a.name === 'style' && n instanceof HTMLElement ? n.style.cssText : a.value);
	const canon = (n: Node): string => {
		if (n.nodeType === Node.TEXT_NODE) return esc(n.textContent ?? '');
		if (!(n instanceof Element)) return '';
		const tag = n.tagName.toLowerCase();
		const attrs = [...n.attributes].sort((a, b) => (a.name < b.name ? -1 : 1)).map((a) => ` ${a.name}="${value(n, a).replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('');
		return ['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'].includes(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${[...n.childNodes].map(canon).join('')}</${tag}>`;
	};
	const found = document.querySelectorAll(list.container);
	if (found.length !== 1) return { error: `its container "${list.container}" matches ${found.length} elements` };
	const box = found[0]!;
	const kids = (parent: Element, selector: string) => [...parent.children].filter((c) => c.matches(selector));
	const groups = list.group ? kids(box, list.group.element) : [box];
	const shown = groups.flatMap((g) => kids(g, list.row).map((row) => ({ g, row })));
	if (!shown.length) return { error: `its container shows no row "${list.row}"` };
	const fields = Object.entries(list.fields ?? {});
	const selectorOf = (f: ListField) => ('text' in f ? f.text : 'markup' in f ? f.markup : (f.in ?? ':scope'));
	const at = (row: Element, f: ListField) => (selectorOf(f) === ':scope' ? row : row.querySelector(selectorOf(f)));
	const textOf = (el: Element): string | string[] => {
		if (!el.children.length) return el.textContent ?? '';
		const gaps = [''];
		for (const n of el.childNodes) {
			if (n.nodeType === Node.ELEMENT_NODE) gaps.push('');
			else if (n.nodeType === Node.TEXT_NODE) gaps[gaps.length - 1] += n.textContent ?? '';
		}
		return gaps;
	};
	const rows = shown.map(({ g, row }) => ({
		...(list.group ? { group: (g.querySelector(list.group.heading)?.textContent ?? '').trim() } : {}),
		values: Object.fromEntries(
			fields.map(([name, f]) => {
				const el = at(row, f);
				return [name, !el ? null : 'text' in f ? textOf(el) : 'attr' in f ? el.getAttribute(f.attr) : canon(el)];
			}),
		),
	}));
	const template = shown.find(({ row }) => fields.every(([, f]) => at(row, f)));
	if (!template) return { error: `no row holds an element for every field (${fields.map(([n]) => n).join(', ')})` };
	const row = template.row.cloneNode(true) as Element;
	for (const [name, f] of fields) {
		const el = at(row, f)!;
		const marks = JSON.parse(el.getAttribute(mark) ?? '[]') as unknown[];
		el.setAttribute(mark, JSON.stringify([...marks, { field: name, ...('attr' in f ? { attr: f.attr } : 'markup' in f ? { markup: true } : {}) }]));
	}
	// The rows (or groups) cut out of a copy, with a marker where the first one was.
	const cut = (parent: Element, selector: string) => {
		const copy = parent.cloneNode(true) as Element;
		const out = kids(copy, selector);
		copy.insertBefore(document.createElement(marker), out[0] ?? null);
		for (const el of out) el.remove();
		return copy;
	};
	const container = cut(box, list.group ? list.group.element : list.row);
	let group: string | undefined;
	if (list.group) {
		const copy = cut(groups[0]!, list.row);
		copy.querySelector(list.group.heading)?.setAttribute(heading, '');
		group = canon(copy);
	}
	const chain: { tag: string; cls: string }[] = [];
	for (let el: Element | null = box; el && el !== document.body; el = el.parentElement) chain.push({ tag: el.tagName.toLowerCase(), cls: el.getAttribute('class') ?? '' });
	return { chain, container: [...container.childNodes].map(canon).join(''), cut: list.group ? list.group.element : list.row, ...(group !== undefined ? { group } : {}), row: canon(row), rows };
}

/** Emits markup as tsrx with the given bindings (and the page's own: its library parts). */
export type ListEmit = (fragment: HtmlParent, bind: (el: HtmlElement) => Binding | undefined) => string;

interface Planned {
	readonly list: CapturedList;
	readonly v: string;
	/** The rows (in their groups) as a keyed @for over the state. */
	readonly each: string;
	/** The container's children as captured, that @for where the rows were. */
	readonly children: string;
}

// On the container, not each row: Markless builds no row that arrives later when a row holds handlers beside a branch.
const picks = (list: Pick<CapturedList, 'name' | 'pick'>): string[] => {
	if (list.pick === false) return [];
	const { name } = list;
	const pick = `const row = (event.target as Element).closest(${lit(`[data-mm-of=${JSON.stringify(name)}]`)}); if (row) row.dispatchEvent(new CustomEvent("mmpick", { bubbles: true, detail: { name: ${lit(name)}, key: row.getAttribute("data-mm-item") } }));`;
	return [`onClick={(event) => { ${pick} }}`, `onKeyDown={(event) => { if (event.key === "Enter") { ${pick} } }}`];
};

const tagOf = (el: HtmlElement) => el.tagName;
const classOf = (el: HtmlElement) => attr(el, 'class') ?? '';

/**
 * Declared lists on Markless state: a state() per list holding its items (grouped when the list has groups), set by the
 * `mmlist` event a part dispatches inside the page root (`detail: { name, items }`). The container's children are a
 * keyed @for over it, each row the old page's row markup with the declared fields bound to the item; a click or Enter
 * on a row dispatches `mmpick` (`detail: { name, key }`) from it.
 */
export class ListPlan {
	private readonly planned = new Map<string, Planned[]>();
	private readonly bindings = new Map<HtmlElement, Binding>();
	private readonly routes = new Map<HtmlElement, string>();
	private readonly placed = new Set<string>();
	/** Rows the page itself writes in a container whose own children are kept: the @for stands for them. */
	private readonly dropped = new WeakSet<HtmlElement>();
	private n = 0;
	/** What was not written, and why. */
	readonly notes: string[] = [];

	bind(el: HtmlElement): Binding | undefined {
		return this.bindings.get(el);
	}

	/** The route an element's list belongs to: elements it binds are never shared with another page. */
	nameOf(el: HtmlElement): string | undefined {
		const route = this.routes.get(el);
		return route === undefined ? undefined : `lists:${route}`;
	}

	add(route: string, root: HtmlElement, lists: readonly CapturedList[], emit: ListEmit): number {
		if (!lists.length) return 0;
		const planned = lists.map((list) => {
			const v = `ml${this.n++}`;
			return { list, v, ...listChildren(list, v, emit) };
		});
		this.planned.set(route, planned);
		const declare = planned.map(({ list, v }) => `let ${v} = state(${initial(list)} as ${stateType(list)});`);
		const sets = planned.map(({ list, v }) => `if (name === ${lit(list.name)}) ${setter(list, v)}`).join(' ');
		this.touch(root, route, { declare, extra: [`onMmlist={(event) => { const { name, items } = (event as CustomEvent<{ name: string; items: unknown }>).detail; ${sets} }}`] });
		const within = this.within(route);
		for (const el of walk(root)) {
			const b = within(el);
			if (b) this.touch(el, route, b);
		}
		return planned.length;
	}

	/** Binds the container of a list of the route wherever it is written (the page, a state's inserted markup, a layer). */
	within(route: string): (el: HtmlElement) => Binding | undefined {
		return (el) => {
			if (this.dropped.has(el)) return { replace: '' };
			const found = this.planned.get(route)?.find((p) => holds(el, p.list.chain));
			if (!found) return undefined;
			this.placed.add(`${route}\u0000${found.list.name}`);
			// A container holding children of its own beside the rows keeps them as the page writes them (with whatever
			// else binds them), the @for where the rows were; one whose children are all rows is written as captured.
			const kept = keptChildren(el, found.list);
			if (!kept) return { children: found.children, extra: picks(found.list) };
			for (const row of kept.rows) this.dropped.add(row);
			return { inserts: [{ before: kept.before, markup: found.each }], extra: picks(found.list) };
		};
	}

	/** Notes each list whose container no written markup holds. */
	unplaced(): void {
		for (const [route, planned] of this.planned) for (const p of planned) if (!this.placed.has(`${route}\u0000${p.list.name}`)) this.notes.push(`${route}: list "${p.list.name}": its container is not on the converted page`);
	}

	private touch(el: HtmlElement, route: string, binding: Binding): void {
		this.bindings.set(el, mergeBindings(this.bindings.get(el), binding)!);
		this.routes.set(el, route);
	}
}

// The element and its ancestors, as tag and class, match the container's from it up: to the body, to the top of markup
// written apart (two of them, or one with a class), or at least three where the page lost a wrapper.
function holds(el: HtmlElement, chain: CapturedList['chain']): boolean {
	let at: HtmlElement | undefined = el;
	let k = 0;
	let top = false;
	for (; at && k < chain.length; k++) {
		if (tagOf(at) !== chain[k]!.tag || classOf(at) !== chain[k]!.cls) return false;
		const up: HtmlParent | null = at.parentNode;
		top = !up || !isElement(up);
		at = up && isElement(up) && up.tagName !== 'body' ? up : undefined;
	}
	return k === chain.length || k >= 3 || (top && (k >= 2 || chain[0]!.cls !== ''));
}

interface Field {
	readonly name: string;
	/** Its property on a row in state: `f<n>`, so a row reads plain properties, which Markless rebuilds inside a branch. */
	readonly id: string;
	readonly attr?: string;
	readonly markup?: boolean;
	/** Text around child elements: one property per gap, `f<n>_<k>`. */
	readonly gaps?: number;
}

const marks = (el: HtmlElement): { field: string; attr?: string; markup?: boolean }[] => JSON.parse(attr(el, MARK) ?? '[]') as { field: string; attr?: string; markup?: boolean }[];

/** The fields the row template marks, in document order. */
function fieldsOf(list: CapturedList): Field[] {
	const out: Field[] = [];
	for (const el of walk(parseFragment(list.row) as unknown as HtmlElement))
		for (const m of marks(el)) {
			const kids = elementChildren(el).length;
			out.push({ name: m.field, id: `f${out.length}`, ...(m.attr ? { attr: m.attr } : {}), ...(m.markup ? { markup: true } : {}), ...(!m.attr && !m.markup && kids ? { gaps: kids + 1 } : {}) });
		}
	return out;
}

const props = (f: Field): string[] => (f.gaps ? Array.from({ length: f.gaps }, (_, k) => `${f.id}_${k}`) : [f.id]);

function rowType(list: CapturedList): string {
	const fields = fieldsOf(list).flatMap((f) => props(f).map((p) => `${p}${f.attr || f.markup ? '?' : ''}: string`));
	return `{ key: string; group: string; ${fields.join('; ')}${fields.length ? ';' : ''} }`;
}

function itemType(list: CapturedList): string {
	const fields = fieldsOf(list).map((f) => `${lit(f.name)}?: ${f.attr ? 'string | null' : f.gaps ? 'readonly string[]' : 'string'}`);
	return `{ key: string; group?: string; ${fields.join('; ')}${fields.length ? ';' : ''} }`;
}

const stateType = (list: CapturedList) => (list.group ? `{ key: string; group: string; items: ${rowType(list)}[] }[]` : `${rowType(list)}[]`);

// An item as a row: what it leaves out made empty text, no markup, or the attribute most captured rows had.
function toRow(list: CapturedList): string {
	const defaults = attributeDefaults(list);
	const value = (f: Field): string[] => {
		const read = `item[${lit(f.name)}]`;
		if (f.gaps) return props(f).map((p, k) => `${p}: ${read}?.[${k}] ?? ""`);
		if (f.markup) return [`${f.id}: ${read}`];
		if (!f.attr) return [`${f.id}: ${read} ?? ""`];
		const fallback = defaults.get(f.name);
		return [`${f.id}: ${read} === undefined ? ${fallback === null || fallback === undefined ? 'undefined' : lit(fallback)} : (${read} ?? undefined)`];
	};
	return `(item: ${itemType(list)}) => ({ key: item.key, group: item.group ?? "", ${fieldsOf(list).flatMap(value).join(', ')} })`;
}

// Consecutive items of one group are one group, in the order given.
function setter(list: CapturedList, v: string): string {
	const rows = `(items as ${itemType(list)}[]).map(${toRow(list)})`;
	if (!list.group) return `${v} = ${rows};`;
	return `{ const groups: { key: string; group: string; items: ${rowType(list)}[] }[] = []; for (const row of ${rows}) { const last = groups[groups.length - 1]; if (last && last.group === row.group) last.items.push(row); else groups.push({ key: \`\${groups.length}:\${row.group}\`, group: row.group, items: [row] }); } ${v} = groups; }`;
}

// The rows shown at load are the first items; a list reached by steps starts empty.
function initial(list: CapturedList): string {
	if (!list.atLoad) return '[]';
	const fields = fieldsOf(list);
	const text = (x: Value | undefined) => (typeof x === 'string' ? x : Array.isArray(x) ? x.join('') : undefined);
	const rows = list.rows.map((r, i) => {
		const row: Record<string, string | undefined> = { key: (list.key !== undefined ? text(r.values[list.key]) : undefined) ?? String(i), group: r.group ?? '' };
		for (const f of fields) {
			const x = r.values[f.name];
			if (f.gaps) props(f).forEach((p, g) => (row[p] = Array.isArray(x) ? (x[g] ?? '') : ''));
			else if (f.markup) row[f.id] = x ? text(r.values[list.by?.[f.name] ?? '']) : undefined;
			else if (f.attr) row[f.id] = text(x);
			else row[f.id] = text(x) ?? '';
		}
		return row;
	});
	if (!list.group) return JSON.stringify(rows);
	const groups: { key: string; group: string; items: unknown[] }[] = [];
	for (const row of rows) {
		const last = groups[groups.length - 1];
		if (last && last.group === row.group) last.items.push(row);
		else groups.push({ key: `${groups.length}:${row.group}`, group: row.group ?? '', items: [row] });
	}
	return JSON.stringify(groups);
}

/** The rows (in their groups) as a keyed @for, and the captured container's children as tsrx with it where the first row was. */
function listChildren(list: CapturedList, v: string, emit: ListEmit): { each: string; children: string } {
	const fields = fieldsOf(list);
	const rowFragment = parseFragment(list.row) as unknown as HtmlElement;
	// The text a text field replaces is not the template's.
	for (const el of walk(rowFragment)) if (marks(el).some((m) => !m.attr && !m.markup)) for (const t of childrenOf(el).filter(isText)) remove(t);
	const variants = markupVariants(list);
	const fieldOf = (name: string) => fields.find((f) => f.name === name)!;
	const rowMarkup = emit(rowFragment, (el) => {
		const own = marks(el).map((m) => fieldOf(m.field));
		const isRow = el.parentNode === rowFragment;
		if (!own.length && !isRow) return undefined;
		const markup = own.find((f) => f.markup);
		if (markup) return { replace: variantArms(`item.${markup.id}`, variants.get(markup.name) ?? [], emit) };
		const attrs = own.filter((f) => f.attr);
		const text = own.find((f) => !f.attr && !f.markup);
		const extra = attrs.map((f) => `${f.attr}={item.${f.id}}`);
		if (isRow) extra.push(`data-mm-item={item.key}`, `data-mm-of=${lit(list.name)}`);
		const binding: Binding = { omit: [MARK, ...attrs.map((f) => f.attr!)], extra };
		if (!text) return binding;
		const kids = elementChildren(el);
		const gap = (k: number) => `{item.${text.gaps ? `${text.id}_${k}` : text.id}}`;
		return { ...binding, inserts: text.gaps ? [...kids.map((kid, k) => ({ before: kid as HtmlNode, markup: gap(k) })), { before: null, markup: gap(kids.length) }] : [{ before: null, markup: gap(0) }] };
	});
	const rows = (of: string) => `@for (const item of ${of}; key item.key) { ${rowMarkup} }`;
	const inGroup = list.group !== undefined ? emit(parseFragment(list.group) as unknown as HtmlElement, (el) => (el.tagName === ROWS ? { replace: rows('g.items') } : attr(el, HEADING) !== undefined ? { omit: [HEADING], children: '{g.group}' } : undefined)) : undefined;
	const each = inGroup !== undefined ? `@for (const g of ${v}; key g.key) { ${inGroup} }` : rows(v);
	return { each, children: emit(parseFragment(list.container) as unknown as HtmlElement, (el) => (el.tagName === ROWS ? { replace: each } : undefined)) };
}

const describe = (el: HtmlElement) => `${el.tagName}#${attr(el, 'id') ?? ''}.${classOf(el)}`;

/**
 * The page's own container, when it holds children that are not rows: the rows it writes (the @for stands for them) and
 * the child the @for goes before, the one that followed the rows in the capture (found by tag, id and class, else by its
 * place among the children that are not rows), or none to go last. Undefined when every child is a row.
 */
function keptChildren(el: HtmlElement, list: CapturedList): { rows: HtmlElement[]; before: HtmlElement | null } | undefined {
	const kids = elementChildren(el);
	if (!kids.length) return undefined;
	const isRow = rowsAmong(el, list.cut);
	if (!isRow) return undefined;
	const rows = kids.filter((_, i) => isRow[i]);
	const own = kids.filter((_, i) => !isRow[i]);
	if (!own.length) return undefined;
	const captured = elementChildren(parseFragment(list.container) as unknown as HtmlElement);
	const next = captured.slice(captured.findIndex((c) => c.tagName === ROWS) + 1)[0];
	if (!next) return { rows, before: null };
	return { rows, before: own.find((c) => describe(c) === describe(next)) ?? own[captured.filter((c) => c.tagName !== ROWS).indexOf(next)] ?? null };
}

// happy-dom is loaded only when a page's list container is read: held from the convert's start it was 13 MB of live heap
// on every convert, most of which declare no list.
const load = createRequire(import.meta.url);
let templates: (() => HTMLTemplateElement) | undefined;
const PROBE = 'data-mm-list-container';

/** Whether each element child of the page's container matches the selector, there among its ancestors; undefined when it cannot be read. */
function rowsAmong(el: HtmlElement, selector: string): boolean[] | undefined {
	templates ??= (() => {
		const { Window } = load('happy-dom') as typeof import('happy-dom');
		const { document } = new Window();
		return () => document.createElement('template') as unknown as HTMLTemplateElement;
	})();
	const open = (x: HtmlElement, extra = '') => `<${x.tagName}${x.attrs.map((a) => ` ${a.prefix ? `${a.prefix}:` : ''}${a.name}="${a.value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')}${extra}>`;
	const up: HtmlElement[] = [];
	for (let at = el.parentNode; at && isElement(at) && at.tagName !== 'body' && at.tagName !== 'html'; at = at.parentNode) up.unshift(at);
	const template = templates();
	template.innerHTML = `${up.map((x) => open(x)).join('')}${open(el, ` ${PROBE}=""`)}${elementChildren(el).map(outer).join('')}</${el.tagName}>${[...up].reverse().map((x) => `</${x.tagName}>`).join('')}`;
	const box = template.content.querySelector(`[${PROBE}]`);
	if (!box || box.children.length !== elementChildren(el).length) return undefined;
	try {
		return [...box.children].map((c) => c.matches(selector));
	} catch {
		return undefined;
	}
}

// An attribute an item leaves out keeps the value most rows showed, the shortest of a tie.
function attributeDefaults(list: CapturedList): Map<string, string | null> {
	const out = new Map<string, string | null>();
	for (const f of fieldsOf(list)) {
		if (!f.attr) continue;
		const counts = new Map<string | null, number>();
		for (const r of list.rows) {
			const x = r.values[f.name];
			const v = typeof x === 'string' ? x : null;
			counts.set(v, (counts.get(v) ?? 0) + 1);
		}
		out.set(f.name, [...counts].sort((a, b) => b[1] - a[1] || (a[0]?.length ?? -1) - (b[0]?.length ?? -1))[0]?.[0] ?? null);
	}
	return out;
}

/** Each markup field's distinct markups, with the `by` values of the rows that showed each. */
function markupVariants(list: CapturedList): Map<string, { html: string; by: string[] }[]> {
	const out = new Map<string, { html: string; by: string[] }[]>();
	for (const f of fieldsOf(list)) {
		if (!f.markup) continue;
		const variants: { html: string; by: string[] }[] = [];
		for (const r of list.rows) {
			const html = r.values[f.name];
			const by = r.values[list.by?.[f.name] ?? ''];
			if (typeof html !== 'string' || !html || by === null || by === undefined) continue;
			const label = typeof by === 'string' ? by : by.join('');
			const v = variants.find((x) => x.html === html) ?? (variants.push({ html, by: [] }), variants[variants.length - 1]!);
			if (!v.by.includes(label)) v.by.push(label);
		}
		out.set(f.name, variants);
	}
	return out;
}

function variantArms(value: string, variants: readonly { html: string; by: string[] }[], emit: ListEmit): string {
	return variants.reduceRight((rest, { html, by }) => `@if (${by.map((b) => `${value} === ${lit(b)}`).join(' || ')}) { <>${emit(parseFragment(html) as unknown as HtmlElement, () => undefined)}</> }${rest ? ` @else { ${rest} }` : ''}`, '');
}
