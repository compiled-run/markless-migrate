import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { Target } from './journeys.ts';
import { diffLines, lineTemplates } from './noise.ts';
import type { Box, Failure, Shot, Viewport } from './types.ts';
import { PNG } from 'pngjs';
import { compareScreenshots, type VisualDiff } from './visual.ts';

/** A canvas qualifies for the drawing journey when its visible part covers at least this share of the first screen. */
export const MIN_CANVAS_SHARE = 0.25;

export interface Point {
	readonly x: number;
	readonly y: number;
}

/** What the old page showed is a drawing: the tool it chose (none: the drag alone draws) and the drag, in viewport pixels. */
export interface DrawingJourney {
	/** The visible part of the page's largest canvas, in viewport pixels: what is read on both sides. */
	readonly box: Box;
	readonly tool?: Target;
	readonly from: Point;
	readonly to: Point;
	readonly steps: number;
	readonly reload?: true;
	readonly selection?: Box;
	readonly selectionRead?: string;
	readonly followUps?: readonly FollowUp[];
}

export interface FollowUp {
	readonly what: string;
	readonly kind: 'drag' | 'double-click';
	readonly from: Point;
	readonly to?: Point;
}

export interface FollowSide {
	readonly drawn?: Buffer;
	readonly after?: Buffer;
	readonly stored?: true;
	readonly unsettled?: true;
	readonly failed?: string;
}

/** One side's run of the journey on a fresh page: every canvas over the box, composited, before the drag and once it held still after it. */
export interface DrawingSide {
	readonly before?: Buffer;
	readonly after?: Buffer;
	/** Why the journey could not be run on this side: the tool could not be used, or no canvas is where the drag starts. */
	readonly failed?: string;
	/** The canvases still changed frame to frame 3 s after the step (an animation, randomness not frozen). */
	readonly unsettled?: true;
	readonly reloaded?: { readonly added: readonly string[]; readonly removed: readonly string[] } | { readonly failed: string };
}

export interface DrawingRow {
	/** Set when the old page qualified; absent when no large canvas changed after any drag tried. */
	readonly journey?: DrawingJourney;
	/** Each drag tried on the old page while choosing the tool, and what it did. */
	readonly tried: readonly string[];
	/** Two fresh runs of the journey on the old page: the same drag must give the same pixels before it is trusted. */
	readonly olds: readonly DrawingSide[];
	readonly next?: DrawingSide;
	readonly followed?: readonly { readonly olds: readonly FollowSide[]; readonly next?: FollowSide }[];
}

/** The drawing journey's verdict, for the report: what was done, and how much of the canvas differs. */
export interface DrawingResult {
	readonly journey: string;
	readonly verdict: 'same' | 'differs' | 'not compared';
	/** The share of the canvas the drag changed on the old page. */
	readonly oldChanged?: number;
	/** The share of the canvas that differs between the old and the new page after the drag. */
	readonly differs?: number;
	/** Why the pages could not be compared, or what the new page did instead. */
	readonly reason?: string;
	/** Each drag tried on the old page while choosing the tool. */
	readonly tried: readonly string[];
	readonly followUps?: { readonly selection: string; readonly gestures: number; readonly compared: number; readonly differs: number; readonly notCompared: readonly string[] };
}

const NO_NOISE = { width: 0, height: 0, mask: new Uint8Array(0) };
const diff = (a: Buffer, b: Buffer): VisualDiff => compareScreenshots(a, b, NO_NOISE);
const share = (d: VisualDiff) => d.differing / d.area;
const percent = (x: number) => `${x > 0 && x < 0.001 ? '<0.1' : Math.round(x * 1000) / 10}%`;

/** `click button "Rectangle", then drag from (384, 240) to (624, 400) on the canvas at (0, 0) 1280x800`. */
export function describeDrawing(j: DrawingJourney): string {
	return `${j.tool ? `click ${describeTarget(j.tool)}, then ` : ''}drag from (${j.from.x}, ${j.from.y}) to (${j.to.x}, ${j.to.y}) on the canvas at (${j.box.x}, ${j.box.y}) ${j.box.width}x${j.box.height}`;
}

/** Why the old page's two runs cannot be trusted, when they cannot: each must have drawn, held still, and drawn the same pixels. */
function oldUnstable(olds: readonly DrawingSide[]): string | undefined {
	const [a, b] = olds;
	if (!a || !b) return 'the old page was run fewer than twice';
	for (const side of [a, b]) if (side.failed) return `the old page failed on a second run: ${side.failed}`;
	if (a.unsettled || b.unsettled) return `the old page's canvas was still changing frame to frame after the drag: an animation runs, or randomness is not frozen`;
	if (!diff(a.before!, a.after!).differing) return 'the old page did not draw on a fresh run of the same drag';
	const twice = diff(a.after!, b.after!);
	if (twice.differing) return `the same drag drew different pixels on two old runs (${percent(share(twice))} of the canvas): randomness or time is not frozen for drawing`;
	return undefined;
}

