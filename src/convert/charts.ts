import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseFragment } from 'parse5';
import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { openPage } from '../check/browser.ts';
import { captureEnv } from './capture-env.ts';
import { loadPage } from '../check/infrastructure.ts';
import { VIEWPORTS, type Viewport } from '../check/types.ts';
import { attr, childrenOf, elementChildren, inner, isElement, outer, setAttr, textContent, walk, type Element as Tree } from './dom.ts';
import { emitChildren, emitElement, lit, type Binding } from './tsrx.ts';
import type { Limit } from './limit.ts';
import { writeRecording } from './recording-file.ts';
import { atRest, trackSettling } from './settle.ts';

/** What a recharts chart shows for one active data point, as the old page drew it with that point active. */
export interface ChartState {
	/** The tooltip's content. */
	readonly tooltip: string;
	/** The tooltip's translate when recharts placed it at the point; null on an axis where it follows the pointer. */
	readonly x: number | null;
	readonly y: number | null;
	/** The nodes the chart put into its SVG for this point (active dots, the cursor), by insertion point. */
	readonly added: readonly { readonly at: string; readonly html: string }[];
	/** Attributes the chart changed on its own nodes for this point (a pie sector made the active shape); null: removed. */
	readonly changed: readonly { readonly path: readonly number[]; readonly attr: string; readonly value: string | null }[];
}

/**
 * How the pointer picks a point, as the old page answered it: along x or y (a cartesian chart), by the distance from
 * the centre (a radial bar chart), by the angle (a radar), or by the shape under the pointer (a pie's sectors).
 */
export type HitMode = 'x' | 'y' | 'r' | 'a' | 'i';

export interface ChartVariant {
	/** The SVG and the legend the chart drew for this state of its card's controls. */
	readonly svg?: string;
	readonly legend?: string;
	readonly mode: HitMode;
	/** Polar charts' centre. */
	readonly center?: readonly [number, number];
	/** Ranges of the mode's coordinate (px, degrees, or the shape's index) and the state each activates. */
	readonly segments: readonly (readonly [number, number, number])[];
	/** The range of the other coordinate where the pointer activates anything (y for `x`, the radius for `a`). */
	readonly span?: readonly [number, number];
	readonly states: readonly ChartState[];
	/** Where each node a state adds goes: element indexes from the surface, and the child it goes before (-1: the end). */
	readonly points: Readonly<Record<string, { readonly path: readonly number[]; readonly before: number }>>;
	/** The states the arrow keys step through once the chart has focus, with the tooltip's translate for each. */
	readonly keys?: readonly (readonly [number, number, number])[];
	/** The number of elements in the SVG at rest, which the paths index. */
	readonly elements: number;
	/** What recharts laid the drawing out from that it does not show (`chartModel`). */
	readonly model?: ChartModel;
}

/**
 * A cartesian axis as recharts' CartesianAxis was given it: every tick it could show (`c`: coordinates, `l`: the
 * formatter's text, in the capture's time zone), from which `getTicks` keeps the ones that fit, and the box and
 * settings that place them.
 */
export interface AxisModel {
	readonly t: 'xAxis' | 'yAxis';
	readonly o: 'top' | 'bottom' | 'left' | 'right';
	readonly box: readonly [number, number, number, number];
	/** The view box `getTicks` keeps the ticks inside. */
	readonly vb: readonly [number, number, number, number];
	readonly gap: number;
	readonly iv: string | number;
	readonly ts: number;
	readonly tm: number;
	readonly m?: true;
	readonly u?: string;
	readonly ang?: number;
	/** Half a band (a band axis' tick offset). */
	readonly off: number;
	/** A number axis (recharts' `type`); a category axis otherwise. */
	readonly num?: true;
	/** Each tick's value and the date format its formatter writes it in (toLocaleDateString's options), where it is one. */
	readonly v?: readonly string[];
	readonly f?: Intl.DateTimeFormatOptions;
	readonly lo?: string;
	readonly rev?: true;
	/** The axis' padding along its length: [start, end] in px, or recharts' 'gap' / 'no-gap'. */
	readonly pad?: readonly [number, number] | string;
	readonly c: readonly number[];
	readonly l: readonly string[];
}

/** The chart's bars as recharts sized them: its gaps and maximum, and each bar's size setting, stacked bars as one. */
export interface BarModel {
	readonly gap: number | string;
	readonly cat: number | string;
	readonly max?: number;
	readonly size?: number;
	readonly groups: readonly { readonly size?: number; readonly max?: number }[];
}

export interface ChartModel {
	/** Each axis the SVG draws, in order; null where its ticks are custom. */
	readonly axes: readonly (AxisModel | null)[];
	readonly bars?: BarModel;
	/** recharts' layoutType, where the chart is cartesian: which axis holds the categories. */
	readonly layout?: 'horizontal' | 'vertical';
	readonly stack?: string;
	/** A polar chart's innerRadius, outerRadius, cx and cy as given (numbers, or percents of the plot). */
	readonly polar?: readonly [number | string, number | string, number | string, number | string];
}

/** A control in the chart's card that switches what the chart shows (a time range, a metric). */
export interface ChartDriver {
	readonly sig: string;
	readonly nth: number;
	/** `press`: the control itself (a button, a toggle); `choose`: an option of the select it opens, by its text. */
	readonly kind: 'press' | 'choose';
	readonly label?: string;
	readonly variant: number;
	/** The control marks the active one with data-active, which nothing else on the page drives. */
	readonly active?: boolean;
	/** An RTL preview's language selector: the language (data-lang, `en` left to right) this choice shows. */
	readonly lang?: string;
}

/** The chart as the old page drew it at another width. */
export interface ChartWidth {
	/** The page's width (a frame's, where the old site shows the chart in one). */
	readonly viewport: number;
	readonly width: number;
	readonly height: number;
	readonly view: readonly [number, number, number, number];
	readonly variants: readonly ChartVariant[];
	readonly drivers: readonly ChartDriver[];
}

export interface ChartFacts {
	readonly sig: string;
	readonly nth: number;
	/** The chart's place among the page's charts, which finds it at other widths, where its text differs. */
	readonly index: number;
	readonly width: number;
	readonly height: number;
	/** recharts' view box: the plot area inside the margins, which the tooltip is kept in. */
	readonly view: readonly [number, number, number, number];
	readonly variants: readonly ChartVariant[];
	readonly drivers: readonly ChartDriver[];
	readonly widths: readonly ChartWidth[];
	/** The choice the card starts in on pages narrower than `below` px (findStart); `{}` where it starts alike. */
	readonly start?: { readonly below?: number; readonly label?: string };
}

declare global {
	interface Window {
		__mmc?: {
			mark(root: Element): number;
			move(x: number, y: number): void;
			read(root: Element): { visible: boolean; tooltip: string; x: number | null; y: number | null; added: { path: number[]; before: number; html: string }[]; changed: { path: number[]; attr: string; value: string | null }[] };
		};
	}
}

// Runs in the old page: marks the chart's SVG at rest, then reads what a point being active changed in it.
export function installProbe(): void {
	const rest = new WeakMap<Element, { path: number[]; attrs: Map<string, string> }>();
	const svgOf = (root: Element) => root.querySelector('svg.recharts-surface')!;
	const pointer: { el: Element | null } = { el: null };
	window.__mmc = {
		mark(root) {
			const svg = svgOf(root);
			let n = 0;
			const visit = (el: Element, path: number[]) => {
				[...el.children].forEach((child, i) => {
					const p = [...path, i];
					child.setAttribute('data-mm-old', '');
					rest.set(child, { path: p, attrs: new Map([...child.attributes].map((a) => [a.name, a.value])) });
					n++;
					visit(child, p);
				});
			};
			visit(svg, []);
			return n;
		},
		move(px, py) {
			// The events a pointer moving to (x, y) gets from the browser, dispatched in the page: out of and into the elements under it, then the move.
			// The browser holds a pointer's position in single precision: 640.99999 arrives as 641.
			const x = Math.fround(px);
			const y = Math.fround(py);
			const target = document.elementFromPoint(x, y) ?? document.documentElement;
			const prev = pointer.el?.isConnected ? pointer.el : null;
			const fire = (el: Element | Document, type: string, related: Element | null, bubbles = true) => el.dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, { bubbles, cancelable: bubbles, composed: true, clientX: x, clientY: y, view: window, relatedTarget: related, ...(type.startsWith('pointer') ? { pointerId: 1, pointerType: 'mouse', isPrimary: true } : {}) }));
			const left: Element[] = [];
			for (let n = prev; n && !n.contains(target); n = n.parentElement) left.push(n);
			// A pointer arriving from outside the page enters the document too.
			const entered: (Element | Document)[] = prev ? [] : [document];
			const chain: Element[] = [];
			for (let n: Element | null = target; n && !(prev && n.contains(prev)); n = n.parentElement) chain.unshift(n);
			entered.push(...chain);
			if (target !== prev)
				for (const kind of ['pointer', 'mouse']) {
					if (prev) fire(prev, `${kind}out`, target);
					for (const n of left) fire(n, `${kind}leave`, target, false);
					fire(target, `${kind}over`, prev);
					for (const n of entered) fire(n, `${kind}enter`, prev, false);
				}
			fire(target, 'pointermove', null);
			fire(target, 'mousemove', null);
			pointer.el = target;
		},
		read(root) {
			const svg = svgOf(root);
			const tip = root.querySelector<HTMLElement>('.recharts-tooltip-wrapper');
			const clean = (html: string) => html.replace(/ data-mm-old=""/g, '');
			const added: { path: number[]; before: number; html: string }[] = [];
			const changed: { path: number[]; attr: string; value: string | null }[] = [];
			for (const el of svg.querySelectorAll('*')) {
				const known = rest.get(el);
				if (!known) {
					const parent = el.parentElement!;
					if (parent !== svg && !rest.has(parent)) continue;
					let next = el.nextElementSibling;
					while (next && !rest.has(next)) next = next.nextElementSibling;
					added.push({ path: parent === svg ? [] : rest.get(parent)!.path, before: next ? rest.get(next)!.path.at(-1)! : -1, html: clean(el.outerHTML) });
					continue;
				}
				const now = new Map([...el.attributes].filter((a) => a.name !== 'data-mm-old').map((a) => [a.name, a.value]));
				for (const [name, value] of known.attrs) if (name !== 'data-mm-old' && now.get(name) !== value) changed.push({ path: known.path, attr: name, value: now.get(name) ?? null });
				for (const [name, value] of now) if (!known.attrs.has(name)) changed.push({ path: known.path, attr: name, value });
			}
			const m = tip ? /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(tip.style.transform) : null;
			const visible = !!tip && tip.style.visibility === 'visible' && tip.innerHTML.trim() !== '';
			return { visible, tooltip: visible ? tip!.innerHTML : '', x: m ? Number(m[1]) : null, y: m ? Number(m[2]) : null, added, changed };
		},
	};
}

/**
 * Runs in the old page: marks each line, area and bar of a chart with what recharts' update animation needs and its
 * path does not say (`data-mm-geo`: its kind, curve, layout and animation, read off the props recharts rendered it
 * with), and returns the marked elements. The part (recharts-motion) reads each mark's points off its path.
 */
