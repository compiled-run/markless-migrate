import { parseFragment } from 'parse5';
import type { BoundAttribute, RowShape, StateCode, StateComponent, StateNode } from '../library/types.ts';
import { attr, childrenOf, elementChildren, isElement, textContent, walk, type Element, type Node, type ParentNode } from './dom.ts';
import type { Binding } from './tsrx.ts';

type ElementNode = Extract<StateNode, { kind: 'element' }>;
type IfNode = Extract<StateNode, { kind: 'if' }>;
type ForNode = Extract<StateNode, { kind: 'for' }>;

/** A layer of the page as convert writes it: the key its opener names, and its top elements. */
export interface StateLayer {
	readonly key: string;
	readonly tops: readonly Element[];
}

/** What one node of a component's render was found as on the page. */
type Found =
	| { readonly kind: 'element'; readonly node: ElementNode; readonly el: Element; readonly inner: readonly Found[] }
	| { readonly kind: 'if'; readonly node: IfNode; readonly els: readonly Element[]; readonly inner: readonly Found[]; readonly parent: Element; readonly before: Node | null }
	| { readonly kind: 'for'; readonly node: ForNode; readonly els: readonly Element[]; readonly parent: Element; readonly before: Node | null }
	| { readonly kind: 'layer'; readonly key: string; readonly els: readonly Element[]; readonly inner: readonly Found[] };

interface Seq {
	readonly found: Found[];
	/** The element children consumed. */
	readonly end: number;
	/** What the page shows that the source fixes or the state decides, checked: how sure the match is. */
	readonly evidence: number;
	/** Checks of what the state decides at load. */
	readonly state: number;
}

// Below this many checks a match could be any element that happens to look alike.
const MIN_EVIDENCE = 3;
const MAX_STEPS = 20_000;

const collapse = (t: string) => t.replace(/[ \t\n\r\f]+/g, ' ').trim();

type Place = { readonly sig: string; readonly nth: number };

/** What the old page inserted when a control that sets a list's state was used once on a fresh load: each element, where it went. */
export interface CapturedRow {
	readonly key: string;
	readonly inserted: readonly { readonly html: string; readonly parent: Place; readonly before: Place | null }[];
}

/** A control on the page to use once for the row its list shows only once used. */
export interface RowAsk {
	readonly key: string;
	readonly control: Element;
}

/** Where the rows the old page inserted come from, and how the page names, finds and writes elements. */
export interface RowSource {
	readonly rows: readonly CapturedRow[];
	/** An element's place in the page as the capture names it. */
	readonly name: (el: Element) => Place | undefined;
	readonly locate: (sig: string, nth: number) => Element | undefined;
	readonly emit: (fragment: ParentNode, bind: (el: Element) => Binding | undefined) => string;
}

/** A row written from the old page's: its markup with what reads the row bound, in the element it went into. */
interface Template {
	readonly fragment: ParentNode;
	readonly emit: RowSource['emit'];
	readonly shapes: ReadonlyMap<Element, RowShape>;
	readonly parent: Element;
	readonly before: Element | null;
}

/**
 * The app's components that keep React state, on Markless state: each instance plan's facts find on the page
 * (src/library/react-state.ts) declares a state() per state and a computed() per derived value, named for the
 * instance; attributes and text that read them are written as expressions; a conditional render is an @if around what
 * the page shows (the other arm written from the source); a list is a keyed @for; and the handlers that set state are
 * written inline with their setter calls as assignments.
 */
export class ReactStatePlan {
	private readonly bindings = new Map<Element, Binding>();
	private readonly facts: readonly StateComponent[];
	// As given, for a plan of its own (asks) that finds them again.
	private readonly given: readonly StateComponent[] | undefined;
	private readonly cssClass: (module: string, local: string) => string | undefined;
	private readonly used = new Set<Element>();
	private readonly computed = new Set<string>();
	private n = 0;
	private taken: (el: Element) => boolean = () => false;
	private opens: (el: Element) => boolean = () => false;
	private kidsOf: (el: Element) => readonly Element[] = elementChildren;
	private layers: readonly StateLayer[] = [];
	/** Instances found, by component. */
	readonly counts = new Map<string, number>();