/** The drawing journey judged from its row: red when the new page draws anything else than the old page did, after the same drag. */
export function judgeDrawing(route: string, viewport: Viewport, row: DrawingRow): { failures: Failure[]; shots: Shot[]; drawing?: DrawingResult } {
	const judged = judgeDrawn(route, viewport, row);
	const reload = reloadFailure(route, viewport, row);
	const out = reload ? { ...judged, failures: [...judged.failures, reload] } : judged;
	if (!out.drawing || !row.journey?.selectionRead) return out;
	const selection = row.journey.selectionRead;
	if (!row.journey.followUps?.length) return { ...out, drawing: { ...out.drawing, followUps: { selection, gestures: 0, compared: 0, differs: 0, notCompared: [] } } };
	// Follow-ups are held to the new page only once it drew the same pixels: after another drawing every gesture would differ.
	if (out.drawing.verdict !== 'same') return { ...out, drawing: { ...out.drawing, followUps: { selection, gestures: row.journey.followUps.length, compared: 0, differs: 0, notCompared: ['the new page drew something else'] } } };
	const follow = followUpFailures(route, viewport, row);
	return { failures: [...out.failures, ...follow.failures], shots: [...out.shots, ...follow.shots], drawing: { ...out.drawing, followUps: { selection, ...follow.followUps } } };
}

const reloadLine = (r: NonNullable<DrawingSide['reloaded']>) => ('failed' in r ? r.failed : r.added.length || r.removed.length ? `${r.added.length ? `appears: ${r.added.join(' | ')}` : ''}${r.added.length && r.removed.length ? '; ' : ''}${r.removed.length ? `disappears: ${r.removed.join(' | ')}` : ''}` : 'shows the page as the drawing left it');

function reloadFailure(route: string, viewport: Viewport, row: DrawingRow): Failure | undefined {
	const { journey } = row;
	if (!journey?.reload || oldUnstable(row.olds)) return undefined;
	const olds = row.olds.map((o) => o.reloaded);
	if (olds.some((o) => !o || 'failed' in o)) return undefined;
	const [a, b] = olds as { added: readonly string[]; removed: readonly string[] }[];
	const n = row.next?.reloaded;
	const base = { route, dimension: 'behaviour' as const, check: `drawing: ${describeDrawing(journey)}, then reload`, viewport: viewport.name, hint: HINTS.drawingReload, expected: `old: the reload, with what the drawing stored kept, ${reloadLine(a!)}` };
	if (!n) return row.next?.failed ? undefined : { ...base, actual: 'new: not reloaded' };
	if ('failed' in n) return { ...base, actual: `new: ${n.failed}` };
	const differs = (field: 'added' | 'removed') => {
		const d = diffLines(lineTemplates(a![field], b![field]), n[field]);
		return d.missing.length + d.unexpected.length + d.changed.length > 0;
	};
	return differs('added') || differs('removed') ? { ...base, actual: `new: ${reloadLine(n)}` } : undefined;
}

function judgeDrawn(route: string, viewport: Viewport, row: DrawingRow): { failures: Failure[]; shots: Shot[]; drawing?: DrawingResult } {
	const { journey, tried } = row;
	if (!journey) return { failures: [], shots: [] };
	const name = describeDrawing(journey);
	const check = `drawing: ${name}`;
	const base = { route, dimension: 'behaviour' as const, check, viewport: viewport.name, hint: HINTS.drawing };
	const unstable = oldUnstable(row.olds);
	if (unstable) {
		return { failures: [{ ...base, expected: 'old: the same drawing on two fresh runs of the drag', actual: `could not be compared: ${unstable}` }], shots: [], drawing: { journey: name, verdict: 'not compared', reason: unstable, tried } };
	}
	const old = row.olds[0]!;
	const oldChanged = share(diff(old.before!, old.after!));
	const expected = `old: the drag changes ${percent(oldChanged)} of the canvas, the same on two runs`;
	const next = row.next;
	if (!next || next.failed) {
		const reason = `new: ${next?.failed ?? 'not run'}`;
		return { failures: [{ ...base, expected, actual: reason }], shots: [], drawing: { journey: name, verdict: 'differs', oldChanged, reason, tried } };
	}
	const against = diff(old.after!, next.after!);
	const differs = share(against);
	const shot = (ok: boolean): Shot => ({ label: check, viewport: viewport.name, old: old.after!, new: next.after!, ...(against.png ? { diff: against.png } : {}), regions: against.regions, ok });
	if (!diff(next.before!, next.after!).differing) {
		const reason = 'new: the canvas did not change after the drag';
		return { failures: [{ ...base, expected, actual: `${reason} (${percent(differs)} of the canvas differs from the old drawing)` }], shots: [shot(false)], drawing: { journey: name, verdict: 'differs', oldChanged, differs, reason, tried } };
	}
	if (next.unsettled) {
		const reason = 'new: the canvas was still changing frame to frame after the drag, where the old one held still';
		return { failures: [{ ...base, expected, actual: `${reason} (${percent(differs)} of the canvas differs from the old drawing)` }], shots: [shot(false)], drawing: { journey: name, verdict: 'differs', oldChanged, differs, reason, tried } };
	}
	if (against.differing || against.sizeMismatch) {
		return { failures: [{ ...base, expected, actual: `new: ${percent(differs)} of the canvas differs from the old drawing after the same drag` }], shots: [shot(false)], drawing: { journey: name, verdict: 'differs', oldChanged, differs, tried } };
	}
	return { failures: [], shots: [], drawing: { journey: name, verdict: 'same', oldChanged, differs: 0, tried } };
}