export function markGeometry(svg: Element): Element[] {
	type Fiber = { memoizedProps?: Record<string, unknown> | null; return?: Fiber | null; alternate?: Fiber | null; child?: Fiber | null; sibling?: Fiber | null; stateNode?: { current?: Fiber } | null };
	// A DOM node keeps the fiber it was made with, which after an update may be the stale one of React's two trees: the
	// current tree is the one its root points at, walked once.
	let current: Set<Fiber> | undefined;
	const live = (fiber: Fiber | null | undefined): Fiber | undefined => {
		if (!fiber) return undefined;
		if (!current) {
			current = new Set();
			let top = fiber;
			while (top.return) top = top.return;
			const stack = [top.stateNode?.current ?? top];
			while (stack.length) {
				const f = stack.pop()!;
				current.add(f);
				if (f.child) stack.push(f.child);
				if (f.sibling) stack.push(f.sibling);
			}
		}
		return current.has(fiber) ? fiber : (fiber.alternate ?? fiber);
	};
	const fiberOf = (el: Element): Fiber | undefined => live((el as unknown as Record<string, Fiber>)[Object.keys(el).find((k) => k.startsWith('__reactFiber$')) ?? '']);
	const up = (el: Element, has: (p: Record<string, unknown>) => boolean) => {
		for (let f = fiberOf(el); f; f = live(f.return)) if (f.memoizedProps && typeof f.memoizedProps === 'object' && has(f.memoizedProps)) return f.memoizedProps;
		return undefined;
	};
	const kinds: [string, string][] = [['recharts-line-curve', 'line'], ['recharts-area-area', 'area'], ['recharts-area-curve', 'curve'], ['recharts-rectangle', 'bar']];
	const marked: Element[] = [];
	for (const el of svg.querySelectorAll('path')) {
		const k = kinds.find(([c]) => el.classList.contains(c))?.[1];
		if (!k || (k === 'bar' && !el.closest('.recharts-bar-rectangle'))) continue;
		const a = up(el, (p) => 'animationDuration' in p);
		const curve = k === 'bar' ? undefined : up(el, (p) => Array.isArray(p.points));
		const layout = up(el, (p) => p.layout === 'horizontal' || p.layout === 'vertical')?.layout;
		// An easing recharts was given as a function, or a spring, is no curve the part can draw: it shows the end.
		const easing = typeof a?.animationEasing === 'string' ? a.animationEasing : undefined;
		if (curve && curve.type !== undefined && typeof curve.type !== 'string') continue;
		const animated = a && a.isAnimationActive !== false && easing ? { a: [Number(a.animationBegin ?? 0), Number(a.animationDuration ?? 0), easing] } : {};
		const radius = k === 'bar' ? up(el, (p) => p.radius !== undefined)?.radius : undefined;
		const geo = { k, ...(curve ? { t: curve.type ?? 'linear' } : {}), ...(layout ? { l: layout } : {}), ...(curve?.connectNulls ? { n: 1 } : {}), ...(Array.isArray(radius) ? { r: radius.map(Number) } : {}), ...animated };
		el.setAttribute('data-mm-geo', JSON.stringify(geo));
		marked.push(el);
	}
	// A pie's sector: its radii and angles, and the pie's own radii and centre as given (numbers or percents of the
	// plot), which the part lays it out again from at another size.
	for (const el of svg.querySelectorAll('path.recharts-sector')) {
		if (!el.closest('.recharts-pie')) continue;
		const own = up(el, (p) => 'outerRadius' in p && 'startAngle' in p && 'endAngle' in p);
		// The Pie's own props (its data, before recharts gave each sector its computed radii).
		const pie = up(el, (p) => Array.isArray(p.data) && 'dataKey' in p && !('payload' in p));
		if (!own || !pie || own.cornerRadius) continue;
		const raw = (v: unknown, or: number | string) => (typeof v === 'number' || typeof v === 'string' ? v : or);
		const geo = { k: 'sector', r: [Number(own.innerRadius ?? 0), Number(own.outerRadius)], a: [Number(own.startAngle), Number(own.endAngle)], p: [raw(pie.innerRadius, 0), raw(pie.outerRadius, '80%'), raw(pie.cx, '50%'), raw(pie.cy, '50%')] };
		el.setAttribute('data-mm-geo', JSON.stringify(geo));
		marked.push(el);
	}
	// A LabelList: where it puts each label against its series' bar or point, and which series (its layer's id).
	for (const g of svg.querySelectorAll('g.recharts-label-list')) {
		const list = up(g, (p) => 'position' in p || 'offset' in p || 'content' in p || 'formatter' in p || 'valueAccessor' in p);
		const series = up(g, (p) => typeof p.id === 'string' && /^recharts-(bar|line|area|scatter)-/.test(p.id))?.id;
		if (!list || typeof series !== 'string') continue;
		const geo = { k: 'labels', s: series, ...(typeof list.position === 'string' ? { p: list.position } : {}), ...(typeof list.offset === 'number' ? { o: list.offset } : {}) };
		g.setAttribute('data-mm-geo', JSON.stringify(geo));
		marked.push(g);
	}
	return marked;
}

/**
 * Runs in the old page: what recharts laid the chart's drawing out from and does not draw, read off the props its
 * CartesianAxis components and its store were given: each axis' every possible tick (getTicks keeps the ones that fit
 * the width and their text), and the bars' gaps and size settings. A custom tick (an element or a function) is left out.
 */
export function chartModel(svg: Element): ChartModel {
	type Fiber = { memoizedProps?: Record<string, unknown> | null; return?: Fiber | null; alternate?: Fiber | null; child?: Fiber | null; sibling?: Fiber | null; stateNode?: { current?: Fiber } | null };
	// A DOM node keeps the fiber it was made with, which after an update may be the stale one of React's two trees: the
	// current tree is the one its root points at, walked once.
	let current: Set<Fiber> | undefined;
	const live = (fiber: Fiber | null | undefined): Fiber | undefined => {
		if (!fiber) return undefined;
		if (!current) {
			current = new Set();
			let top = fiber;
			while (top.return) top = top.return;
			const stack = [top.stateNode?.current ?? top];
			while (stack.length) {
				const f = stack.pop()!;
				current.add(f);
				if (f.child) stack.push(f.child);
				if (f.sibling) stack.push(f.sibling);
			}
		}
		return current.has(fiber) ? fiber : (fiber.alternate ?? fiber);
	};
	const fiberOf = (el: Element): Fiber | undefined => live((el as unknown as Record<string, Fiber>)[Object.keys(el).find((k) => k.startsWith('__reactFiber$')) ?? '']);
	const up = (el: Element, has: (p: Record<string, unknown>) => boolean) => {
		for (let f = fiberOf(el); f; f = live(f.return)) if (f.memoizedProps && typeof f.memoizedProps === 'object' && has(f.memoizedProps)) return f.memoizedProps;
		return undefined;
	};
	const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
	const axes: (AxisModel | null)[] = [];
	for (const g of svg.querySelectorAll('g.recharts-cartesian-axis')) {
		const p = up(g, (q) => Array.isArray(q.ticks) && 'orientation' in q && 'tickFormatter' in q);
		const custom = !p || (p.tick !== undefined && p.tick !== true && typeof p.tick !== 'object') || (!!p.tick && typeof p.tick === 'object' && ('type' in (p.tick as object) || '$$typeof' in (p.tick as object)));
		if (!p || custom || (p.axisType !== 'xAxis' && p.axisType !== 'yAxis')) {
			axes.push(null);
			continue;
		}
		const ticks = p.ticks as { coordinate: number; value: unknown; offset?: number }[];
		const format = typeof p.tickFormatter === 'function' ? (p.tickFormatter as (v: unknown, i: number) => unknown) : (v: unknown) => v;
		const vb = (p.viewBox ?? {}) as Record<string, unknown>;
		axes.push({
			t: p.axisType,
			o: p.orientation as AxisModel['o'],
			box: [num(p.x), num(p.y), num(p.width), num(p.height)],
			vb: [num(vb.x), num(vb.y), num(vb.width), num(vb.height)],
			gap: num(p.minTickGap, 5),
			iv: typeof p.interval === 'number' || typeof p.interval === 'string' ? p.interval : 'preserveEnd',
			ts: num(p.tickSize, 6),
			tm: num(p.tickMargin, 2),
			...(p.mirror ? { m: true as const } : {}),
			...(typeof p.unit === 'string' || typeof p.unit === 'number' ? { u: String(p.unit) } : {}),
			...(num(p.angle) ? { ang: num(p.angle) } : {}),
			off: num(ticks[0]?.offset),
			...(p.type === 'number' ? { num: true as const } : {}),
			...(p.reversed ? { rev: true as const } : {}),
			...(typeof p.padding === 'string' ? { pad: p.padding } : p.padding && typeof p.padding === 'object' ? { pad: (p.axisType === 'xAxis' ? [num((p.padding as Record<string, unknown>).left), num((p.padding as Record<string, unknown>).right)] : [num((p.padding as Record<string, unknown>).top), num((p.padding as Record<string, unknown>).bottom)]) as [number, number] } : {}),
			c: ticks.map((t) => t.coordinate),
			l: ticks.map((t, i) => String(format(t.value, i))),
			...intlOf(ticks.map((t) => t.value), ticks.map((t, i) => String(format(t.value, i)))),
		});
	}
	// A formatter that writes each value as one of these date formats in the page's locale (the capture's UTC): the
	// part writes them again in the visitor's time zone.
	function intlOf(values: unknown[], labels: string[]): { v: string[]; f: Intl.DateTimeFormatOptions; lo: string } | Record<string, never> {
		if (!values.length || !values.every((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v))) return {};
		const formats: Intl.DateTimeFormatOptions[] = [{ weekday: 'short' }, { weekday: 'long' }, { weekday: 'narrow' }, { month: 'short', day: 'numeric' }, { month: 'long', day: 'numeric' }, { month: 'short' }, { month: 'long' }, { day: 'numeric' }, { month: 'numeric', day: 'numeric' }, { month: 'short', day: 'numeric', year: 'numeric' }, { month: 'long', day: 'numeric', year: 'numeric' }, { weekday: 'short', month: 'short', day: 'numeric' }];
		const f = formats.find((o) => values.every((v, i) => new Date(v as string).toLocaleDateString(navigator.language, o) === labels[i]));
		return f ? { v: values as string[], f, lo: navigator.language } : {};
	}
	const store = up(svg, (q) => !!(q.value as { store?: { getState?: unknown } } | undefined)?.store?.getState || !!(q.store as { getState?: unknown } | undefined)?.getState);
	type State = { rootProps?: Record<string, unknown>; layout?: { layoutType?: string }; graphicalItems?: { cartesianItems?: Record<string, unknown>[] }; polarOptions?: Record<string, unknown> | null };
	const state = ((store?.value as { store?: { getState(): State } } | undefined)?.store ?? (store?.store as { getState(): State } | undefined))?.getState();
	const layoutType = state?.layout?.layoutType;
	const po = state?.polarOptions;
	const rawOf = (v: unknown, or: number | string) => (typeof v === 'number' || typeof v === 'string' ? v : or);
	const chart = {
		...(po ? { polar: [rawOf(po.innerRadius, 0), rawOf(po.outerRadius, '80%'), rawOf(po.cx, '50%'), rawOf(po.cy, '50%')] as [number | string, number | string, number | string, number | string] } : {}),
		...(layoutType === 'horizontal' || layoutType === 'vertical' ? { layout: layoutType as 'horizontal' | 'vertical' } : {}),
		...(typeof state?.rootProps?.stackOffset === 'string' && state.rootProps.stackOffset !== 'none' ? { stack: state.rootProps.stackOffset } : {}),
	};
	const items = (state?.graphicalItems?.cartesianItems ?? []).filter((i) => i.type === 'bar' && !i.hide);
	if (!items.length || !state?.rootProps) return { axes, ...chart };
	const groups: { size?: number; max?: number }[] = [];
	const seen = new Set<unknown>();
	for (const item of [...items.filter((i) => i.stackId != null), ...items.filter((i) => i.stackId == null)]) {
		if (item.stackId != null && seen.has(item.stackId)) continue;
		seen.add(item.stackId);
		groups.push({ ...(typeof item.barSize === 'number' ? { size: item.barSize } : {}), ...(typeof item.maxBarSize === 'number' ? { max: item.maxBarSize } : {}) });
	}
	const r = state.rootProps;
	const bars: BarModel = { gap: r.barGap as number | string, cat: r.barCategoryGap as number | string, ...(typeof r.maxBarSize === 'number' ? { max: r.maxBarSize } : {}), ...(typeof r.barSize === 'number' ? { size: r.barSize } : {}), groups };
	return { axes, bars, ...chart };
}

/**
 * Frames from a control's use to the one recharts' update animation's clock begins at, as the old page took them, from
 * a film of the chart's marks: the first of three frames in a row that each change them is its first frames of motion.
 */
/**
 * A tooltip position as recorded: to the thousandth of a pixel, the precision the emitted chart writes its other
 * coordinates at (`round`, below). Read finer, the old page's layout puts the same point at 8.49999 on one visit and
 * 8.5 on the next (two recordings of /view/new-york-v4/chart-tooltip-indicator-none, scratch run 48678995032), and the
 * emitted page differed with it. Rounded once, here, where it is recorded.
 */
export const atPrecision = (n: number): number => Math.round(n * 1000) / 1000 + 0;


interface Sample {
	readonly px: number;
	readonly py: number;
	readonly state: number;
	readonly x: number | null;
	readonly y: number | null;
}

/** States as they are found, one per distinct thing the chart showed. */
class States {
	readonly list: { tooltip: string; added: { at: string; html: string }[]; changed: ChartState['changed'] }[] = [];
	readonly points: Record<string, { path: number[]; before: number }> = {};
	private readonly keys = new Map<string, number>();

	knows(seen: Awaited<ReturnType<NonNullable<Window['__mmc']>['read']>>): boolean {
		return this.keys.has(JSON.stringify([seen.tooltip, seen.added.map((a) => ({ at: `${a.path.join('.')}@${a.before}`, html: a.html })), seen.changed]));
	}