	/** `cssClass`: a CSS module class's built name on the old site (css-modules.ts), where it was found. */
	constructor(facts: readonly StateComponent[] | undefined, cssClass: (module: string, local: string) => string | undefined = () => undefined) {
		this.given = facts;
		this.cssClass = cssClass;
		this.facts = (facts ?? []).flatMap((f) => {
			if (f.refused || !f.nodes?.length) return [];
			const built = new Map((f.slots ?? []).flatMap((s) => (s.kind === 'class' ? [[s.name, cssClass(s.module!, s.local!)] as const] : [])));
			if (!built.size) return [f];
			if ([...built.values()].some((b) => b === undefined)) return [];
			return [{ ...f, slots: f.slots!.map((s) => (s.kind === 'class' ? { ...s, init: [JSON.stringify(built.get(s.name))] } : s)), nodes: f.nodes.map((n) => builtClasses(n, built as Map<string, string>)) }];
		});
	}

	bind(el: Element): Binding | undefined {
		return this.bindings.get(el);
	}

	/** Whether a declaration is one of this plan's computed(). */
	declaresComputed(line: string): boolean {
		return this.computed.has(line);
	}

	/**
	 * Finds each instance of a converted component in `root`, never on an element `taken` (another plan binds it), an
	 * opener only where the element `opens` a layer of the page; how many it found.
	 */
	add(root: Element, taken: (el: Element) => boolean = () => false, opens: (el: Element) => boolean = () => false, layers: readonly StateLayer[] = [], source?: RowSource): number {
		return this.each(root, taken, opens, layers, (fact, found) => {
			const templates = this.templates(fact, found, source);
			if (!templates) return false;
			this.instance(fact, found, templates);
			this.counts.set(fact.component, (this.counts.get(fact.component) ?? 0) + 1);
			return true;
		});
	}

	/** The controls to use once on the old page, for each list found in `root` whose rows are the old page's own markup. */
	asks(root: Element, name: (el: Element) => Place | undefined): RowAsk[] {
		const out: RowAsk[] = [];
		new ReactStatePlan(this.given, this.cssClass).each(root, () => false, () => false, [], (fact, found) => {
			for (const f of fors(found)) {
				const control = f.node.row && controlOf(f.node, found);
				const place = control && name(control);
				if (place) out.push({ key: rowKey(fact, f.node, place), control: control! });
			}
			return false;
		});
		return out;
	}

	/** Each instance of a converted component in `root` that `accept` takes, which no other then takes. */
	private each(root: Element, taken: (el: Element) => boolean, opens: (el: Element) => boolean, layers: readonly StateLayer[], accept: (fact: StateComponent, found: readonly Found[]) => boolean): number {
		this.taken = taken;
		this.opens = opens;
		this.layers = layers;
		const page = new PageIndex(root);
		this.kidsOf = (el) => page.kids(el);
		let found = 0;
		for (const fact of this.facts) {
			for (const { el: start, parent, kids, at } of page.starts(fact.nodes![0]!)) {
				if (this.used.has(start)) continue;
				const seq = this.sequence(fact.nodes!, 0, kids, at, parent, false, { steps: 0 });
				if (!seq || seq.end === at || seq.evidence < MIN_EVIDENCE || !seq.state) continue;
				const consumed = consumedOf(seq.found);
				if (consumed.some((el) => this.used.has(el)) || !accept(fact, seq.found)) continue;
				for (const el of [...consumed, ...layersOf(seq.found).flatMap((f) => f.els)]) for (const x of walk(el)) this.used.add(x);
				found++;
			}
		}
		this.kidsOf = elementChildren;
		this.layers = [];
		return found;
	}

	/** Each list's row taken from the old page, where its rows are the old page's own markup; undefined when one is not there. */
	private templates(fact: StateComponent, found: readonly Found[], source: RowSource | undefined): Map<ForNode, Template> | undefined {
		const out = new Map<ForNode, Template>();
		for (const f of fors(found)) {
			if (!f.node.row) continue;
			const control = controlOf(f.node, found);
			const place = control && source?.name(control);
			const captured = place && source!.rows.find((r) => r.key === rowKey(fact, f.node, place));
			const template = captured && captured.inserted.map((i) => templateOf(i, f.node.row!, source!)).find((t) => t !== undefined);
			if (!template) return undefined;
			out.set(f.node, template);
		}
		return out;
	}