export function changedPixels(a: Buffer, b: Buffer): { width: number; mask: Uint8Array; around?: Box } {
	const x = PNG.sync.read(a);
	const y = PNG.sync.read(b);
	if (x.width !== y.width || x.height !== y.height) return { width: x.width, mask: new Uint8Array(0) };
	const mask = new Uint8Array(x.width * x.height);
	let [left, top, right, bottom] = [Infinity, Infinity, -1, -1];
	for (let i = 0; i < mask.length; i++) {
		const o = i * 4;
		if (x.data[o] === y.data[o] && x.data[o + 1] === y.data[o + 1] && x.data[o + 2] === y.data[o + 2] && x.data[o + 3] === y.data[o + 3]) continue;
		mask[i] = 1;
		const px = i % x.width;
		const py = (i - px) / x.width;
		left = Math.min(left, px);
		right = Math.max(right, px);
		top = Math.min(top, py);
		bottom = Math.max(bottom, py);
	}
	return { width: x.width, mask, ...(right >= 0 ? { around: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 } } : {}) };
}

export const MAX_FOLLOW_UPS = 12;

export function followUpGestures(journey: Pick<DrawingJourney, 'box' | 'from' | 'to'>, selection: { width: number; mask: Uint8Array; around?: Box }): FollowUp[] {
	const { box } = journey;
	const sel = selection.around;
	if (!sel) return [];
	const d = Math.round(Math.max(16, Math.min(48, Math.min(box.width, box.height) * 0.05)));
	const height = selection.mask.length / selection.width;
	const handle = (p: Point): Point => {
		let [sx, sy, n] = [0, 0, 0];
		const [cx, cy] = [p.x - box.x, p.y - box.y];
		for (let y = Math.max(0, cy - 8); y <= Math.min(height - 1, cy + 8); y++)
			for (let x = Math.max(0, cx - 8); x <= Math.min(selection.width - 1, cx + 8); x++)
				if (selection.mask[y * selection.width + x]) [sx, sy, n] = [sx + x, sy + y, n + 1];
		return n ? { x: box.x + Math.round(sx / n), y: box.y + Math.round(sy / n) } : p;
	};
	const left = box.x + sel.x;
	const top = box.y + sel.y;
	const right = left + sel.width - 1;
	const bottom = top + sel.height - 1;
	const centre = { x: (left + right) / 2, y: (top + bottom) / 2 };
	const inside = (p: Point) => p.x >= box.x + 2 && p.y >= box.y + 2 && p.x <= box.x + box.width - 3 && p.y <= box.y + box.height - 3;
	const outward = (p: Point): Point => {
		const [ux, uy] = [p.x - centre.x, p.y - centre.y];
		const len = Math.hypot(ux, uy) || 1;
		const to = { x: Math.round(p.x + (len > 1 ? (ux / len) * d : d)), y: Math.round(p.y + (len > 1 ? (uy / len) * d : d)) };
		return inside(to) ? to : { x: Math.round(2 * p.x - to.x), y: Math.round(2 * p.y - to.y) };
	};
	const middle = { x: Math.round((journey.from.x + journey.to.x) / 2), y: Math.round((journey.from.y + journey.to.y) / 2) };
	const turn = (p: Point): Point => {
		const a = Math.PI / 6;
		const [ux, uy] = [p.x - centre.x, p.y - centre.y];
		return { x: Math.round(centre.x + ux * Math.cos(a) - uy * Math.sin(a)), y: Math.round(centre.y + ux * Math.sin(a) + uy * Math.cos(a)) };
	};
	const handles: [string, Point][] = [
		['the top left corner', { x: left + 2, y: top + 2 }],
		['the top right corner', { x: right - 2, y: top + 2 }],
		['the bottom right corner', { x: right - 2, y: bottom - 2 }],
		['the bottom left corner', { x: left + 2, y: bottom - 2 }],
		['the top side', { x: Math.round(centre.x), y: top + 2 }],
		['the right side', { x: right - 2, y: Math.round(centre.y) }],
		['the bottom side', { x: Math.round(centre.x), y: bottom - 2 }],
		['the left side', { x: left + 2, y: Math.round(centre.y) }],
	];
	const outside = { x: Math.round(centre.x), y: top - d };
	const all: FollowUp[] = [
		{ what: "drag the drawn path's start", kind: 'drag', from: handle(journey.from), to: outward(handle(journey.from)) },
		{ what: "drag the drawn path's end", kind: 'drag', from: handle(journey.to), to: outward(handle(journey.to)) },
		{ what: "drag the drawn path's middle", kind: 'drag', from: middle, to: { x: middle.x + d, y: middle.y + d } },
		{ what: "double-click the drawn path's middle", kind: 'double-click', from: middle },
		...handles.map(([name, p]): FollowUp => ({ what: `drag the selection's ${name}`, kind: 'drag', from: handle(p), to: outward(handle(p)) })),
		{ what: 'turn from outside the selection, above its top', kind: 'drag', from: outside, to: turn(outside) },
	];
	const kept: FollowUp[] = [];
	for (const g of all) {
		if (!inside(g.from) || (g.to && !inside(g.to))) continue;
		if (kept.some((k) => k.kind === g.kind && Math.hypot(k.from.x - g.from.x, k.from.y - g.from.y) < 6)) continue;
		kept.push(g);
	}
	return kept.slice(0, MAX_FOLLOW_UPS);
}