	add(seen: Awaited<ReturnType<NonNullable<Window['__mmc']>['read']>>): number {
		if (!seen.visible) return -1;
		const added = seen.added.map((a) => {
			const at = `${a.path.join('.')}@${a.before}`;
			this.points[at] = { path: a.path, before: a.before };
			return { at, html: a.html };
		});
		const key = JSON.stringify([seen.tooltip, added, seen.changed]);
		const known = this.keys.get(key);
		if (known !== undefined) return known;
		this.keys.set(key, this.list.length);
		this.list.push({ tooltip: seen.tooltip, added, changed: seen.changed });
		return this.list.length - 1;
	}
}

/**
 * Runs in the page: moves the probe's pointer to (x, y) and lets `frames` animation frames pass, so what the page does
 * about the move, however late, is done before the probe reads it (captureVariant's leading misses).
 */
export async function moveAndWait(_root: Element, [x, y, frames]: readonly [number, number, number]): Promise<void> {
	window.__mmc!.move(x, y);
	for (let i = 0; i < frames; i++) {
		await new Promise((done) => requestAnimationFrame(done));
		await new Promise((done) => setTimeout(done, 0));
	}
}

/** Frames, at most, a probe that shows no tooltip waits while the page still runs the move's work, before it counts as a miss. */
const MISS_FRAMES = 12;

/**
 * Runs in the page: moves the probe's pointer to (x, y) and reads the chart once the page answered. No tooltip yet may be
 * one recharts has not drawn yet: the pointer's first move into the chart is answered some frames later, more on a busy
 * machine, and the sweep's first probes read nothing on one recording and the tooltip on another (the first segment
 * started at 3.75 px and 6.75 px on two recordings of /preview/aria/preview-02, reuse audit run 49036467520). While the
 * page still has work the move started (a frame, a scheduler slice or a timer due within 50 ms, settle.ts's tracker), a
 * probe that shows nothing is read again, at most `frames` frames.
 */
export async function readAfterMove(root: Element, [x, y, frames]: readonly [number, number, number]): Promise<ReturnType<NonNullable<Window['__mmc']>['read']>> {
	window.__mmc!.move(x, y);
	await new Promise((done) => setTimeout(done, 0));
	await new Promise((done) => requestAnimationFrame(done));
	const busy = () => ((globalThis as { __mmSettle__?: (within: number) => { busy: number } }).__mmSettle__?.(50).busy ?? 0) > 0;
	let read = window.__mmc!.read(root);
	for (let i = 0; i < frames && !read.visible && busy(); i++) {
		await new Promise((done) => requestAnimationFrame(done));
		await new Promise((done) => setTimeout(done, 0));
		read = window.__mmc!.read(root);
	}
	return read;
}

/**
 * Brings a chart's surface wholly into the window, centred, where part of it is outside: a probe outside the window reaches
 * no element and reads as a miss. On /preview/aria/preview-02 a chart in a row of cards that scrolls sideways was cut off
 * 23 px on the left on one page and 33 px on another, and its first segment started there (local record-twice of the
 * original, and record-twice runs 49061262315 and 49068446608: 0.25 px to 36.75 px).
 */
export async function inView(surface: Locator): Promise<void> {
	await surface
		.evaluate(async (el) => {
			const r = el.getBoundingClientRect();
			if (r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) return;
			el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
			await new Promise((done) => requestAnimationFrame(done));
		})
		.catch(() => {});
}

async function captureVariant(page: Page, wrapper: Locator, view: readonly [number, number, number, number]): Promise<Omit<ChartVariant, 'svg' | 'legend'>> {
	const elements = await wrapper.evaluate((root) => window.__mmc!.mark(root));
	const surface = wrapper.locator('svg.recharts-surface').first();
	await inView(surface);
	const box = await surface.boundingBox();
	if (!box || !(await wrapper.locator('.recharts-tooltip-wrapper').count())) return { mode: 'x', segments: [], states: [], points: {}, elements };
	const kind = await surface.evaluate((svg) => {
		if (svg.querySelector('.recharts-pie-sector')) return { mode: 'i' as const };
		const radial = svg.querySelector('.recharts-radial-bar-sector');
		if (radial) return { mode: 'r' as const, center: [Number(radial.getAttribute('cx')), Number(radial.getAttribute('cy'))] as [number, number] };
		if (svg.querySelector('.recharts-radar')) {
			// The radar's centre: where its grid's spokes start, or the middle of its axis labels or its angle axis' outline.
			const spoke = svg.querySelector('.recharts-polar-grid-angle line');
			if (spoke) return { mode: 'a' as const, center: [Number(spoke.getAttribute('x1')), Number(spoke.getAttribute('y1'))] as [number, number] };
			const ticks = [...svg.querySelectorAll('.recharts-polar-angle-axis-tick text')].map((t) => [Number(t.getAttribute('x')), Number(t.getAttribute('y'))]);
			if (ticks.length > 2 && ticks.every((t) => !Number.isNaN(t[0]) && !Number.isNaN(t[1]))) return { mode: 'a' as const, center: [ticks.reduce((t, q) => t + q[0]!, 0) / ticks.length, ticks.reduce((t, q) => t + q[1]!, 0) / ticks.length] as [number, number] };
			const outline = svg.querySelector('.recharts-polar-angle-axis-line');
			if (outline?.tagName === 'circle') return { mode: 'a' as const, center: [Number(outline.getAttribute('cx')), Number(outline.getAttribute('cy'))] as [number, number] };
			const points = [...(outline?.getAttribute('d') ?? '').matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
			if (points.length > 2) return { mode: 'a' as const, center: [points.reduce((t, q) => t + q[0]!, 0) / points.length, points.reduce((t, q) => t + q[1]!, 0) / points.length] as [number, number] };
			return { mode: 'a' as const };
		}
		return { mode: 'c' as const };
	});
	const moveTo = (x: number, y: number) => page.evaluate(([x, y]) => window.__mmc!.move(x, y), [x, y] as const);
	const states = new States();
	const samples: Sample[] = [];
	let last = '';
	const at = async (px: number, py: number): Promise<number> => {
		let seen = await wrapper.evaluate(readAfterMove, [box.x + px, box.y + py, MISS_FRAMES] as const);
		// recharts adds a point's active dots a frame after its tooltip: a reading not seen before is read again until it holds.
		for (let i = 0; i < 6 && seen.visible && !states.knows(seen) && JSON.stringify([seen.tooltip, seen.added, seen.changed]) !== last; i++) {
			last = JSON.stringify([seen.tooltip, seen.added, seen.changed]);
			await page.waitForTimeout(16);
			seen = await wrapper.evaluate((root) => window.__mmc!.read(root));
		}
		last = '';
		const state = states.add(seen);
		if (state >= 0) samples.push({ px, py, state, x: seen.x, y: seen.y });
		return state;
	};
	// Runs of one state along a sweep, each boundary found to a quarter of the step between the samples on either side.
	const sharpen = async (sweep: readonly { at: number; state: number }[], probe: (at: number) => Promise<number>, step: number): Promise<[number, number, number][]> => {
		const bounds: number[] = [];
		for (let i = 0; i + 1 < sweep.length; i++) {
			const a = sweep[i]!;
			const b = sweep[i + 1]!;
			if (a.state === b.state) continue;
			let lo = a.at;
			let hi = b.at;
			for (let k = 0; k < 2; k++) {
				const mid = (lo + hi) / 2;
				if ((await probe(mid)) === a.state) lo = mid;
				else hi = mid;
			}
			bounds[i] = (lo + hi) / 2;
		}
		const out: [number, number, number][] = [];
		for (let i = 0; i < sweep.length; ) {
			let j = i;
			while (j + 1 < sweep.length && sweep[j + 1]!.state === sweep[i]!.state) j++;
			if (sweep[i]!.state >= 0) out.push([i > 0 ? bounds[i - 1]! : sweep[i]!.at - step / 2, j + 1 < sweep.length ? bounds[j]! : sweep[j]!.at + step / 2, sweep[i]!.state]);
			i = j + 1;
		}
		return out;
	};
	let mode: HitMode;
	let segments: [number, number, number][] = [];
	let span: [number, number] | undefined;
	let center: [number, number] | undefined;
	const [vx, vy, vw, vh] = view;
	// A probe read once the page has had time to answer it (moveAndWait), then as `at` reads it.
	const patientAt = async (px: number, py: number) => {
		await wrapper.evaluate(moveAndWait, [box.x + px, box.y + py, 8] as const);
		return at(px, py);
	};
	// A sweep's first probes read nothing where the page had not yet answered the pointer: the first segment started 0.25
	// to 15.75 px into the same chart on recordings of /preview/aria/preview-02 (record-twice, runs 49050149353 and
	// 49061262315), at most one probe's answer sooner or later. The misses before the first hit are read again, each with
	// time to answer, from the first hit back until one is still a miss.
	// Returns the probe sharpen uses: patient up to the first hit, so the first boundary is found the same way.
	const lead = async (sweep: { at: number; state: number }[], quick: (at: number) => Promise<number>, patient: (at: number) => Promise<number>) => {
		const first = sweep.findIndex((s) => s.state >= 0);
		let i = first - 1;
		for (; i >= 0; i--) {
			const state = await patient(sweep[i]!.at);
			if (state < 0) break;
			sweep[i]!.state = state;
		}
		const until = first < 0 ? Number.NEGATIVE_INFINITY : sweep[i + 1]!.at;
		return (at: number) => (at < until ? patient(at) : quick(at));
	};
	if (kind.mode === 'i') {
		mode = 'i';
		const inside = await surface.evaluate((svg) =>
			[...svg.querySelectorAll('.recharts-pie-sector')].map((sector) => {
				const path = sector.querySelector('path') as SVGPathElement | null;
				if (!path) return [];
				const b = path.getBBox();
				const pts: [number, number][] = [];
				for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
					const x = b.x + (b.width * i) / 16;
					const y = b.y + (b.height * j) / 16;
					if (path.isPointInFill(new DOMPoint(x, y))) pts.push([x, y]);
				}
				const cx = pts.reduce((s, p) => s + p[0], 0) / (pts.length || 1);
				const cy = pts.reduce((s, p) => s + p[1], 0) / (pts.length || 1);
				return pts.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cy) - Math.hypot(q[0] - cx, q[1] - cy)).filter((_, k) => k % 4 === 0).slice(0, 12);
			}),
		);
		for (let i = 0; i < inside.length; i++) {
			let state = -1;
			// A label over the sector's middle can hide it from the pointer: points further out are tried until one answers.
			for (const [x, y] of inside[i]!) {
				state = Math.max(state, await at(x, y));
				if (state >= 0 && samples.filter((s) => s.state === state).length >= 2) break;
			}
			if (state >= 0) segments.push([i, i, state]);
			await moveTo(box.x - 5, box.y - 5);
		}
	} else if (kind.mode === 'r') {
		mode = 'r';
		center = kind.center;
		const [cx, cy] = center;
		const reach = Math.max(cy, box.height - cy, cx, box.width - cx);
		const dir = [[0, -1], [0, 1], [-1, 0], [1, 0]][[cy, box.height - cy, cx, box.width - cx].indexOf(reach)]!;
		const sweep: { at: number; state: number }[] = [];
		const probe = (r: number) => at(cx + dir[0]! * r, cy + dir[1]! * r);
		for (let r = 0; r < reach; r += 1) sweep.push({ at: r, state: await probe(r) });
		segments = await sharpen(sweep, await lead(sweep, probe, (r) => patientAt(cx + dir[0]! * r, cy + dir[1]! * r)), 1);
	} else if (kind.mode === 'a') {
		mode = 'a';
		center = kind.center ?? [vx + vw / 2, vy + vh / 2];
		const [cx, cy] = center;
		const radius = Math.min(vw, vh) / 2;
		const sweep: { at: number; state: number }[] = [];
		const probe = (a: number) => at(cx + Math.cos((a * Math.PI) / 180) * radius * 0.5, cy - Math.sin((a * Math.PI) / 180) * radius * 0.5);
		for (let a = 0; a < 360; a += 1) sweep.push({ at: a, state: await probe(a) });
		segments = await sharpen(sweep, await lead(sweep, probe, (a) => patientAt(cx + Math.cos((a * Math.PI) / 180) * radius * 0.5, cy - Math.sin((a * Math.PI) / 180) * radius * 0.5)), 1);
		const first = segments[0];
		if (first) {
			const a = (((first[0] + first[1]) / 2) * Math.PI) / 180;
				const ray: { at: number; state: number }[] = [];
			for (let r = 0; r <= radius * 1.3; r += 1) ray.push({ at: r, state: await at(cx + Math.cos(a) * r, cy - Math.sin(a) * r) });
			const hits = ray.filter((s) => s.state >= 0);
			if (hits.length) span = [hits[0]!.at - 0.5, hits.at(-1)!.at + 0.5];
		}
	} else {
		const step = 2;
		const along = async (axis: 'x' | 'y', cross: number) => {
				const sweep: { at: number; state: number }[] = [];
			const length = axis === 'x' ? box.width : box.height;
			const probe = (p: number) => (axis === 'x' ? at(p, cross) : at(cross, p));
			for (let p = 0; p <= length; p += step) sweep.push({ at: p, state: await probe(p) });
			return sharpen(sweep, await lead(sweep, probe, (p) => (axis === 'x' ? patientAt(p, cross) : patientAt(cross, p))), step);
		};

		const byX = await along('x', vy + vh / 2);
		const byY = new Set(byX.map((s) => s[2])).size > 1 ? [] : await along('y', vx + vw / 2);
		mode = byY.length > byX.length ? 'y' : 'x';
		segments = mode === 'x' ? byX : byY;
		const first = segments[0];
		if (first) {
			const mid = (first[0] + first[1]) / 2;
			const cross = await along(mode === 'x' ? 'y' : 'x', mid);
			const hits = cross.filter((s) => s[2] === first[2]);
			if (hits.length) span = [hits[0]![0], hits.at(-1)![1]];
		}
	}
	await moveTo(box.x - 5, box.y - 5);
	await page.waitForTimeout(50);
	// Whether the tooltip follows the pointer on each axis: a second pointer position in the same state moves it.
	let followX = false;
	let followY = false;
	for (const s of [...samples]) {
		if (followX && followY) break;
		const again = await at(s.px + 3, s.py + 3);
		const last = samples.at(-1)!;
		if (again !== s.state || last.state !== s.state) continue;
		if (last.x !== s.x) followX = true;
		if (last.y !== s.y) followY = true;
		if (samples.indexOf(s) > 40) break;
	}
	await moveTo(box.x - 5, box.y - 5);
	await page.waitForTimeout(50);
	const placed = states.list.map((_, k) => samples.find((s) => s.state === k));
	// The arrow keys, once the chart has focus (recharts' accessibilityLayer).
	let keys: [number, number, number][] | undefined;
	if ((await surface.getAttribute('tabindex')) === '0') {
		keys = [];
		await moveTo(1, 1);
		for (let i = 0; i < 20 && (await wrapper.evaluate((root) => window.__mmc!.read(root).visible)); i++) await page.waitForTimeout(50);
		await surface.evaluate((svg) => (svg as SVGElement).focus());
		await page.waitForTimeout(60);
		// Focus shows nothing once Escape dismissed the tooltip; the first arrow shows the first point again.
		if (!(await wrapper.evaluate((root) => window.__mmc!.read(root).visible))) {
			await page.keyboard.press('ArrowLeft');
			await page.waitForTimeout(60);
			// recharts keeps the last point the keys reached: back to the first.
			let last = '';
			for (let i = 0; i <= states.list.length; i++) {
				const now = (await wrapper.evaluate((root) => window.__mmc!.read(root))).tooltip;
				if (now === last) break;
				last = now;
				await page.keyboard.press('ArrowLeft');
				await page.waitForTimeout(30);
			}
		}
		for (let i = 0; i <= states.list.length + 1; i++) {
			const seen = await wrapper.evaluate((root) => window.__mmc!.read(root));
			const state = states.add(seen);
			if (state < 0 || seen.x === null || seen.y === null) break;
			const entry: [number, number, number] = [state, atPrecision(seen.x), atPrecision(seen.y)];
			if (keys.length && keys.at(-1)![0] === state) break;
			keys.push(entry);
			await page.keyboard.press('ArrowRight');
			await page.waitForTimeout(40);
		}
		await page.keyboard.press('Escape');
		await surface.evaluate((svg) => (svg as SVGElement).blur());
		if (!keys.length) keys = undefined;
	}
	const finished: ChartState[] = states.list.map((s, k) => {
		const p = placed[k];
		const key = keys?.find((e) => e[0] === k);
		return { ...s, x: followX ? null : atPrecision(p?.x ?? key?.[1] ?? 0), y: followY ? null : atPrecision(p?.y ?? key?.[2] ?? 0) };
	});
	return { mode, ...(center ? { center } : {}), segments, ...(span ? { span } : {}), states: finished, points: states.points, ...(keys ? { keys } : {}), elements };
}