	/** Matches `nodes[i..]` against `kids[j..]`, all of them when `full`. */
	private sequence(nodes: readonly StateNode[], i: number, kids: readonly Element[], j: number, parent: Element, full: boolean, budget: { steps: number }): Seq | undefined {
		if (++budget.steps > MAX_STEPS) return undefined;
		if (i === nodes.length) return !full || j === kids.length ? { found: [], end: j, evidence: 0, state: 0 } : undefined;
		const node = nodes[i]!;
		const rest = (at: number, found: Found[], evidence: number, state: number): Seq | undefined => {
			const tail = this.sequence(nodes, i + 1, kids, at, parent, full, budget);
			return tail && { found: [...found, ...tail.found], end: tail.end, evidence: evidence + tail.evidence, state: state + tail.state };
		};
		switch (node.kind) {
			case 'text':
				return rest(j, [], 0, 0);
			case 'opaque':
				for (let k = j; k <= kids.length; k++) {
					const hit = rest(k, [], 0, 0);
					if (hit) return hit;
				}
				return undefined;
			case 'element': {
				const el = kids[j];
				const m = el && this.element(node, el, budget);
				return m ? rest(j + 1, [{ kind: 'element', node, el, inner: m.found }], m.evidence, m.state) : undefined;
			}
			case 'if': {
				const arm = node.initial ? node.then : node.else;
				const shown = this.sequence(arm, 0, kids, j, parent, false, budget);
				if (!shown) return undefined;
				const els = kids.slice(j, shown.end);
				const before = kids[shown.end] ?? null;
				return rest(shown.end, [{ kind: 'if', node, els, inner: shown.found, parent, before }], shown.evidence, shown.state + 1);
			}
			case 'layer': {
				// The layer a Portal renders is the one an element of the same render before it (its trigger) opens.
				const opened = new Set(kids.slice(0, j).flatMap((el) => [...walk(el)].flatMap((x) => [attr(x, 'aria-controls'), attr(x, 'data-mm-key')])));
				for (const layer of this.layers) {
					if (!opened.has(layer.key) || layer.tops.some((el) => this.used.has(el))) continue;
					const inside = this.sequence(node.nodes, 0, layer.tops, 0, parent, true, budget);
					// Each top is written on its own: an @if or @for among them has no parent element to sit in.
					if (!inside || inside.found.some((f) => f.kind !== 'element')) continue;
					const hit = rest(j, [{ kind: 'layer', key: layer.key, els: layer.tops, inner: inside.found }], inside.evidence, inside.state);
					if (hit) return hit;
				}
				return undefined;
			}
			case 'for': {
				const rows = kids.slice(j, j + node.initial);
				if (rows.length !== node.initial || rows.some((r) => r.tagName !== node.tag)) return undefined;
				return rest(j + node.initial, [{ kind: 'for', node, els: rows, parent, before: kids[j + node.initial] ?? null }], node.initial ? 1 : 0, 1);
			}
		}
	}

