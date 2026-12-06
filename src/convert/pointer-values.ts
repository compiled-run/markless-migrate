// Inline style values a declared state's markup takes from the pointer that opened it (a context menu's `top` and `left`):
// found by capturing the state twice, its right clicks at two places, and written as Markless state a part sets with
// the `mmstate` event that turns the state on, so the markup is inserted where it belongs from its first frame.
import { parseFragment } from 'parse5';
import { parse } from 'yuku-css';
import type { Point } from '../check/drawing-compare.ts';
import type { Target } from '../check/journeys.ts';
import type { CapturedState, DeclaredStep } from './declared-states.ts';
import { attr, childrenOf, elementChildren, outer, setAttr, type Element } from './dom.ts';
import { lit, type Binding } from './tsrx.ts';
import type { Dependent, DependentState } from './toggles.ts';

/** How far, in pixels on each axis, the second capture's right clicks are moved, toward the viewport's centre. */
export const MOVE = 24;

/** Where in a state's capture an element is: a layer it added to the body, a child it inserted into a dependent, or a dependent itself. */
export type ValuePiece = { readonly layer: number } | { readonly dependent: number; readonly child: number } | { readonly dependent: number };

/** One inline style declaration of the state's markup whose value followed the pointer. */
export interface PointerValue {
	/** What the part names it by in the `mmstate` event's `values`: the property, numbered from the second element that varies it (`top-2`). */
	readonly name: string;
	readonly piece: ValuePiece;
	/** The element's path below the piece's top element, by element children. */
	readonly path: readonly number[];
	readonly property: string;
	/** Its value in the first capture: what the page shows until a part sets it. */
	readonly value: string;
}

/** A right click on a control, at a point moved from its centre by `by` (kept inside its box). */
export interface MovedRightClick {
	readonly action: 'rightclick';
	readonly target: Target;
	readonly by: Point;
}

/** Whether the state's own steps right-click, so where it opens may follow the pointer. */
export const rightClicks = (steps: readonly DeclaredStep[]): boolean => steps.some((s) => s.action === 'rightclick');

/** The steps with each right click moved by MOVE on both axes, toward the centre of a viewport of that size. */
export function movedSteps(steps: readonly DeclaredStep[], size: { readonly width: number; readonly height: number }): (DeclaredStep | MovedRightClick)[] {
	const toward = (at: number, extent: number) => (at < extent / 2 ? MOVE : -MOVE);
	return steps.map((step) => {
		if (step.action !== 'rightclick') return step;
		if ('at' in step) return { ...step, at: { x: step.at.x + toward(step.at.x, size.width), y: step.at.y + toward(step.at.y, size.height) } };
		return { action: 'rightclick', target: step.target, by: { x: MOVE, y: MOVE } };
	});
}

interface Declaration {
	readonly property: string;
	readonly value: string;
	readonly important: boolean | string;
}

/** An inline style's declarations, in order, as the CSS parser reads them. */
function declarations(style: string): Declaration[] {
	const list = parse(style, { context: 'declarationList' }).ast;
	if (list.type !== 'DeclarationList') return [];
	return list.children.flatMap((d) => (d.type === 'Declaration' ? [{ property: d.property, value: style.slice(d.value.start, d.value.end).trim(), important: d.important }] : []));
}

const topOf = (html: string): Element | undefined => elementChildren(parseFragment(html) as unknown as Element)[0];

/** The declarations whose values differ between two elements' inline styles; undefined when the two styles hold other properties. */
function styleChanges(a: string | undefined, b: string | undefined): Declaration[] | undefined {
	if (a === b) return [];
	if (a === undefined || b === undefined) return undefined;
	const [x, y] = [declarations(a), declarations(b)];
	if (x.length !== y.length || x.some((d, i) => d.property !== y[i]!.property || d.important !== y[i]!.important)) return undefined;
	return x.filter((d, i) => d.value !== y[i]!.value);
}

/** What differs in inline style between two copies of a piece of markup, by element path; undefined when they differ in shape or in which properties a style holds. */
function treeChanges(a: Element, b: Element, path: readonly number[] = []): { path: readonly number[]; changes: Declaration[] }[] | undefined {
	if (a.tagName !== b.tagName) return undefined;
	const own = styleChanges(attr(a, 'style'), attr(b, 'style'));
	if (!own) return undefined;
	const [ka, kb] = [elementChildren(a), elementChildren(b)];
	if (ka.length !== kb.length) return undefined;
	const out = own.length ? [{ path, changes: own }] : [];
	for (const [i, kid] of ka.entries()) {
		const below = treeChanges(kid, kb[i]!, [...path, i]);
		if (!below) return undefined;
		out.push(...below);
	}
	return out;
}

/**
 * The inline style values that differ between a state's capture and a second one with its right clicks moved: what the
 * pointer places. `notes` names what differed otherwise (another shape, other properties), whose values stay as captured.
 */