const CONTROLS = '[data-slot="card-header"] button, [data-slot="card-action"] button, [data-slot="toggle-group-item"], [data-slot="select-trigger"]';

/**
 * Drives every recharts chart on the old page: the pointer across its plot (each shape, for a pie), the arrow keys once
 * it has focus, and each control in its card that changes what it shows, recording every state it draws: the
 * tooltip's content and placement, the nodes recharts adds to the SVG and the attributes it changes, and for each
 * control the SVG it draws instead.
 */
async function captureAt(browser: Browser, origin: string, route: string, viewport: Viewport): Promise<ChartFacts[]> {
	const { context, page } = await openPage(browser, captureEnv(origin), viewport);
	// What the page still has to run after a probe's move (captureVariant).
	await trackSettling(context);
	const charts: ChartFacts[] = [];
	const load = async () => {
		await loadPage(page, new URL(route, origin).href);
		await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
		await page.waitForTimeout(2200);
		// And until it has come to rest: on a busy machine a chart drew its data on load past those 2.2 s, and one recording
		// of /examples/dashboard read its resting drawing mid-draw (record-twice, run 49050149353).
		await atRest(page);
		// recharts slides its tooltip to each point (a transform transition) and measures the tooltip's box to place it beside
		// the point: measured while sliding, the width is 150 px on one visit and 150.00001 on the next, and a tooltip placed
		// left of its point (x = point - width - offset) lands on either side of the thousandth it is recorded at (162.994 and
		// 162.995: two recordings of /view/new-york-v4/chart-bar-interactive made from nothing, run 48911506289). Unslid, it
		// is measured where it stands: 8 pairs of recordings from nothing came out identical with this and 3 of 3 differed
		// without it (scratch run 48932012453). The recording reads where recharts puts the tooltip, not the slide.
		await page.addStyleTag({ content: '.recharts-tooltip-wrapper { transition: none !important; }' });
		await page.evaluate(installProbe);
		await page.evaluate(`window.markGeometry = ${markGeometry.toString()}; window.chartModel = ${chartModel.toString()}`);
	};
	try {
		await load();
		const count = await page.locator('.recharts-wrapper').count();
		for (let i = 0; i < count; i++) {
			const wrapper = page.locator('.recharts-wrapper').nth(i);
			if (!(await wrapper.isVisible().catch(() => false))) continue;
			await wrapper.scrollIntoViewIfNeeded().catch(() => {});
			await page.mouse.move(1, 1);
			await page.waitForTimeout(300);
			const found = await wrapper.evaluate((root, controls) => {
				const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
				const nthOf = (el: Element) => {
					let nth = 0;
					for (const e of document.body.querySelectorAll('*')) {
						if (e === el) break;
						if (sigOf(e) === sigOf(el)) nth++;
					}
					return nth;
				};
				const svg = root.querySelector('svg.recharts-surface')!;
				const clip = svg.querySelector('defs clipPath rect');
				const w = Number(svg.getAttribute('width'));
				const h = Number(svg.getAttribute('height'));
				const view: [number, number, number, number] = clip ? [Number(clip.getAttribute('x')), Number(clip.getAttribute('y')), Number(clip.getAttribute('width')), Number(clip.getAttribute('height'))] : [5, 5, w - 10, h - 10];
				const card = root.closest('[data-slot="card"]');
				const visible = (el: Element) => {
					const r = el.getBoundingClientRect();
					return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== 'hidden';
				};
				const drivers = card ? [...card.querySelectorAll(controls)].filter((el) => visible(el) && !root.contains(el)).map((el) => ({ sig: sigOf(el), nth: nthOf(el), select: el.getAttribute('data-slot') === 'select-trigger', active: el.hasAttribute('data-active'), lang: false })) : [];
				// An RTL preview's language selector (component-preview-tabs.tsx) draws the example again in its language.
				const language = root.closest('[data-slot="component-preview"]')?.querySelector('[data-name="language-selector"]');
				if (!drivers.length && language && visible(language)) drivers.push({ sig: sigOf(language), nth: nthOf(language), select: true, active: false, lang: true });
				return { sig: sigOf(root), nth: nthOf(root), w, h, view, drivers };
			}, CONTROLS);
			const svgNow = () =>
				wrapper.evaluate((root) => {
					const clean = (el: Element | null) => (el ? el.outerHTML.replace(/ data-mm-old=""/g, '') : '');
					const svg = root.querySelector('svg.recharts-surface');
					const geo = svg ? markGeometry(svg) : [];
					const out = { svg: clean(svg), legend: clean(root.querySelector('.recharts-legend-wrapper')), model: svg ? chartModel(svg) : undefined };
					for (const el of geo) el.removeAttribute('data-mm-geo');
					return out;
				});
			const variants: ChartVariant[] = [];
			const seen = new Map<string, number>();
			const rest = await svgNow();
			seen.set(rest.svg, 0);
			variants.push({ svg: rest.svg, ...(rest.legend ? { legend: rest.legend } : {}), ...(rest.model ? { model: rest.model } : {}), ...(await captureVariant(page, wrapper, found.view)) });
			const drivers: ChartDriver[] = [];
			const settle = () => page.waitForTimeout(2100);
			const record = async (driver: Omit<ChartDriver, 'variant'>) => {
				await page.mouse.move(1, 1);
				await settle();
				const now = await svgNow();
				let variant = seen.get(now.svg);
				if (variant === undefined) {
					variant = variants.length;
					seen.set(now.svg, variant);
					variants.push({ svg: now.svg, ...(now.legend ? { legend: now.legend } : {}), ...(now.model ? { model: now.model } : {}), ...(await captureVariant(page, wrapper, found.view)) });
				}
				drivers.push({ ...driver, variant });
			};
			const byNth = (sig: string, nth: number) =>
				page.locator('body *').evaluateAll(
					(els, [s, n]) => {
						const sigOf = (el: Element) => `${el.tagName.toLowerCase()}|${el.getAttribute('data-slot') ?? ''}|${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}`;
						const hit = els.filter((e) => sigOf(e) === s)[n as number];
						hit?.setAttribute('data-mm-driver', '');
						return !!hit;
					},
					[sig, nth] as const,
				);
			for (const d of found.drivers) {
				await page.evaluate(() => document.querySelectorAll('[data-mm-driver]').forEach((e) => e.removeAttribute('data-mm-driver')));
				if (!(await byNth(d.sig, d.nth))) continue;
				const control = page.locator('[data-mm-driver]').first();
				if (!d.select) {
					await control.click({ timeout: 3000 }).catch(() => {});
					await record({ sig: d.sig, nth: d.nth, kind: 'press', ...(d.active ? { active: true } : {}) });
					continue;
				}
				await control.click({ timeout: 3000 }).catch(() => {});
				await page.waitForTimeout(400);
				const labels = (await page.locator('[role="option"]').allInnerTexts().catch(() => [] as string[])).map((t) => t.trim());
				await page.keyboard.press('Escape');
				for (const label of labels) {
					await page.waitForTimeout(300);
					await control.click({ timeout: 3000 }).catch(() => {});
					await page.waitForTimeout(400);
					await page.locator('[role="option"]').filter({ hasText: label }).first().click({ timeout: 3000 }).catch(() => {});
					// The language the preview shows now: its data-lang, or English where it is left to right.
					const lang = d.lang ? await wrapper.evaluate((root) => { const preview = root.closest('[data-slot="preview"]'); return preview?.getAttribute('data-lang') ?? (preview?.getAttribute('dir') === 'ltr' ? 'en' : undefined); }) : undefined;
					await record({ sig: d.sig, nth: d.nth, kind: 'choose', label, ...(lang ? { lang } : {}) });
				}
			}
			if (found.drivers.length) await load();
			charts.push({ sig: found.sig, nth: found.nth, index: i, width: found.w, height: found.h, view: found.view, variants, drivers, widths: [] });
		}
	} finally {
		await context.close().catch(() => {});
	}
	return charts;
}

/** The widths a chart is captured at besides the desktop page: the frames the old site shows it in (a phone, a 1280 and a 1440 screen's grid column, a 1440 screen's full row) and a 1440 screen's page. */
export const CHART_WIDTHS: readonly number[] = [342, 373, 419, 1336, 1440];

/** A route's chart recording: its charts, and every one of CHART_WIDTHS already captured, those where no chart showed included. */
export interface ChartRecording {
	readonly route: string;
	readonly charts: readonly ChartFacts[];
	readonly tried?: readonly number[];
}

/**
 * What a chart recording still lacks: the charts it holds when they can be read (`known`), and the widths not captured
 * yet. A width counts as captured once it was tried, whether or not a chart showed there: a chart the old page hides at
 * a phone's width is never found there, and without `tried` every convert captured that width again and rewrote the
 * recording under the same key (pipeline run 48630810829: /examples/dashboard and /sera).
 */