	private element(node: ElementNode, el: Element, budget: { steps: number }): { found: Found[]; evidence: number; state: number } | undefined {
		if (this.used.has(el) || this.taken(el)) return undefined;
		let evidence = 0;
		let state = 0;
		if (node.tag !== undefined) {
			if (el.tagName !== node.tag) return undefined;
		} else if (!node.slots?.includes(attr(el, 'data-slot') ?? '')) return undefined;
		else evidence++;
		for (const [name, value] of Object.entries(node.attrs)) {
			if (name === 'class') continue;
			if (attr(el, name) !== value) return undefined;
			evidence++;
		}
		for (const [name, b] of Object.entries(node.bound ?? {})) {
			if (b.added) continue;
			if (name === 'class' ? !classFits(el, b) : (attr(el, name) ?? null) !== b.initial) return undefined;
			evidence++;
			state++;
		}
		if (node.opens) {
			if (!this.opens(el)) return undefined;
			evidence++;
			state++;
		}
		if (node.text) {
			if (collapse(textContent(el)) !== collapse(node.text.initial ?? "")) return undefined;
			evidence++;
			state++;
		}
		if (!node.children) return { found: [], evidence, state };
		if (node.children.every((c) => c.kind === 'text')) {
			const text = collapse(node.children.map((c) => (c.kind === 'text' ? c.value : '')).join(''));
			if (collapse(textContent(el)) !== text) return undefined;
			return { found: [], evidence: evidence + (text ? 1 : 0), state };
		}
		if (node.loose) {
			for (const p of walk(el)) {
				const kids = this.kidsOf(p);
				for (let j = 0; j <= kids.length; j++) {
					const seq = this.sequence(node.children, 0, kids, j, p, false, budget);
					if (seq && (seq.end > j || seq.state)) return { found: seq.found, evidence: evidence + seq.evidence, state: state + seq.state };
				}
			}
			return undefined;
		}
		const seq = this.sequence(node.children, 0, this.kidsOf(el), 0, el, true, budget);
		return seq && { found: seq.found, evidence: evidence + seq.evidence, state: state + seq.state };
	}

	private instance(fact: StateComponent, found: readonly Found[], templates: ReadonlyMap<ForNode, Template> = new Map()): void {
		const n = this.n++;
		const names = fact.slots!.map((s) => `${s.name}_${n}`);
		const write = (code: StateCode) => code.map((c) => (typeof c === 'number' ? names[c] : c)).join('');
		// A CSS module's class is its built name, written in where the code reads it.
		fact.slots!.forEach((s, i) => {
			if (s.kind === 'class') names[i] = s.init.join('');
		});
		const declare = fact.slots!.flatMap((s, i) => {
			if (s.kind === 'class') return [];
			if (s.kind === 'state') return `let ${names[i]} = state(${write(s.init)});`;
			const line = `const ${names[i]} = computed(() => ${write(s.init)});`;
			this.computed.add(line);
			return line;
		});
		// Markless resumes a keyed @for over a state or computed() alone: a list computed from state gets a computed() of its own.
		const lists = new Map<ForNode, string>();
		for (const f of fors(found)) {
			if (f.node.list.length === 1 && typeof f.node.list[0] === 'number') continue;
			const name = `list${lists.size}_${n}`;
			lists.set(f.node, name);
			const line = `const ${name} = computed(() => ${write(f.node.list)});`;
			this.computed.add(line);
			declare.push(line);
		}
		const put = (el: Element, b: Binding) => {
			const own = this.bindings.get(el);
			this.bindings.set(el, {
				declare,
				omit: [...(own?.omit ?? []), ...(b.omit ?? [])],
				extra: [...(own?.extra ?? []), ...(b.extra ?? [])],
				...(own?.children !== undefined || b.children !== undefined ? { children: b.children ?? own?.children } : {}),
				...(own?.replace !== undefined || b.replace !== undefined ? { replace: b.replace ?? own?.replace } : {}),
				...(own?.inserts || b.inserts ? { inserts: [...(own?.inserts ?? []), ...(b.inserts ?? [])] } : {}),
			});
		};
		// Each instance's state is declared where its markup is, whichever element is emitted first.
		const anchor = consumedOf(found)[0];
		if (anchor) put(anchor, {});
		const visit = (list: readonly Found[]) => {
			for (const f of list) {
				if (f.kind === 'element') {
					const { node, el } = f;
					const bound = Object.entries(node.bound ?? {});
					const events = Object.entries(node.events ?? {});
					put(el, {
						omit: bound.map(([name]) => name),
						extra: [...bound.map(([name, b]) => `${name}={${write(b.code)}}`), ...events.map(([prop, code]) => `${prop}={${write(code)}}`)],
						...(node.text ? { children: `{${write(node.text.code)}}` } : {}),
					});
					visit(f.inner);
				} else if (f.kind === 'layer') visit(f.inner);
				else if (f.kind === 'if') {
					const test = write(f.node.test);
					const other = f.node.markup ? write(f.node.markup) : '';
					// The arm the page shows is emitted as it is, between the two halves; the other is written from the source.
					const [open, close] = f.node.initial ? [`@if (${test}) { <>`, `</> }${other ? ` @else { <>${other}</> }` : ''}`] : [`@if (${test}) { <>${other}</> } @else { <>`, '</> }'];
					if (f.els.length) {
						// The halves sit in the parent around the arm's elements, which are emitted as they are between them.
						const kids = childrenOf(f.parent);
						const after = kids[kids.indexOf(f.els.at(-1)!) + 1] ?? null;
						put(f.parent, { inserts: [{ before: f.els[0]!, markup: open }, { before: after, markup: close }] });
					} else if (other) put(f.parent, { inserts: [{ before: f.before, markup: f.node.initial ? `@if (!(${test})) { <>${other}</> }` : `@if (${test}) { <>${other}</> }` }] });
					visit(f.inner);
				} else {
					const { node } = f;
					const template = templates.get(node);
					const row = template ? emitRow(template, write) : write(node.markup ?? []);
					const markup = `@for (const ${node.item} of ${lists.get(node) ?? write(node.list)}${node.index ? `; index ${node.index}` : ''}; key ${write(node.key)}) { ${row} }`;
					if (template) put(template.parent, { inserts: [{ before: template.before, markup }] });
					else if (f.els.length) {
						put(f.els[0]!, { replace: markup });
						for (const el of f.els.slice(1)) put(el, { replace: '' });
					} else put(f.parent, { inserts: [{ before: f.before, markup }] });
				}
			}
		};
		visit(found);
	}
}

