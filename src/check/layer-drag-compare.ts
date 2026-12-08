// What a finger's drag on an open dialog, drawer or sheet did, old and new, judged: no browser here.
import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { Target } from './journeys.ts';
import type { Failure } from './types.ts';

/** At most this many layers dragged a route, and this many drags each. */
export const MAX_LAYERS = 3;
export const MAX_DRAGS = 3;
/** A layer moved when its box is more than this far from where it started, midway through the drag. */
export const MOVE_PX = 6;
/** The new layer's offset midway may differ from the old one's by this much, or a quarter of the old offset, whichever is more. */
export const OFFSET_PX = 12;

export type Direction = 'down' | 'up' | 'left' | 'right';
export type Edge = 'bottom' | 'top' | 'left' | 'right';

/** One drag on one side: where the layer's box was midway through it, as an offset from where it started, and whether the layer was still open once the finger lifted and it settled. */
export interface Dragged {
	readonly from?: { readonly x: number; readonly y: number };
	readonly mid?: { readonly dx: number; readonly dy: number };
	readonly open?: boolean;
	readonly failed?: string;
}

export interface LayerFound {
	readonly opener: Target;
	/** The layer's role and name, as the menus stage reads them. */
	readonly layer: string;
	/** The edge of the view it is attached to, if one. */
	readonly edge?: Edge;
	readonly distance: number;
}

export interface LayerDragRow {
	readonly viewport: string;
	/** Openers tried on the old page and the layers they opened. */
	readonly tried: number;
	readonly layers: readonly LayerFound[];
	readonly drags: readonly { readonly layer: LayerFound; readonly direction: Direction; readonly olds: readonly Dragged[]; readonly next?: Dragged }[];
}

export interface LayerDragSummary {
	readonly viewport: string;
	readonly layers: number;
	readonly drags: number;
	readonly compared: number;
	readonly differs: number;
	readonly notCompared: readonly string[];
}

const moved = (d: Dragged) => Boolean(d.mid && Math.max(Math.abs(d.mid.dx), Math.abs(d.mid.dy)) > MOVE_PX);
const effect = (d: Dragged) => `${d.mid ? (moved(d) ? `moves by (${Math.round(d.mid.dx)}, ${Math.round(d.mid.dy)}) px midway` : 'does not move midway') : 'is not read midway'}, ${d.open ? 'stays open' : 'closes'} once released`;

export const describeLayerDrag = (l: LayerFound, direction: Direction, viewport: string) => `drag ${l.layer} ${direction} ${l.distance} px with a finger at ${viewport} (opened by tapping ${describeTarget(l.opener)}${l.edge ? `, attached to the ${l.edge} edge` : ''})`;

export function judgeLayerDrag(route: string, row: LayerDragRow): { failures: Failure[]; layerDrag: LayerDragSummary } {
	const failures: Failure[] = [];
	const notCompared: string[] = [];
	let compared = 0;
	for (const { layer, direction, olds, next } of row.drags) {
		const what = describeLayerDrag(layer, direction, row.viewport);
		const [a, b] = olds;
		if (!a || a.failed) {
			notCompared.push(`${what}: the old page could not be dragged: ${a?.failed ?? 'not run'}`);
			continue;
		}
		if (!moved(a)) {
			notCompared.push(`${what}: the old layer does not move while dragged`);
			continue;
		}
		if (!b || b.failed || !moved(b) || a.open !== b.open) {
			notCompared.push(`${what}: two old runs end differently${b?.failed ? `: ${b.failed}` : ''}`);
			continue;
		}
		compared++;
		const base = { route, viewport: row.viewport, dimension: 'behaviour' as const, check: what, expected: `old: ${effect(a)}`, hint: HINTS.layerDrag };
		if (!next || next.failed || !next.mid) {
			failures.push({ ...base, actual: `new: it could not be dragged: ${next?.failed ?? 'not run'}` });
			continue;
		}
		const spread = (k: 'dx' | 'dy') => Math.max(OFFSET_PX, Math.abs(a.mid![k]) / 4, Math.abs(a.mid![k] - b.mid![k]) * 1.5);
		const off = (k: 'dx' | 'dy') => Math.abs(next.mid![k] - a.mid![k]) > spread(k);
		if (!moved(next) || off('dx') || off('dy') || next.open !== a.open) failures.push({ ...base, actual: `new: ${effect(next)}` });
	}
	return { failures, layerDrag: { viewport: row.viewport, layers: row.layers.length, drags: row.drags.length, compared, differs: failures.length, notCompared } };
}