export function chartWork(cached: ChartRecording | undefined, route: string, stale: (c: ChartFacts) => boolean): { readonly known: ChartFacts[] | undefined; readonly missing: number[] } {
	const known = cached?.route === route && !cached.charts.some(stale) ? [...cached.charts] : undefined;
	if (!known) return { known, missing: [...CHART_WIDTHS] };
	if (!known.length) return { known, missing: [] };
	const tried = new Set([...(cached?.tried ?? []), ...known.flatMap((c) => c.widths.map((w) => w.viewport))]);
	return { known, missing: CHART_WIDTHS.filter((w) => !tried.has(w)) };
}

/**
 * Every recharts chart on the old page, on the desktop page and at each of CHART_WIDTHS: recharts lays a chart out
 * again for its container's width, so each width the old site shows it at is drawn as the old page drew it there.
 */
export async function captureCharts(browser: Browser, origin: string, route: string, dir: string, limit: Limit = (task) => task()): Promise<{ readonly route: string; readonly charts: readonly ChartFacts[] }> {
	const file = join(dir, `${createHash('sha256').update(`charts8:${route}`).digest('hex').slice(0, 16)}.json`);
	const cached = await readFile(file, 'utf8').then((text) => JSON.parse(text) as ChartRecording, () => undefined);
	// A capture from before the layout model was read is taken again.
	const stale = (c: ChartFacts) => [c.variants, ...c.widths.map((w) => w.variants)].flat().some((v) => v.svg && (!v.model || (/recharts-(pie|radar|radial-bar|polar)/.test(v.svg) && !v.model.polar) || (v.svg.includes('recharts-pie-sector') && !v.svg.includes('&quot;k&quot;:&quot;sector&quot;') && !v.svg.includes('"k":"sector"'))));
	const { known, missing } = chartWork(cached, route, stale);
	if (known && known.some((c) => c.start === undefined)) {
		for (const chart of known) if (chart.start === undefined) await findStart(browser, origin, route, chart);
		await writeRecording(file, JSON.stringify({ route, charts: known, ...(cached?.tried ? { tried: cached.tried } : {}) }));
	}
	if (known && !missing.length) return { route, charts: known };
	// The sweeps step a frame at a time: a browser of their own draws frames as fast as it can rather than at 60 Hz.
	const sweeping = await chromium.launch({ args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
	let charts: ChartFacts[];
	try {
		// The desktop page and each width are read at once, each in a slot of `limit`.
		const [desktop, ...others] = await Promise.all([known ? Promise.resolve(known) : limit(() => captureAt(sweeping, origin, route, VIEWPORTS[0]!)), ...missing.map((width) => limit(() => captureAt(sweeping, origin, route, { name: `w${width}`, width, height: 900, isMobile: false })))]);
		charts = desktop!;
		for (const [k, width] of missing.entries()) {
			const other = others[k]!;
			for (const chart of charts) {
				const same = other.find((o) => o.index === chart.index);
				if (same) (chart.widths as ChartWidth[]).push({ viewport: width, width: same.width, height: same.height, view: same.view, variants: same.variants, drivers: same.drivers });
			}
		}
	} finally {
		await sweeping.close();
	}
	for (const chart of charts) if (chart.start === undefined) await findStart(browser, origin, route, chart);
	const tried = [...new Set([...(known ? (cached?.tried ?? []) : []), ...(known ? missing : CHART_WIDTHS)])].sort((a, b) => a - b);
	await mkdir(dir, { recursive: true });
	await writeRecording(file, JSON.stringify({ route, charts, tried }));
	return { route, charts };
}

/**
 * Where a chart's card starts in another of its control's states below some page width (dashboard-01's useIsMobile
 * sets the last 7 days under 768 px): the narrow captures' resting drawing is a control's choice, the wide ones' is
 * not. The page width it changes at is found by loading the old page between them, the drawing told by its number of
 * categories. `start` is `{}` where nothing changes.
 */
async function findStart(browser: Browser, origin: string, route: string, chart: ChartFacts): Promise<void> {
	const entries: ChartWidth[] = [{ viewport: VIEWPORTS[0]!.width, width: chart.width, height: chart.height, view: chart.view, variants: chart.variants, drivers: chart.drivers }, ...chart.widths];
	const restChoice = (entry: ChartWidth) => entry.drivers.find((d) => d.variant === 0 && d.kind === 'choose');
	const narrow = entries.filter((e) => restChoice(e)).sort((a, b) => a.viewport - b.viewport);
	const wide = entries.filter((e) => !restChoice(e)).sort((a, b) => a.viewport - b.viewport);
	const set = (start: ChartFacts['start']) => ((chart as { start?: ChartFacts['start'] }).start = start);
	if (!narrow.length || !wide.length || narrow.at(-1)!.viewport > wide[0]!.viewport) return void set({});
	const label = restChoice(narrow[0]!)!.label!;
	const count = (entry: ChartWidth) => entry.variants[0]?.model?.axes.find((a) => a && !a.num)?.c.length;
	const narrowCount = count(narrow.at(-1)!);
	if (narrowCount === undefined || narrowCount === count(wide[0]!)) return void set({});
	let lo = narrow.at(-1)!.viewport;
	let hi = wide[0]!.viewport;
	while (hi - lo > 1) {
		const mid = Math.floor((lo + hi) / 2);
		const { context, page } = await openPage(browser, captureEnv(origin), { name: `w${mid}`, width: mid, height: 900, isMobile: false });
		try {
			await loadPage(page, new URL(route, origin).href);
			await page.waitForTimeout(1500);
			const n = await page.evaluate(
				({ index, fn }) => {
					const svg = document.querySelectorAll('.recharts-wrapper')[index]?.querySelector('svg.recharts-surface');
					const model = svg && (new Function(`return ${fn}`)() as (s: Element) => ChartModel)(svg);
					return model?.axes.find((a) => a && !a.num)?.c.length;
				},
				{ index: chart.index, fn: chartModel.toString() },
			);
			if (n === narrowCount) lo = mid;
			else hi = mid;
		} finally {
			await context.close().catch(() => {});
		}
	}
	set({ below: hi, label });
}


const HOLE = (k: number) => `MMHOLE${k}MMHOLE`;

const svgTree = (html: string): Tree => childrenOf(parseFragment(`<svg>${html}</svg>`) as unknown as Tree).find(isElement)!;

/**
 * One tsrx template for markup the old page drew alike for every state but for some text and attribute values: those
 * become `{table[state][k]}`. Undefined when the states differ in structure.
 */
export function template(htmls: readonly string[], table: string, svg = false): { readonly markup: string; readonly rows: string[][] } | undefined {
	// SVG content is parsed inside an <svg>, so its elements and attribute names keep SVG's case.
	const trees = htmls.map((h) => (svg ? svgTree(h) : (parseFragment(h) as unknown as Tree)));
	const rows: string[][] = htmls.map(() => []);
	const holes = new Map<Tree, Record<string, string>>();
	let k = 0;
	const same = (nodes: readonly Tree[]): boolean => {
		const kids = nodes.map((n) => childrenOf(n));
		if (kids.some((c) => c.length !== kids[0]!.length)) return false;
		for (let i = 0; i < kids[0]!.length; i++) {
			const column = kids.map((c) => c[i]!);
			const head = column[0]!;
			if (head.nodeName === '#text') {
				if (column.some((n) => n.nodeName !== '#text')) return false;
				const values = column.map((n) => (n as unknown as { value: string }).value);
				if (values.some((v) => v !== values[0])) {
					values.forEach((v, s) => rows[s]!.push(v));
					(head as unknown as { value: string }).value = HOLE(k++);
				}
				continue;
			}
			if (!isElement(head)) continue;
			const els = column as Tree[];
			if (els.some((e) => !isElement(e) || e.tagName !== head.tagName)) return false;
			const names = head.attrs.map((a) => a.name);
			if (els.some((e) => e.attrs.length !== names.length || e.attrs.some((a, j) => a.name !== names[j]))) return false;
			for (const name of names) {
				const values = els.map((e) => attr(e, name) ?? '');
				if (values.every((v) => v === values[0])) continue;
				values.forEach((v, s) => rows[s]!.push(v));
				holes.set(head, { ...holes.get(head), [name]: `${table}[${k++}]` });
			}
			if (!same(els)) return false;
		}
		return true;
	};
	if (!same(trees)) return undefined;
	const markup = emitChildren(trees[0]! as never, { bind: (el) => (holes.has(el) ? { expressions: holes.get(el) } : undefined) }).replace(/MMHOLE(\d+)MMHOLE/g, (_, n: string) => `{${table}[${n}]}`);
	return { markup, rows };
}

const num = (v: string | undefined) => (v === undefined || v === '' ? NaN : Number(v));
const round = (n: number) => Math.round(n * 1000) / 1000;
const styleWith = (el: Tree, css: string) => setAttr(el, 'style', `${attr(el, 'style') ? `${attr(el, 'style')!.replace(/;?\s*$/, '; ')}` : ''}${css}`);
const classes = (el: Tree) => (attr(el, 'class') ?? '').split(/\s+/);

/** A sector's start (screen degrees clockwise from 12 o'clock), its sweep, and the way it turns, from its outer arc. */
function sectorAngles(el: Tree): { start: number; width: number; dir: 1 | -1; cx: number; cy: number } | undefined {
	const cx = num(attr(el, 'cx'));
	const cy = num(attr(el, 'cy'));
	if (Number.isNaN(cx) || Number.isNaN(cy)) return undefined;
	const tokens = (attr(el, 'd') ?? '').match(/[MLAZ]|-?[\d.]+(?:e-?\d+)?/gi) ?? [];
	let at: [number, number] = [cx, cy];
	let outer: { r: number; large: boolean; sweep: boolean; from: [number, number]; to: [number, number] } | undefined;
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i]!.toUpperCase();
		if (t === 'M' || t === 'L') at = [Number(tokens[++i]), Number(tokens[++i])];
		else if (t === 'A') {
			const [r, , , large, sweep, x, y] = tokens.slice(i + 1, i + 8).map(Number) as number[];
			const to: [number, number] = [x!, y!];
			if (!outer || r! > outer.r) outer = { r: r!, large: large === 1, sweep: sweep === 1, from: at, to };
			at = to;
			i += 7;
		}
	}
	if (!outer) return undefined;
	const screen = ([x, y]: [number, number]) => ((Math.atan2(x - cx, -(y - cy)) * 180) / Math.PI + 360) % 360;
	const start = screen(outer.from);
	const end = screen(outer.to);
	const dir = outer.sweep ? 1 : -1;
	let width = ((dir === 1 ? end - start : start - end) + 360) % 360;
	if (outer.large && width < 180) width = 360 - width;
	if (width < 0.01 && outer.large) width = 360;
	return { start, width, dir, cx, cy };
}

/**
 * recharts' entry animation as CSS on the chart's own nodes: the values each one animates from, as custom properties
 * the shared stylesheet (MOTION_CSS) reads. Areas wipe in, bars grow from the axis, lines draw, radars grow from the
 * centre, pie and radial sectors sweep open; labels and dots appear when it ends.
 */
export function motion(svg: Tree, view: readonly [number, number, number, number]): void {
	const els = [...walk(svg)];
	const has = (name: string) => els.some((e) => classes(e).includes(name));
	// recharts shows labels once its marks finish: 400 ms for bars, 1.5 s for the rest, after a pie's 400 ms delay.
	const after = has('recharts-pie') ? 1900 : has('recharts-area') || has('recharts-line') || has('recharts-radar') || has('recharts-radial-bar-sector') ? 1500 : has('recharts-bar-rectangles') ? 400 : 0;
	if (after) styleWith(svg, `--mm-after: ${after}ms`);
	const bars = els.filter((e) => classes(e).includes('recharts-rectangle') && e.tagName === 'path');
	if (bars.length) {
		const mode = (values: number[]) => {
			const counts = new Map<number, number>();
			for (const v of values.filter((x) => !Number.isNaN(x))) counts.set(round(v), (counts.get(round(v)) ?? 0) + 1);
			return [...counts].sort((a, b) => b[1] - a[1])[0] ?? [NaN, 0];
		};
		const base = mode(bars.map((b) => num(attr(b, 'y')) + num(attr(b, 'height'))));
		const side = mode(bars.map((b) => num(attr(b, 'x'))));
		const vertical = side[1] > base[1];
		for (const g of els.filter((e) => classes(e).includes('recharts-bar-rectangles'))) styleWith(g, vertical ? `--mm-o: ${side[0]}px 0px; --mm-s: scaleX(0)` : `--mm-o: 0px ${base[0]}px; --mm-s: scaleY(0)`);
	}
	// A line draws over its own length, which recharts measures in the browser: pathLength makes it 1.
	for (const curve of els.filter((e) => classes(e).includes('recharts-line-curve'))) setAttr(curve, 'pathLength', '1');
	for (const radar of els.filter((e) => classes(e).includes('recharts-radar-polygon'))) styleWith(radar, `--mm-c: ${round(view[0] + view[2] / 2)}px ${round(view[1] + view[3] / 2)}px`);
	const sweep = (sectors: readonly Tree[], cumulative: boolean) => {
		const angles = sectors.map(sectorAngles);
		const first = angles.find(Boolean);
		if (!first) return;
		sectors.forEach((sector, i) => {
			const a = angles[i];
			if (!a) return;
			const offset = cumulative ? ((first.dir === 1 ? a.start - first.start : first.start - a.start) + 360) % 360 : 0;
			styleWith(sector, `--mm-c: ${a.cx}px ${a.cy}px; --mm-a: ${round(a.start)}; --mm-w: ${round(a.width)}; --mm-k: ${a.dir === 1 ? 0 : 1}; --mm-o: ${round(first.dir * offset)}`);
		});
	};
	for (const pie of els.filter((e) => classes(e).includes('recharts-pie'))) sweep([...walk(pie)].filter((e) => e.tagName === 'path' && classes(e).includes('recharts-sector')), true);
	sweep(
		els.filter((e) => classes(e).includes('recharts-radial-bar-sector')),
		false,
	);
}