/** The lists among what a match found, at any depth. */
function fors(found: readonly Found[]): Extract<Found, { kind: 'for' }>[] {
	return found.flatMap((f) => (f.kind === 'for' ? [f] : f.kind === 'element' || f.kind === 'if' ? fors(f.inner) : []));
}

/** The first element found whose handler sets a state the list reads: the control that adds its rows. */
function controlOf(node: ForNode, found: readonly Found[]): Element | undefined {
	const slots = new Set(node.list.filter((c): c is number => typeof c === 'number'));
	for (const f of found) {
		if (f.kind === 'for') continue;
		if (f.kind === 'element' && Object.values(f.node.events ?? {}).some((code) => code.some((c) => typeof c === 'number' && slots.has(c)))) return f.el;
		const inner = controlOf(node, f.inner);
		if (inner) return inner;
	}
	return undefined;
}

const rowKey = (fact: StateComponent, node: ForNode, control: Place) => `${fact.file}:${fact.line}:${JSON.stringify(node.list)}@${control.sig}#${control.nth}`;

/** An element the old page inserted, as the row the source renders: each element of the shape at its place, in an element the page has. */
function templateOf(inserted: CapturedRow['inserted'][number], shape: RowShape, source: RowSource): Template | undefined {
	const fragment = parseFragment(inserted.html) as unknown as ParentNode;
	const [el, ...rest] = elementChildren(fragment as Element);
	const shapes = new Map<Element, RowShape>();
	if (!el || rest.length || !aligned(shape, el, shapes)) return undefined;
	const parent = source.locate(inserted.parent.sig, inserted.parent.nth);
	const before = inserted.before ? source.locate(inserted.before.sig, inserted.before.nth) : null;
	if (!parent || before === undefined || (before && before.parentNode !== parent)) return undefined;
	return { fragment, emit: source.emit, shapes, parent, before };
}

/** Whether an element has the shape's child elements, and each attribute it binds, all the way down. */
function aligned(shape: RowShape, el: Element, out: Map<Element, RowShape>): boolean {
	const kids = elementChildren(el);
	if (kids.length !== shape.children.length || (shape.text && kids.length) || Object.keys(shape.attrs).some((name) => attr(el, name) === undefined)) return false;
	out.set(el, shape);
	return shape.children.every((c, i) => aligned(c, kids[i]!, out));
}

