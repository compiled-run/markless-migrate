import { HINTS } from './hints.ts';
import { describeTarget } from './journeys-compare.ts';
import type { Target } from './journeys.ts';
import { diffLines, lineTemplates } from './noise.ts';
import type { Box, Failure, Shot, Viewport } from './types.ts';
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
	return reload ? { ...judged, failures: [...judged.failures, reload] } : judged;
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