/** The stylesheet the animated charts share, cached once for every page and frame that shows one. */
export const MOTION_CSS = `@property --mm-t { syntax: '<number>'; inherits: false; initial-value: 1; }
@keyframes mm-wipe { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
@keyframes mm-grow { from { transform: var(--mm-s); } to { transform: none; } }
@keyframes mm-draw { from { stroke-dasharray: 0 1; } to { stroke-dasharray: 1 0; } }
@keyframes mm-scale { from { transform: scale(0); } to { transform: none; } }
@keyframes mm-sweep { from { --mm-t: 0; } to { --mm-t: 1; } }
@keyframes mm-after { from { opacity: 0; } to { opacity: 0; } }
@media (prefers-reduced-motion: no-preference) {
[data-mm-chart] .recharts-area { animation: mm-wipe 1500ms ease backwards; }
[data-mm-chart] .recharts-bar-rectangles { transform-box: view-box; transform-origin: var(--mm-o); animation: mm-grow 400ms ease backwards; }
[data-mm-chart] .recharts-line-curve { animation: mm-draw 1500ms ease backwards; }
[data-mm-chart] .recharts-radar-polygon { transform-box: view-box; transform-origin: var(--mm-c); animation: mm-scale 1500ms ease backwards; }
[data-mm-chart] .recharts-label-list, [data-mm-chart] .recharts-pie-labels { animation: mm-after var(--mm-after, 0ms) backwards; }
[data-mm-chart] .recharts-pie .recharts-sector, [data-mm-chart] .recharts-radial-bar-sector {
	transform-box: view-box; transform-origin: var(--mm-c); transform: rotate(calc(-1deg * var(--mm-o, 0) * (1 - var(--mm-t))));
	mask-image: conic-gradient(from calc((var(--mm-a) - var(--mm-k) * var(--mm-t) * var(--mm-w)) * 1deg) at var(--mm-c), #000 calc((var(--mm-t) * var(--mm-w) + max(0, var(--mm-t) - 0.99999) * 36000000) * 1deg), transparent 0);
	mask-origin: view-box; mask-clip: no-clip; mask-repeat: no-repeat;
}
[data-mm-chart] .recharts-pie .recharts-sector { animation: mm-sweep 1500ms ease 400ms backwards; }
[data-mm-chart] .recharts-radial-bar-sector { animation: mm-sweep 1500ms ease backwards; }
[data-mm-chart][data-mm-moved] * { animation: none !important; }
}
`;


/** Container widths in 40 px steps from 280 px: each SVG a chart has is shown in the steps nearest the width it was drawn at. */
const BUCKETS = 34;
const bucketRange = (b: number): [number, number] => [b === 0 ? 0 : 280 + 40 * (b - 1), b === BUCKETS - 1 ? Infinity : 280 + 40 * b];

/** Hides each SVG outside the container widths it was drawn for (the chart's container is an inline-size container). */
export const WIDTH_CSS = Array.from({ length: BUCKETS }, (_, b) => {
	const [lo, hi] = bucketRange(b);
	const query = [lo > 0 ? `(min-width: ${lo}px)` : '', Number.isFinite(hi) ? `(max-width: ${hi - 0.02}px)` : ''].filter(Boolean).join(' and ');
	return `@container ${query} { [data-mm-b]:not([data-mm-b~="${b}"]) { display: none !important; } }`;
}).join('\n');

/** The CSS every chart page appends to its own stylesheet: the entry animation and the widths. */
export const CHART_CSS = `${MOTION_CSS}${WIDTH_CSS}\n`;

const STATE_MARKS = ['aria-checked', 'aria-pressed', 'aria-selected', 'data-state', 'data-active'];
const ON = new Set(['true', 'on', 'active', 'checked', 'open']);

/**
 * The pressed control the card shows chosen at rest (a toggle group's checked item) and the attributes that say so,
 * each with its value on that control and on every other: the rest's drawing is its own, or the one it shows at rest.
 */
function checkedAtRest(pressed: ReadonlyMap<Tree, number>): { el: Tree; values: Record<string, [string, string]> } | undefined {
	const els = [...pressed.keys()];
	if (els.length < 2) return undefined;
	const marks = STATE_MARKS.filter((name) => els.every((el) => attr(el, name) !== undefined) && new Set(els.map((el) => attr(el, name))).size === 2);
	const alone = (el: Tree) => marks.every((name) => els.every((o) => o === el || (attr(o, name) !== attr(el, name) && attr(o, name) === attr(els.find((x) => x !== el)!, name))));
	const candidates = els.filter(alone);
	const el = candidates.find((c) => pressed.get(c) === 0) ?? (candidates.length === 1 ? candidates[0] : candidates.find((c) => marks.every((name) => ON.has(attr(c, name)!))));
	if (!marks.length || !el) return undefined;
	const other = els.find((x) => x !== el)!;
	return { el, values: Object.fromEntries(marks.map((name) => [name, [attr(el, name)!, attr(other, name)!]])) };
}

/** Where `value` names an element by url(#id): each id's start and end. */
function urlRefs(value: string): { start: number; end: number }[] {
	const out: { start: number; end: number }[] = [];
	for (let at = value.indexOf('url('); at >= 0; at = value.indexOf('url(', at + 4)) {
		let start = at + 4;
		while (value[start] === ' ' || value[start] === '"' || value[start] === "'") start++;
		if (value[start] !== '#') continue;
		start++;
		let end = start;
		while (end < value.length && !'"\') '.includes(value[end]!)) end++;
		if (end > start) out.push({ start, end });
	}
	return out;
}

/**
 * A drawing's ids its own url(#id) and href="#id" name, made its own by `suffix` with the references renamed alike, as
 * each instance of the old chart had them; an id nothing references so (a series the part finds by it) stays.
 */
export function ownIds(svg: Tree, suffix: string): void {
	const els = [...walk(svg)];
	const ids = new Set(els.map((el) => attr(el, 'id')).filter((id): id is string => id !== undefined));
	const named = new Set<string>();
	for (const el of els)
		for (const a of el.attrs) {
			if (a.name === 'href' && a.value.startsWith('#')) named.add(a.value.slice(1));
			for (const r of urlRefs(a.value)) named.add(a.value.slice(r.start, r.end));
		}
	const renamed = new Map([...named].filter((id) => ids.has(id)).map((id) => [id, `${id}-${suffix}`]));
	if (!renamed.size) return;
	for (const el of els)
		for (const a of el.attrs) {
			if (a.name === 'id' && !a.prefix) a.value = renamed.get(a.value) ?? a.value;
			else if (a.name === 'href' && a.value.startsWith('#')) a.value = `#${renamed.get(a.value.slice(1)) ?? a.value.slice(1)}`;
			else for (const r of urlRefs(a.value).reverse()) a.value = `${a.value.slice(0, r.start)}${renamed.get(a.value.slice(r.start, r.end)) ?? a.value.slice(r.start, r.end)}${a.value.slice(r.end)}`;
		}
}

const labelOf = (d: ChartDriver) => d.label ?? d.sig.split('|')[2] ?? '';

/**
 * recharts charts on Markless state: the active point's index in a state() per chart, set by the recharts part from
 * where the pointer is (or the arrow keys); the tooltip, the nodes recharts adds to the SVG and the attributes it
 * changes are one template each over a table of the old page's values per point. Each width the old site shows the
 * chart at has the SVG the old page drew there, shown by a container query; a card whose controls change the chart
 * has a state() for which SVG it shows, set by those controls. The part places the tooltip as recharts does; the
 * shared stylesheet plays recharts' entry animation.
 */
export class ChartPlan {
	private readonly bindings = new Map<Tree, Binding>();
	private readonly shown = new Set<Tree>();
	private n = 0;
	/** The recorded charts `add` could not place, each with why; the caller takes them per page. */
	readonly unplaced: string[] = [];

	bind(el: Tree): Binding | undefined {
		return this.bindings.get(el);
	}