/** The old page's row with what reads the row or state bound: its attributes as expressions, its text as one. */
function emitRow(template: Template, write: (code: StateCode) => string): string {
	return template.emit(template.fragment, (el) => {
		const shape = template.shapes.get(el);
		if (!shape) return undefined;
		const attrs = Object.entries(shape.attrs);
		if (!attrs.length && !shape.text) return undefined;
		return { omit: attrs.map(([name]) => name), extra: attrs.map(([name, code]) => `${name}={${write(code)}}`), ...(shape.text ? { children: `{${write(shape.text)}}` } : {}) };
	});
}

interface Start {
	readonly el: Element;
	readonly parent: Element;
	readonly kids: readonly Element[];
	readonly at: number;
	/** Its place in document order. */
	readonly n: number;
}

/** One page's elements read once for every component: each with its parent's element children, and by the tag and slot a render's first node can ask for. */
class PageIndex {
	private readonly all: Start[] = [];
	private readonly children = new Map<Element, readonly Element[]>();
	private readonly byTag = new Map<string, Start[]>();
	private readonly bySlot = new Map<string, Start[]>();

	constructor(root: Element) {
		const at = new Map<Element, number>();
		for (const parent of walk(root)) {
			const kids = elementChildren(parent);
			this.children.set(parent, kids);
			kids.forEach((el, i) => at.set(el, i));
		}
		for (const el of walk(root)) {
			const parent = el.parentNode as Element | null;
			if (!parent || !isElement(parent)) continue;
			const kids = this.kids(parent);
			const s: Start = { el, parent, kids, at: at.get(el) ?? kids.indexOf(el), n: this.all.length };
			this.all.push(s);
			push(this.byTag, el.tagName, s);
			push(this.bySlot, attr(el, 'data-slot') ?? '', s);
		}
	}

	kids(el: Element): readonly Element[] {
		return this.children.get(el) ?? elementChildren(el);
	}

	/** The elements a render whose first node is `first` can start at, in document order: any other fails that node. */
	starts(first: StateNode): readonly Start[] {
		if (first.kind !== 'element') return this.all;
		if (first.tag !== undefined) return this.byTag.get(first.tag) ?? [];
		const lists = (first.slots ?? []).map((s) => this.bySlot.get(s) ?? []);
		if (lists.length < 2) return lists[0] ?? [];
		return [...new Set(lists.flat())].sort((a, b) => a.n - b.n);
	}
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
	const list = map.get(key);
	if (list) list.push(value);
	else map.set(key, [value]);
}

/** A render with each CSS module class its class attributes show at load named as the build named it, in every render it holds. */
function builtClasses(node: StateNode, built: ReadonlyMap<string, string>): StateNode {
	const out: Record<string, unknown> = { ...node };
	for (const [key, value] of Object.entries(node)) if (Array.isArray(value) && value.every((v) => typeof v === 'object' && v !== null && 'kind' in v)) out[key] = value.map((n: StateNode) => builtClasses(n, built));
	const own = node.kind === 'element' ? node.bound?.class : undefined;
	if (own && node.kind === 'element') out.bound = { ...node.bound, class: { ...own, initial: own.initial?.split(/[ \t\n\r\f]+/).map((c) => built.get(c) ?? c).join(' ') ?? null } };
	return out as StateNode;
}

/** Whether an element's class is what a state-read class shows at load: the source's classes all present. */
function classFits(el: Element, b: BoundAttribute): boolean {
	const has = new Set((attr(el, 'class') ?? '').split(/[ \t\n\r\f]+/).filter(Boolean));
	return (b.initial ?? '').split(/[ \t\n\r\f]+/).filter(Boolean).every((c) => has.has(c));
}

/** The page elements a match consumed, in document order. */
function consumedOf(found: readonly Found[]): Element[] {
	const out: Element[] = [];
	for (const f of found) {
		if (f.kind === 'element') out.push(f.el);
		else if (f.kind !== 'layer') out.push(...f.els);
	}
	return out;
}

/** The layers a match found its render's Portal in. */
const layersOf = (found: readonly Found[]): Extract<Found, { kind: 'layer' }>[] => found.flatMap((f) => (f.kind === 'layer' ? [f] : f.kind === 'element' || f.kind === 'if' ? layersOf(f.inner) : []));