export function pointerValues(first: CapturedState, moved: CapturedState): { values: PointerValue[]; notes: string[] } {
	const notes: string[] = [];
	const found: Omit<PointerValue, 'name'>[] = [];
	const differs = `declared state "${first.name}"`;
	if (first.layers.length !== moved.layers.length || first.dependents.length !== moved.dependents.length || first.dependents.some((d, i) => d.sig !== moved.dependents[i]!.sig || d.nth !== moved.dependents[i]!.nth)) {
		notes.push(`${differs} changes other elements when its right clicks are moved; where it opens is written as captured`);
		return { values: [], notes };
	}
	const compare = (piece: ValuePiece, a: string, b: string) => {
		const [x, y] = [topOf(a), topOf(b)];
		if (!x || !y) return;
		const changes = treeChanges(x, y);
		if (!changes) return void notes.push(`${differs} inserts other markup when its right clicks are moved; where it opens is written as captured`);
		for (const c of changes) for (const d of c.changes) found.push({ piece, path: c.path, property: d.property, value: d.value });
	};
	first.layers.forEach((html, layer) => compare({ layer }, html, moved.layers[layer]!));
	first.dependents.forEach((d, dependent) => {
		if (d.inside || d.inLayer) return;
		const [on, other] = [d.states['on'], moved.dependents[dependent]!.states['on']];
		if (!on || !other) return;
		const own = styleChanges(on.attrs['style'], other.attrs['style']);
		if (!own) notes.push(`${differs} sets other style properties on ${d.sig}#${d.nth} when its right clicks are moved; they are written as captured`);
		for (const c of own ?? []) found.push({ piece: { dependent }, path: [], property: c.property, value: c.value });
		if (!on.held || !other.held) return;
		if (on.held.length !== other.held.length) return void notes.push(`${differs} inserts other children into ${d.sig}#${d.nth} when its right clicks are moved; where it opens is written as captured`);
		on.held.forEach((h, child) => {
			const m = other.held![child];
			if (typeof h === 'string' && typeof m === 'string') compare({ dependent, child }, h, m);
		});
	});
	const taken = new Map<string, number>();
	const values = found.map((f) => {
		const n = (taken.get(f.property) ?? 0) + 1;
		taken.set(f.property, n);
		return { ...f, name: n === 1 ? f.property : `${f.property}-${n}` };
	});
	return { values, notes };
}

/** The attribute that carries, on an element of a state's markup, which of its style properties are state: a JSON object, property to variable. */
const MARK = 'data-mm-style';

/** An inline style as a string expression, the properties `vars` names read from those variables. */
function styleExpression(style: string, vars: Readonly<Record<string, string>>): string {
	const parts: string[] = [];
	let text = '';
	for (const [i, d] of declarations(style).entries()) {
		const bang = d.important === true ? ' !important' : d.important ? ` !${d.important}` : '';
		text += `${i ? ' ' : ''}${d.property}: `;
		const v = vars[d.property];
		if (v === undefined) text += `${d.value}${bang};`;
		else {
			parts.push(lit(text), v);
			text = `${bang};`;
		}
	}
	if (text) parts.push(lit(text));
	return parts.join(' + ');
}

/** The element's style written from the variables its mark names, when it carries one. */
export function valueBinding(el: Element): Binding | undefined {
	const mark = attr(el, MARK);
	if (mark === undefined) return undefined;
	const style = attr(el, 'style') ?? '';
	return { omit: [MARK, 'style'], extra: [`style={${styleExpression(style, JSON.parse(mark) as Record<string, string>)}}`] };
}

/** A value's variable, its first value, and the statement that sets it from the event's `values`: a number is pixels where the page used pixels. */
export function valueState(value: PointerValue, v: string): { declare: string; set: string } {
	const read = `values[${lit(value.name)}]`;
	const node = parse(value.value, { context: 'value' }).ast;
	const pixels = node.type === 'Value' && node.children.length === 1 && node.children[0]!.type === 'Dimension' && node.children[0]!.unit === 'px';
	return { declare: `let ${v} = state(${lit(value.value)});`, set: `if (${read} !== undefined) ${v} = ${pixels ? `typeof ${read} === "number" ? ${read} + "px" : String(${read})` : `String(${read})`};` };
}

/**
 * The state with each element whose style the pointer places marked (`data-mm-style`) in the markup it inserts, and its
 * own style written by `ownStyle` for a dependent the state restyles: the variable of each value is `vars[i]`.
 */
export function markValues(state: CapturedState, values: readonly PointerValue[], vars: readonly string[]): { state: CapturedState; ownStyle: Map<number, string> } {
	const at = (piece: ValuePiece) => values.flatMap((value, i) => (JSON.stringify(value.piece) === JSON.stringify(piece) ? [{ value, v: vars[i]! }] : []));
	const mark = (html: string, piece: ValuePiece) => {
		const list = at(piece);
		if (!list.length) return html;
		const fragment = parseFragment(html) as unknown as Element;
		const top = elementChildren(fragment)[0];
		if (!top) return html;
		const byElement = new Map<Element, Record<string, string>>();
		for (const { value, v } of list) {
			let el: Element | undefined = top;
			for (const i of value.path) el = el ? elementChildren(el)[i] : undefined;
			if (el) (byElement.get(el) ?? byElement.set(el, {}).get(el)!)[value.property] = v;
		}
		for (const [el, vars] of byElement) setAttr(el, MARK, JSON.stringify(vars));
		return childrenOf(fragment).map((n) => outer(n)).join('');
	};
	const ownStyle = new Map<number, string>();
	const dependents = state.dependents.map((d, dependent): Dependent => {
		const on = d.states['on'];
		if (!on) return d;
		const own = at({ dependent });
		if (own.length && on.attrs['style'] !== undefined) ownStyle.set(dependent, styleExpression(on.attrs['style'], Object.fromEntries(own.map(({ value, v }) => [value.property, v]))));
		if (!on.held) return d;
		const held = on.held.map((h, child) => (typeof h === 'string' ? mark(h, { dependent, child }) : h));
		return { ...d, states: { ...d.states, on: { ...on, held } satisfies DependentState } };
	});
	return { state: { ...state, layers: state.layers.map((html, layer) => mark(html, { layer })), dependents }, ownStyle };
}