	add(root: Tree, charts: readonly ChartFacts[], locate: (sig: string, nth: number) => Tree | undefined, emit: (html: string) => string): number {
		let placed = 0;
		// The chart's place among the page's charts finds it where its signature's count is thrown off by markup the page lost or gained.
		const scope = (root.parentNode as Tree | null) ?? root;
		const wrappers = [...walk(scope)].filter((e) => classes(e).includes('recharts-wrapper'));
		const text = (el: Tree) => textContent(el).trim().replace(/\s+/g, ' ').slice(0, 60);
		for (const chart of charts) {
			const at = wrappers[chart.index];
			const wrapper = at && text(at) === chart.sig.split('|').slice(2).join('|') ? at : locate(chart.sig, chart.nth);
			const named = `chart ${chart.index + 1} (${JSON.stringify(chart.sig.split('|').slice(2).join('|'))})`;
			if (!wrapper || this.bindings.has(wrapper)) {
				this.unplaced.push(`${named}: ${wrapper ? 'its element is another recorded chart\'s' : 'no element of the settled document has its text'}`);
				continue;
			}
			const kids = childrenOf(wrapper).filter(isElement);
			const svg = kids.find((e) => e.tagName === 'svg');
			const tip = kids.find((e) => classes(e).includes('recharts-tooltip-wrapper'));
			const legend = kids.find((e) => classes(e).includes('recharts-legend-wrapper'));
			if (!svg) {
				this.unplaced.push(`${named}: its element holds no SVG`);
				continue;
			}
			const name = `chart${this.n++}`;
			const v = `${name}v`;
			const many = chart.variants.length > 1;
			// recharts' defaultIndex: the point whose tooltip the old page shows at rest is the one the chart starts on.
			const resting = tip && elementChildren(tip).length ? inner(tip) : undefined;
			const start = resting === undefined ? -1 : (chart.variants[0]?.states ?? []).findIndex((s) => inner(parseFragment(s.tooltip) as unknown as Tree) === resting);
			const declare = [`let ${name} = state(${start});`, ...(many ? [`let ${v} = state(0);`] : [])];
			const entries: ChartWidth[] = [{ viewport: 0, width: chart.width, height: chart.height, view: chart.view, variants: chart.variants, drivers: chart.drivers }, ...chart.widths];
			const spares = spareCounts(entries.flatMap((entry) => entry.variants.map((v) => parsedSvg(v.svg ?? ''))));
			// Every drawing is in the page at once, the ones not shown hidden: a url(#id) must not reach a hidden one's.
			const copies = many || entries.length > 1;
			// Each width's variants by the reference's: the rest is 0, a control's state is the one the same control (by its text) shows.
			const refOf = (entry: ChartWidth, j: number): number => {
				if (entry === entries[0]) return j;
				for (const driver of entry.drivers.filter((d) => d.variant === j)) {
					const k = chart.drivers.find((d) => labelOf(d) === labelOf(driver))?.variant;
					if (k !== undefined) return k;
				}
				return j === 0 ? 0 : -1;
			};
			const buckets = new Map<string, number[]>();
			const tooltips: string[] = [];
			const svgs: string[] = [];
			chart.variants.forEach((reference, k) => {
				const shown = entries.map((entry) => ({ entry, j: entry.variants.findIndex((_, j) => refOf(entry, j) === k) })).filter((x) => x.j >= 0);
				const tallest = shown.reduce((a, b) => (b.entry.view[3] > a.entry.view[3] ? b : a), shown[0]!);
				const grid = gridOf(parsedSvg(tallest.entry.variants[tallest.j]!.svg ?? ''), tallest.entry.view, tallest.entry.variants[tallest.j]!.model);
				for (let b = 0; b < BUCKETS; b++) {
					const [lo, hi] = bucketRange(b);
					const mid = Number.isFinite(hi) ? (lo + hi) / 2 : lo + 20;
					const near = shown.reduce((best, x) => (Math.abs(x.entry.width - mid) < Math.abs(best.entry.width - mid) ? x : best));
					const key = `${entries.indexOf(near.entry)}/${k}`;
					(buckets.get(key) ?? buckets.set(key, []).get(key)!).push(b);
				}
				const on = many ? `${v} === ${k} && ` : '';
				const arms = (htmls: readonly string[], table: string, inSvg = false): { markup: string; declare: string[] } => {
					const t = template(htmls, `${table}[${name}]`, inSvg);
					if (t) return { markup: `@if (${on}${name} >= 0) { <>${t.markup}</> }`, declare: [`const ${table} = ${JSON.stringify(t.rows)};`] };
					return { markup: htmls.map((h, st) => (h ? `@if (${on}${name} === ${st}) { <>${inSvg ? emitChildren(svgTree(h) as never) : emit(h)}</> }` : '')).join(''), declare: [] };
				};
				if (tip && reference.states.length) {
					const t = arms(reference.states.map((st) => st.tooltip), `${name}${many ? `v${k}` : ''}t`);
					declare.push(...t.declare);
					tooltips.push(t.markup);
				}
				for (const { entry, j } of shown) {
					const e = entries.indexOf(entry);
					const own = buckets.get(`${e}/${k}`);
					if (!own?.length) continue;
					const variant = e === 0 ? reference : align(entry.variants[j]!, reference);
					const tree: Tree | undefined = e === 0 && k === 0 ? svg : parsedSvg(entry.variants[j]!.svg ?? '');
					if (!tree) continue;
					if (tree === svg) copyGeometry(parsedSvg(reference.svg ?? ''), tree);
					const prefix = `${name}w${e}v${k}`;
					const local = new Map<Tree, Binding>();
					this.states(tree, variant, prefix, name, on, arms, local, declare);
					spare(tree, spares);
					motion(tree, entry.view);
					const style = attr(tree, 'style');
					const extra = [`data-mm-b="${own.join(' ')}"`, `data-mm-facts={${lit(JSON.stringify({ ...this.factsOf(entry, variant, tree), ...(grid ? { gy: grid } : {}), ...(k === 0 && start >= 0 ? { r: start } : {}) }))}}`];
					const hide = `${v} === ${k} ? ${lit(style ?? '')} : ${lit(`${style ? `${style.replace(/;?\s*$/, ';')} ` : ''}display: none;`)}`;
					if (many && style === undefined) extra.unshift(`style={${hide}}`);
					const rootBinding: Binding = { ...local.get(tree), extra: [...(local.get(tree)?.extra ?? []), ...extra], ...(many && style !== undefined ? { expressions: { ...local.get(tree)?.expressions, style: hide } } : {}) };
					local.set(tree, rootBinding);
					if (copies) ownIds(tree, prefix);
					const declarations: string[] = [];
					svgs.push(emitElement(tree, { bind: (el) => local.get(el), declarations }));
					declare.push(...declarations);
				}
			});
			this.bindings.set(svg, { declare, replace: svgs.length > 1 ? `<>${svgs.join('')}</>` : svgs.join('') });
			if (legend) {
				const legends = entries.flatMap((entry, e) => entry.variants.map((variant, j) => ({ e, k: refOf(entry, j), html: variant.legend }))).filter((x) => x.k >= 0 && x.html && buckets.get(`${x.e}/${x.k}`)?.length);
				const markup = legends.map((x) => this.legendMarkup(x.html!, buckets.get(`${x.e}/${x.k}`)!, many ? `${v} === ${x.k}` : undefined));
				if (legends.length) this.bindings.set(legend, { declare, replace: markup.length > 1 ? `<>${markup.join('')}</>` : markup.join('') });
			}
			// The chart fills its container, which its SVGs are scaled to and which picks among them by width.
			const fluid = (el: Tree, css: string) => setAttr(el, 'style', css);
			const parent = wrapper.parentNode as Tree;
			if (isElement(parent) && /width:\s*0/.test(attr(parent, 'style') ?? '')) fluid(parent, 'width:100%;height:100%;container-type:inline-size');
			if (attr(wrapper, 'style')) fluid(wrapper, attr(wrapper, 'style')!.replace(/width:\s*[\d.]+px/, 'width: 100%').replace(/height:\s*[\d.]+px/, 'height: 100%'));
			for (const name of ['width', 'height']) wrapper.attrs = wrapper.attrs.filter((a) => a.name !== name);
			const extra = ['data-mm-chart="1"', `onMmchart={(event) => (${name} = (event as CustomEvent<number>).detail)}`, 'onVisible={() => mount("data-mm-chart")}'];
			// The choice the old page's card makes for itself on narrow pages, which the part makes on load as it did.
			if (many && chart.start?.below && chart.start.label) extra.push(`data-mm-start={${lit(JSON.stringify({ w: chart.start.below, l: chart.start.label }))}}`);
			this.bindings.set(wrapper, { declare, extra });
			if (tip && tooltips.length) this.bindings.set(tip, { declare, children: tooltips.join('') });
			if (many) this.drive(chart, wrapper, name, v, locate, declare);
			placed++;
		}
		return placed;
	}

	/** The bindings that draw a variant's states into its SVG: the nodes each point adds and the attributes it changes. */
	private states(own: Tree, variant: ChartVariant, prefix: string, name: string, on: string, arms: (htmls: readonly string[], table: string, inSvg?: boolean) => { markup: string; declare: string[] }, local: Map<Tree, Binding>, declare: string[]): void {
		if ([...walk(own)].length - 1 !== variant.elements) return;
		let p = 0;
		for (const [at, point] of Object.entries(variant.points)) {
			let parent: Tree | undefined = own;
			for (const index of point.path) parent = parent && childrenOf(parent).filter(isElement)[index];
			if (!parent) continue;
			const a = arms(variant.states.map((s) => s.added.filter((x) => x.at === at).map((x) => x.html).join('')), `${prefix}a${p++}`, true);
			declare.push(...a.declare);
			const before = point.before >= 0 ? (childrenOf(parent).filter(isElement)[point.before] ?? null) : null;
			const prev = local.get(parent);
			local.set(parent, { ...prev, inserts: [...(prev?.inserts ?? []), { before, markup: a.markup }] });
		}
		const changes = new Map<string, { path: readonly number[]; attr: string }>();
		for (const s of variant.states) for (const c of s.changed) changes.set(`${c.path.join('.')}|${c.attr}`, c);
		let c = 0;
		for (const change of changes.values()) {
			let el: Tree | undefined = own;
			for (const index of change.path) el = el && childrenOf(el).filter(isElement)[index];
			if (!el || el === own) continue;
			const atRest = attr(el, change.attr);
			const values = variant.states.map((s) => {
				const hit = s.changed.find((x) => x.attr === change.attr && x.path.join('.') === change.path.join('.'));
				return hit ? hit.value : (atRest ?? null);
			});
			const table = `${prefix}c${c++}`;
			declare.push(`const ${table} = ${JSON.stringify(values)};`);
			const prev = local.get(el);
			const expression = `${on}${name} >= 0 ? (${table}[${name}] ?? undefined) : ${atRest === undefined ? 'undefined' : lit(atRest)}`;
			// An attribute the point adds is written after the copied ones; one it changes, in place of the copy.
			local.set(el, atRest === undefined ? { ...prev, extra: [...(prev?.extra ?? []), `${change.attr}={${expression}}`] } : { ...prev, expressions: { ...prev?.expressions, [change.attr]: expression } });
		}
	}

	private legendMarkup(html: string, buckets: readonly number[], when: string | undefined): string {
		const tree = childrenOf(parseFragment(html) as unknown as Tree).find(isElement);
		if (!tree) return '';
		const style = attr(tree, 'style');
		const extra = [`data-mm-b="${buckets.join(' ')}"`];
		const hide = when && `${when} ? ${lit(style ?? '')} : ${lit(`${style ? `${style.replace(/;?\s*$/, ';')} ` : ''}display: none;`)}`;
		if (hide && style === undefined) extra.unshift(`style={${hide}}`);
		const binding: Binding = { extra, ...(hide && style !== undefined ? { expressions: { style: hide } } : {}) };
		return emitElement(tree, { bind: (el) => (el === tree ? binding : undefined) });
	}

	/** The facts the part reads, compact: the view box, how the pointer picks a state, and where the tooltip goes. */
	private factsOf(entry: ChartWidth, variant: ChartVariant, tree?: Tree): Record<string, unknown> {
		// A polar chart's tooltip is at the pointer's radius on the point's axis (a radar) or at the point's ring on the pointer's angle (radial bars).
		const polar = variant.mode === 'a' || variant.mode === 'r';
		return {
			w: entry.width,
			h: entry.height,
			v: entry.view,
			m: variant.mode,
			...(variant.center ? { c: variant.center } : {}),
			g: exactSegments(variant, entry.view) ?? variant.segments.map((s) => s.map(round)),
			...(variant.span ? { sp: variant.span.map(round) } : {}),
			p: variant.states.map((s, k) => {
				// recharts fixes the tooltip on the point's axis and follows the pointer on the other (both for a pie's sector, neither for a polar axis); the keys' reading is the settled one.
				const key = variant.keys?.find((e) => e[0] === k);
				const x = key?.[1] ?? s.x;
				const y = key?.[2] ?? s.y;
				return polar ? [null, null] : variant.mode === 'x' ? [x, null] : variant.mode === 'y' ? [null, y] : [x, y];
			}),
			...(polar ? { q: variant.states.map((_, k) => round(snap(variant, axisOf(variant, k), tree))) } : {}),
			...(variant.keys ? { k: variant.keys } : {}),
			...(variant.model?.axes.some((a) => a) ? { a: variant.model.axes } : {}),
			...(variant.model?.bars ? { b: variant.model.bars } : {}),
			...(variant.model?.layout ? { l: variant.model.layout } : {}),
			...(variant.model?.polar ? { pl: variant.model.polar } : {}),
		};
	}

	/** Whether the chart shows the choice in this select trigger's value, in place of the select's own state. */
	showsValue(trigger: Tree): boolean {
		return this.shown.has(trigger);
	}

	/**
	 * A select whose options are the choices the card's buttons make too (dashboard-01's range): its value shows the
	 * option of the drawing shown, the rest's its text at rest; a select choosing other things keeps its own state.
	 */
	private showValue(controls: readonly { d: ChartDriver; el: Tree }[], chosen: Readonly<Record<string, number>>, pressed: readonly number[], name: string, v: string, declare: string[]): void {
		for (const trigger of new Set(controls.filter((c) => c.d.kind === 'choose' && !c.d.lang).map((c) => c.el))) {
			const value = [...walk(trigger)].find((el) => el !== trigger && attr(el, 'data-slot') === 'select-value');
			if (!value) continue;
			const rest = textContent(value).trim();
			const labelOf = (k: number) => (k === 0 ? rest : Object.keys(chosen).find((label) => chosen[label] === k));
			if ([...pressed, ...Object.values(chosen)].some((k) => labelOf(k) === undefined)) continue;
			const table = `${name}s`;
			const count = Math.max(0, ...pressed, ...Object.values(chosen)) + 1;
			declare.push(`const ${table} = ${JSON.stringify(Array.from({ length: count }, (_, k) => labelOf(k) ?? rest))};`);
			this.bindings.set(value, { ...this.bindings.get(value), children: `{${table}[${v}]}` });
			this.shown.add(trigger);
		}
	}