export const describeFollowUp = (g: FollowUp) => (g.kind === 'drag' ? `${g.what}: drag from (${g.from.x}, ${g.from.y}) to (${g.to!.x}, ${g.to!.y})` : `${g.what}: double-click at (${g.from.x}, ${g.from.y})`);

function followUpFailures(route: string, viewport: Viewport, row: DrawingRow): { failures: Failure[]; shots: Shot[]; followUps: Omit<NonNullable<DrawingResult['followUps']>, 'selection'> } {
	const { journey } = row;
	const gestures = journey?.followUps ?? [];
	const failures: Failure[] = [];
	const shots: Shot[] = [];
	const notCompared: string[] = [];
	let compared = 0;
	gestures.forEach((g, i) => {
		const sides = row.followed?.[i];
		const [a, b] = sides?.olds ?? [];
		const what = describeFollowUp(g);
		const skip = (why: string) => void notCompared.push(`${what}: ${why}`);
		if (!a || !b) return skip('the old page was run fewer than twice');
		const broke = [a, b].find((s) => s.failed);
		if (broke) return skip(`the old page: ${broke.failed}`);
		if (a.unsettled || b.unsettled) return skip("the old page's canvas kept changing after it");
		const oldChanged = share(diff(a.drawn!, a.after!));
		if (!oldChanged && !a.stored) return skip('the old page does nothing');
		if (diff(a.after!, b.after!).differing || !a.stored !== !b.stored) return skip('two old runs end differently');
		compared++;
		const check = `drawing: ${describeDrawing(journey!)}, then ${what}`;
		const base = { route, dimension: 'behaviour' as const, check, viewport: viewport.name, hint: HINTS.drawingFollowUp };
		const expected = `old: ${oldChanged ? `the gesture changes ${percent(oldChanged)} of the canvas` : 'the canvas stays'}${a.stored ? ', and the page stores it' : ''}, the same on two runs`;
		const n = sides?.next;
		if (!n || n.failed) return void failures.push({ ...base, expected, actual: `new: ${n?.failed ?? 'not run'}` });
		const against = diff(a.after!, n.after!);
		const shot = (): Shot => ({ label: check, viewport: viewport.name, old: a.after!, new: n.after!, ...(against.png ? { diff: against.png } : {}), regions: against.regions, ok: false });
		const newChanged = diff(n.drawn!, n.after!).differing > 0;
		const actual = !newChanged && !n.stored ? 'new: nothing happens: the canvas does not change and nothing is stored' : n.unsettled ? 'new: the canvas kept changing after it, where the old one held still' : against.differing || against.sizeMismatch ? `new: ${percent(share(against))} of the canvas differs from the old page's after the same gesture` : a.stored && !n.stored ? 'new: the canvas changes alike, but nothing is stored' : undefined;
		if (!actual) return;
		failures.push({ ...base, expected, actual });
		shots.push(shot());
	});
	return { failures, shots, followUps: { gestures: gestures.length, compared, differs: failures.length, notCompared } };
}