	/** The card's controls set which SVG the chart shows: a press by the control, a choice by the option's text. */
	private drive(chart: ChartFacts, wrapper: Tree, name: string, v: string, locate: (sig: string, nth: number) => Tree | undefined, declare: string[]): void {
		// The RTL preview's language selector: the preview's language (data-lang, set by the site's RTL part) picks the
		// drawing, through an `mmlang` event the chart part sends when it changes.
		const langs: Record<string, number> = {};
		for (const d of chart.drivers) if (d.lang) langs[d.lang] = d.variant;
		if (Object.keys(langs).length) {
			const own = this.bindings.get(wrapper);
			const table = `${name}l`;
			this.bindings.set(wrapper, { ...own, declare: [...(own?.declare ?? []), `const ${table}: Record<string, number> = ${JSON.stringify(langs)};`], extra: [...(own?.extra ?? []), 'data-mm-lang=""', `onMmlang={(event) => { const k = ${table}[(event as CustomEvent<string>).detail]; if (k !== undefined && ${v} !== k) { ${v} = k; ${name} = -1; } }}`] });
			// The pointer or focus coming to the preview (its language selector) fetches the update animation.
			let preview: Tree | undefined = wrapper;
			while (preview && !(isElement(preview) && attr(preview, 'data-slot') === 'component-preview')) preview = preview.parentNode as Tree | undefined;
			const at = preview && isElement(preview) ? preview : wrapper;
			const was = this.bindings.get(at);
			this.bindings.set(at, { ...was, extra: [...(was?.extra ?? []), 'data-mm-morph=""'] });
			return;
		}
		const controls = chart.drivers.map((d) => ({ d, el: locate(d.sig, d.nth) })).filter((x): x is { d: ChartDriver; el: Tree } => x.el !== undefined);
		const chosen: Record<string, number> = {};
		for (const d of [chart.drivers, ...chart.widths.map((w) => w.drivers)].flat()) {
			if (d.kind !== 'choose' || d.label === undefined) continue;
			const k = chart.drivers.find((r) => labelOf(r) === d.label)?.variant;
			if (k !== undefined) chosen[d.label] = k;
		}
		let card: Tree | undefined = wrapper;
		const within = (outer: Tree, el: Tree) => [...walk(outer)].includes(el);
		while (card && !controls.every((c) => within(card!, c.el))) card = card.parentNode as Tree | undefined;
		if (!card || !isElement(card)) return;
		const pressed = new Map<Tree, number>();
		for (const { d, el } of controls) if (d.kind === 'press') pressed.set(el, d.variant);
		const marked = checkedAtRest(pressed);
		for (const [el, k] of pressed) {
			const when = el === marked?.el && k !== 0 ? `${v} === ${k} || ${v} === 0` : `${v} === ${k}`;
			const expressions: Record<string, string> = {};
			for (const [name, [on, off]] of Object.entries(marked?.values ?? {})) expressions[name] = `${when} ? ${lit(on)} : ${lit(off)}`;
			if (!expressions['data-active'] && controls.find((c) => c.el === el)?.d.active) expressions['data-active'] = `${v} === ${k} ? "true" : "false"`;
			this.bindings.set(el, { extra: [`data-mm-variant="${k}"`], ...(Object.keys(expressions).length ? { expressions } : {}) });
		}
		this.showValue(controls, chosen, [...pressed.values()], name, v, declare);
		// The pointer or focus coming to the card fetches the update animation before a control is used.
		const extra: string[] = ['data-mm-morph=""'];
		if (pressed.size) extra.push(`onClick={(event) => { const k = (event.target as Element).closest('[data-mm-variant]')?.getAttribute('data-mm-variant'); if (k != null && ${v} !== Number(k)) { ${v} = Number(k); ${name} = -1; } }}`);
		if (Object.keys(chosen).length) {
			declare.push(`const ${name}o: Record<string, number> = ${JSON.stringify(chosen)};`);
			extra.push(`onMmchoose={(event) => { const k = ${name}o[(event as CustomEvent<string>).detail]; if (k !== undefined && ${v} !== k) { ${v} = k; ${name} = -1; } }}`);
		}
		const prev = this.bindings.get(card);
		this.bindings.set(card, { ...prev, declare: [...(prev?.declare ?? []), ...declare], extra: [...(prev?.extra ?? []), ...extra] });
	}
}

/** The angle (a radar) or radius (radial bars) of a state's axis: the middle of the range it answers, across 0° for an angle. */
function axisOf(variant: ChartVariant, state: number): number {
	const own = variant.segments.filter((g) => g[2] === state);
	if (!own.length) return 0;
	if (variant.mode === 'a' && own.some((g) => g[0] <= 1) && own.some((g) => g[1] >= 359)) {
		const unwrapped = own.map((g) => (g[0] <= 1 ? [g[0] + 360, g[1] + 360] : [g[0], g[1]]));
		const lo = Math.min(...unwrapped.map((g) => g[0]!));
		const hi = Math.max(...unwrapped.map((g) => g[1]!));
		return ((lo + hi) / 2) % 360;
	}
	return (Math.min(...own.map((g) => g[0])) + Math.max(...own.map((g) => g[1]))) / 2;
}

/**
 * A polar axis as recharts drew it rather than as the sweep's 1 px or 1° steps met it: a radar's angles are 90° less
 * whole shares of the circle, a radial bar's ring is the middle of its sector's radii.
 */
function snap(variant: ChartVariant, value: number, tree: Tree | undefined): number {
	if (variant.mode === 'a') {
		const step = 360 / new Set(variant.segments.map((g) => g[2])).size;
		const k = Math.round((90 - value) / step);
		const exact = (((90 - k * step) % 360) + 360) % 360;
		return Math.abs(((exact - value + 540) % 360) - 180) < 2 ? exact : value;
	}
	if (variant.mode === 'r' && tree) {
		const rings = [...walk(tree)].filter((e) => classes(e).includes('recharts-radial-bar-sector')).map((e) => {
			const all = [...(attr(e, 'd') ?? '').matchAll(/A\s*(-?[\d.]+)/gi)].map((m) => Number(m[1]));
			// A rounded sector's corner arcs are small; its ring is between its outer and inner arcs.
			const radii = all.filter((r) => r > Math.max(...all) * 0.25);
			return radii.length ? (Math.max(...radii) + (radii.length > 1 ? Math.min(...radii) : 0)) / 2 : NaN;
		});
		const near = rings.filter((r) => !Number.isNaN(r)).sort((a, b) => Math.abs(a - value) - Math.abs(b - value))[0];
		return near !== undefined && Math.abs(near - value) < 3 ? near : value;
	}
	return value;
}

// The groups whose children the part shows and hides for a width or a time zone the capture did not see: an axis'
// tick labels and tick lines, and a horizontal grid's lines. Markless owns the page's nodes, so the part never adds
// one; each drawing carries as many as the chart's busiest drawing shows, and three more.
const SPARED: readonly (readonly [string, (el: Tree) => boolean])[] = [
	['recharts-xAxis-tick-labels', (el) => classes(el).includes('recharts-cartesian-axis-tick-label')],
	['recharts-yAxis-tick-labels', (el) => classes(el).includes('recharts-cartesian-axis-tick-label')],
	['recharts-xAxis-tick-lines', (el) => classes(el).includes('recharts-cartesian-axis-tick')],
	['recharts-yAxis-tick-lines', (el) => classes(el).includes('recharts-cartesian-axis-tick')],
	['recharts-cartesian-grid-horizontal', (el) => el.tagName === 'line'],
];
const SPARE = 3;

const sparedGroups = (svg: Tree): Map<string, Tree[]> => {
	const out = new Map<string, Tree[]>();
	for (const el of walk(svg))
		for (const [cls] of SPARED)
			if (classes(el).includes(cls)) {
				const list = out.get(cls) ?? out.set(cls, []).get(cls)!;
				list.push(el);
			}
	return out;
};

/** The most children each spared group (by its class and place) has in any of the chart's drawings, plus the spares. */
export function spareCounts(svgs: readonly (Tree | undefined)[]): Map<string, number> {
	const most = new Map<string, number>();
	for (const svg of svgs) {
		if (!svg) continue;
		for (const [cls, groups] of sparedGroups(svg)) {
			const counts = SPARED.find(([c]) => c === cls)![1];
			groups.forEach((g, i) => {
				const key = `${cls}#${i}`;
				most.set(key, Math.max(most.get(key) ?? 0, elementChildren(g).filter(counts).length));
			});
		}
	}
	for (const [key, n] of most) most.set(key, n + SPARE);
	return most;
}

/** Fills each spared group up to its count with hidden copies of its first child. */
export function spare(svg: Tree, counts: ReadonlyMap<string, number>): void {
	for (const [cls, groups] of sparedGroups(svg)) {
		const counts_ = SPARED.find(([c]) => c === cls)![1];
		groups.forEach((g, i) => {
			const kids = elementChildren(g).filter(counts_);
			const first = kids[0];
			if (!first) return;
			for (let n = kids.length; n < (counts.get(`${cls}#${i}`) ?? 0); n++) {
				const copy = elementChildren(svgTree(outer(first)))[0]!;
				setAttr(copy, 'display', 'none');
				// Chromium's innerText reads SVG text under a display="none" group: the text is hidden itself.
				for (const text of walk(copy)) if (text.tagName === 'text') setAttr(text, 'display', 'none');
				copy.parentNode = g;
				childrenOf(g).push(copy);
			}
		});
	}
}

/**
 * Where a horizontal grid could draw its lines, as fractions of the plot's height from its bottom, read off the
 * tallest drawing (where recharts' getTicks keeps them all): a chart without a drawn number axis has no other record of
 * its nice ticks, and a shorter drawing keeps fewer lines.
 */
export function gridOf(svg: Tree | undefined, view: readonly [number, number, number, number], model: ChartModel | undefined): number[] | undefined {
	if (!svg || (model?.layout ?? 'horizontal') !== 'horizontal' || model?.axes.some((a) => a?.num && a.t === 'yAxis')) return undefined;
	const group = [...walk(svg)].find((e) => classes(e).includes('recharts-cartesian-grid-horizontal'));
	if (!group) return undefined;
	const bottom = view[1] + view[3];
	const lines = [...walk(group)].filter((e) => e.tagName === 'line').map((l) => num(attr(l, 'y1')));
	return lines.length && view[3] > 0 ? lines.map((y) => (bottom - y) / view[3]) : undefined;
}

/**
 * The tooltip's hit ranges along a category axis as recharts' calculateActiveTickIndex draws them: halfway between
 * neighbouring categories' tick coordinates (as recharts adds and halves them, so a pointer on a boundary picks what
 * recharts picks), the first and last to the plot's edges. The sweep read each category's state; its boundaries are
 * only as fine as its steps.
 */
export function exactSegments(variant: ChartVariant, view: readonly [number, number, number, number]): [number, number, number][] | undefined {
	const layout = variant.model?.layout ?? 'horizontal';
	if (variant.mode !== (layout === 'horizontal' ? 'x' : 'y')) return undefined;
	const axis = variant.model?.axes.find((a) => a && !a.num && a.t === (layout === 'horizontal' ? 'xAxis' : 'yAxis'));
	if (!axis || !variant.segments.length) return undefined;
	const [start, length] = layout === 'horizontal' ? [view[0], view[2]] : [view[1], view[3]];
	// recharts searches the ticks sorted by coordinate (a reversed axis runs right to left).
	const c = [...axis.c].sort((a, b) => a - b);
	const out: [number, number, number][] = [];
	for (let i = 0; i < c.length; i++) {
		const state = variant.segments.find(([a, b]) => c[i]! >= Math.min(a, b) && c[i]! <= Math.max(a, b))?.[2];
		if (state === undefined) return undefined;
		out.push([i === 0 ? start : (c[i]! + c[i - 1]!) / 2, i === c.length - 1 ? start + length : (c[i]! + c[i + 1]!) / 2, state]);
	}
	return out;
}

/** The page's own SVG takes the marks' `data-mm-geo` from the capture of the same drawing, element for element. */
function copyGeometry(from: Tree | undefined, to: Tree): void {
	if (!from) return;
	const a = [...walk(from)];
	const b = [...walk(to)];
	if (a.length !== b.length) return;
	a.forEach((el, i) => {
		const geo = attr(el, 'data-mm-geo');
		if (geo !== undefined && b[i]!.tagName === el.tagName && attr(b[i]!, 'class') === attr(el, 'class')) setAttr(b[i]!, 'data-mm-geo', geo);
	});
}

/** A captured SVG as a tree, with its own attributes (each width's size and view box). */
function parsedSvg(html: string): Tree | undefined {
	return childrenOf(parseFragment(html) as unknown as Tree).find((n): n is Tree => isElement(n) && n.tagName === 'svg');
}

/** Another width's states in the reference's order (the same point shows the same tooltip at every width). */
function align(variant: ChartVariant, reference: ChartVariant): ChartVariant {
	const index = new Map(reference.states.map((s, k) => [s.tooltip, k]));
	const to = variant.states.map((s) => index.get(s.tooltip) ?? -1);
	const states: ChartState[] = reference.states.map((r) => ({ ...r, added: [], changed: [], x: r.x, y: r.y }));
	variant.states.forEach((s, k) => {
		if (to[k]! >= 0) states[to[k]!] = s;
	});
	return {
		...variant,
		states,
		segments: variant.segments.filter((s) => to[s[2]]! >= 0).map((s) => [s[0], s[1], to[s[2]]!] as const),
		...(variant.keys ? { keys: variant.keys.filter((key) => to[key[0]]! >= 0).map((key) => [to[key[0]]!, key[1], key[2]] as const) } : {}),
	};
}
