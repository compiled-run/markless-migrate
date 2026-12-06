import { psiFailures } from './load-verdicts.ts';
import { mannWhitneyGreater, median, noiseBand, SIGNIFICANCE } from './stats.ts';

export { noiseBand };
import type { NetworkCell, NetworkRun, RouteNetwork } from './slow-network.ts';
import { NETWORK_PROFILES } from './throttle.ts';
import type { Failure, RouteResult } from './types.ts';

/** A person clicking a control that does not answer clicks again about this often (Firefox profiles of a tabs page, clicked until it answered: 250 to 300 ms). */
export const CLICK_EVERY_MS = 250;

export const RUN_METRICS = ['ttfb', 'firstFrame', 'fcp', 'lcp', 'load', 'answered', 'visibleToAnswer', 'bytesByAnswer', 'bytes', 'jsDownloadedByAnswer', 'jsDownloaded', 'jsExecutedByAnswer'] as const;
export type RunMetric = (typeof RUN_METRICS)[number];

export const RUN_METRIC_LABEL: Readonly<Record<RunMetric, string>> = {
	ttfb: 'Time to first byte',
	firstFrame: 'First painted frame',
	fcp: 'FCP (as the browser reports it)',
	lcp: 'Largest paint (LCP)',
	load: 'Load event',
	answered: 'First click answered',
	visibleToAnswer: 'Painted to first click answered',
	bytesByAnswer: 'Downloaded by the answer',
	bytes: 'Downloaded in all',
	jsDownloadedByAnswer: 'JS downloaded by the answer',
	jsDownloaded: 'JS downloaded in all',
	jsExecutedByAnswer: 'JS executed by the answer (Chromium)',
};

export function runMetric(run: NetworkRun, metric: RunMetric): number | undefined {
	if (run.error) return undefined;
	if (metric === 'visibleToAnswer') {
		const painted = run.firstFrame ?? run.fcp;
		return run.answered !== undefined && painted !== undefined ? run.answered - painted : undefined;
	}
	return run[metric];
}

export const FRAME_EVERY_MS = 100;

const BYTE_METRICS = new Set<RunMetric>(['bytesByAnswer', 'bytes', 'jsDownloadedByAnswer', 'jsDownloaded', 'jsExecutedByAnswer']);

export function formatValue(metric: RunMetric, value: number | undefined): string {
	if (value === undefined) return '-';
	if (BYTE_METRICS.has(metric)) return `${(value / 1000).toFixed(value >= 100_000 ? 0 : 1)} kB`;
	return `${(value / 1000).toFixed(2)} s`;
}

/** The times that gate a route: a page that paints or answers later on any browser and network is slower there. */
export const GATED: readonly RunMetric[] = ['firstFrame', 'lcp', 'answered'];
/** Old runs a band needs: fewer cannot be split in two halves of two. */
const MIN_OLD_RUNS = 4;
// A paint's time is the frame it was presented in (60 Hz): content ready a few ms later can land a whole frame later.
const PAINT_FRAME_MS = 17;
/** The instrument's own step: a first frame is read from screenshots this far apart, a click is sent no more often than this, and a largest paint is timed to its frame, so a smaller difference cannot be seen. */
export const resolution = (metric: RunMetric): number => (metric === 'firstFrame' ? FRAME_EVERY_MS : metric === 'answered' ? CLICK_EVERY_MS : metric === 'lcp' ? PAINT_FRAME_MS : 0);
/** The least a time may be later before it counts, whatever the noise: two 60 Hz frames, or 5% of the old median. Identical pages drew 20 ms gaps that 4 runs a side called significant. */
export const MIN_WORSE_MS = 33;
export const MIN_WORSE_FRACTION = 0.05;
export const minWorse = (old: number): number => Math.max(MIN_WORSE_MS, old * MIN_WORSE_FRACTION);

export interface NetworkVerdict {
	readonly metric: RunMetric;
	readonly old?: number;
	readonly new?: number;
	readonly worse: number;
	/** The largest of the old page's own noise, the instrument's step, two frames and 5% of the old median. */
	readonly band: number;
	readonly p: number;
	/** The p it had to be under: `SIGNIFICANCE` for one cell; across a route's cells, Holm's share of it for this p's rank. */
	readonly alpha?: number;
	readonly ok: boolean;
	/** Why there is a red verdict without two medians to compare. */
	readonly reason?: string;
}

/** When a run stopped before showing a gated time: it came no sooner than this, if at all. */
export const stoppedAt = (r: NetworkRun, metric: RunMetric): number | undefined => (r.error ? undefined : metric === 'answered' ? r.answeredAfter : metric === 'firstFrame' ? r.firstFrameAfter : metric === 'lcp' ? r.lcpAfter : undefined);
// A run that stopped before a gated time counts it at that moment: an old page's time is no sooner than that.
const values = (runs: readonly NetworkRun[], metric: RunMetric) => runs.map((r) => runMetric(r, metric) ?? stoppedAt(r, metric)).filter((v): v is number => v !== undefined);
const unanswered = (r: NetworkRun) => Boolean(r.error && /never answered/.test(r.error));

/** Each gated time old against new in one browser and network. */
export function networkVerdicts(old: NetworkCell, next: NetworkCell): NetworkVerdict[] {
	const out: NetworkVerdict[] = [];
	for (const metric of GATED) {
		const o = values(old.runs, metric);
		const n = values(next.runs, metric);
		if (metric === 'answered' && o.length && !n.length && next.runs.length && next.runs.every(unanswered)) {
			out.push({ metric, old: median(o), worse: Infinity, band: 0, p: 0, ok: false, reason: next.runs[0]!.error! });
			continue;
		}
		// A cell stopped once settled has too few runs to split the old ones; nothing it could still take would have made it red.
		const noise = noiseBand(o) ?? (old.settled || next.settled ? 0 : undefined);
		if (!o.length || !n.length || noise === undefined) continue;
		const om = median(o);
		const band = Math.max(noise, resolution(metric), minWorse(om));
		const nm = median(n);
		const p = mannWhitneyGreater(o, n);
		out.push({ metric, old: om, new: nm, worse: nm - om, band, p, ok: !(nm - om > band && p < SIGNIFICANCE) });
	}
	return out;
}

/**
 * Each measured cell's verdicts, red only where the route as a whole stays under `SIGNIFICANCE`: per gated time, Holm's
 * step-down over the route's cells, so identical pages go red on a route at most that often whatever its cell count.
 */
export function routeVerdicts(network: RouteNetwork): (NetworkVerdict[] | undefined)[] {
	const cells = network.old.cells.map((old, i) => {
		const next = network.new.cells[i];
		return !next || old.unavailable || next.unavailable ? undefined : networkVerdicts(old, next);
	});
	for (const metric of GATED) {
		const family = cells.flatMap((vs, cell) => vs?.flatMap((v, at) => (v.metric === metric && !v.reason ? [{ cell, at, v }] : [])) ?? []).sort((a, b) => a.v.p - b.v.p);
		let rejecting = true;
		for (const [rank, { cell, at, v }] of family.entries()) {
			const alpha = SIGNIFICANCE / (family.length - rank);
			rejecting &&= v.p < alpha;
			cells[cell]![at] = { ...v, alpha, ok: !(v.worse > v.band && rejecting) };
		}
	}
	return cells;
}

/** The median of `known` and `missing` more values, each of those as large as it can be (`hi`) or as small (`lo`). */
function medianWith(known: readonly number[], missing: number, fill: number): number {
	return median([...known, ...Array.from({ length: Math.max(0, missing) }, () => fill)]);
}

/**
 * How late the old page's run may still show each gated time and matter: the new page's latest so far and two of the
 * instrument's steps. Undefined while no new run has finished, so nothing is known; null for a time no finished new run
 * showed, which then has no verdict to wait for.
 */
export function stopBounds(next: readonly NetworkRun[]): Readonly<Record<'firstFrame' | 'lcp' | 'answered', number | null>> | undefined {
	const done = next.filter((r) => !r.error);
	if (!done.length || done.length !== next.length) return undefined;
	const bound = (metric: 'firstFrame' | 'lcp' | 'answered') => {
		const got = done.map((r) => runMetric(r, metric)).filter((v): v is number => v !== undefined);
		return got.length ? Math.max(...got) + 2 * Math.max(resolution(metric), PAINT_FRAME_MS) : null;
	};
	return { firstFrame: bound('firstFrame'), lcp: bound('lcp'), answered: bound('answered') };
}

/**
 * Whether old runs that stopped early must be taken again in full before the cell is judged. A stopped time only ever counts
 * sooner than it came, which makes the old page look faster: a verdict stands without the rest of the run when it is green
 * by its p alone (later old times only raise p), or when every stopped time is later than every new one (the same p) and
 * the new median is within the bands that the old runs' spread does not set (later old times only widen them).
 */
export function retakeStopped(old: NetworkCell, next: NetworkCell): boolean {
	for (const v of networkVerdicts(old, next)) {
		const stopped = old.runs.map((r) => (runMetric(r, v.metric) === undefined ? stoppedAt(r, v.metric) : undefined)).filter((t): t is number => t !== undefined);
		if (!stopped.length || v.reason) continue;
		if (v.p >= SIGNIFICANCE) continue;
		const latestNew = Math.max(...values(next.runs, v.metric));
		const above = stopped.every((t) => t > latestNew);
		if (above && v.ok && v.worse <= Math.max(resolution(v.metric), minWorse(v.old ?? 0))) continue;
		return true;
	}
	return false;
}

/**
 * Whether the runs a cell has yet to take can no longer make the new page slower: on every gated time, the new page's median
 * with each missing run as late as can be is no later than the old page's with each missing run at 0. Runs that failed, or a
 * time some runs have and others lack, leave the cell unsettled.
 */
export function settledNotSlower(old: readonly NetworkRun[], next: readonly NetworkRun[], runs: number): boolean {
	if (!old.length || !next.length || [...old, ...next].some((r) => r.error)) return false;
	for (const metric of GATED) {
		const o = values(old, metric);
		const n = values(next, metric);
		if (!o.length && !n.length) continue;
		if (o.length !== old.length || n.length !== next.length) return false;
		if (medianWith(n, runs - next.length, Infinity) > medianWith(o, runs - old.length, 0)) return false;
	}
	return true;
}

const KB = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

/** The requests the run finished before its answer (or its first painted frame), largest first, each with the seconds of the link its bytes took. */
export function criticalPath(run: NetworkRun | undefined, metric: RunMetric, bytesPerSecond: number, count = 5): string {
	if (!run) return '';
	const by = metric === 'answered' ? run.answered : metric === 'lcp' ? run.lcp : run.firstFrame;
	if (by === undefined) return '';
	const before = run.requests.filter((r) => r.end <= by).sort((a, b) => b.bytes - a.bytes);
	const total = before.reduce((sum, r) => sum + r.bytes, 0);
	const path = (url: string) => {
		try {
			const u = new URL(url);
			return `${u.pathname}${u.search}`;
		} catch {
			return url;
		}
	};
	const what = metric === 'answered' ? 'the answer' : metric === 'lcp' ? 'the largest paint' : 'the first painted frame';
	return `before ${what} the new page finished ${Math.round(total / 1000)} kB (${(total / bytesPerSecond).toFixed(1)} s of the link): ${before
		.slice(0, count)
		.map((r) => `${r.type} ${path(r.url)} ${KB(r.bytes)} (${(r.bytes / bytesPerSecond).toFixed(1)} s)`)
		.join(', ')}`;
}

const runList = (runs: readonly NetworkRun[], metric: RunMetric) => values(runs, metric).map((v) => formatValue(metric, v)).join(', ');

export const NETWORK_HINT =
	'The new page paints or answers its first click later than the old one in this browser on this network, beyond how far the old page differs from itself. Every byte it needs first shares one slow link: the requests listed came before the answer, largest first. Fetch less before the first paint and the first click (fonts the first view does not show, stylesheets for other pages, code for controls below the fold), and keep the HTML small.';

/** The route's red cells: each browser and network where a gated time of the new page is worse beyond the old page's own noise. */
export function networkFailures(route: string, network: RouteNetwork | { readonly unavailable: string } | undefined): Failure[] {
	if (!network || 'unavailable' in network) return [];
	const out: Failure[] = [];
	const verdicts = routeVerdicts(network);
	for (const [i, old] of network.old.cells.entries()) {
		const next = network.new.cells[i]!;
		const profile = NETWORK_PROFILES[old.profile];
		const cell = `${old.browser} ${profile?.label ?? old.profile}`;
		for (const v of (verdicts[i] ?? []).filter((x) => !x.ok)) {
			const runs = next.runs.filter((r) => !r.error).length || next.runs.length;
			const path = criticalPath(next.medianRun, v.metric, profile?.downBytesPerSecond ?? 1);
			out.push({
				route,
				dimension: 'load',
				check: `page load: slow network, ${cell}: ${RUN_METRIC_LABEL[v.metric]}`,
				expected: `${formatValue(v.metric, v.old)} or sooner, the old page's median of ${values(old.runs, v.metric).length} cold loads (runs ${runList(old.runs, v.metric)})`,
				actual: v.reason
					? `never, in ${next.runs.length} cold loads: ${v.reason}`
					: `${formatValue(v.metric, v.new)}, the median of ${runs} (runs ${runList(next.runs, v.metric)}): ${formatValue(v.metric, v.worse)} worse, beyond the ${formatValue(v.metric, v.band)} the old page's own runs differ by or the measurement can tell apart (p = ${v.p.toFixed(3)}${v.alpha !== undefined && v.alpha < SIGNIFICANCE ? `, under the ${v.alpha.toFixed(4)} its rank among the route's cells needs` : ''})${path ? `; ${path}` : ''}`,
				hint: NETWORK_HINT,
			});
		}
	}
	return out;
}

/** Why the route's slow network was not measured: a browser and network where a side's runs failed (a server that stopped answering, a stalled machine) and left too few to compare; undefined when every measured cell has its verdict. */
export function networkUnmeasured(network: RouteNetwork | { readonly unavailable: string } | undefined): string | undefined {
	if (!network || 'unavailable' in network) return undefined;
	for (const [i, old] of network.old.cells.entries()) {
		const next = network.new.cells[i];
		if (!next || old.unavailable || next.unavailable) continue;
		const cell = `${old.browser} ${NETWORK_PROFILES[old.profile]?.label ?? old.profile}`;
		const usable = (c: NetworkCell) => c.runs.filter((r) => !r.error).length;
		const why = (c: NetworkCell) => c.runs.find((r) => r.error)?.error ?? 'no run was taken';
		if (usable(old) < MIN_OLD_RUNS && !(old.settled || next.settled)) return `slow network not measured in ${cell}: ${usable(old)} of ${old.runs.length} old runs finished (${why(old)})`;
		if (!usable(next) && !(next.runs.length && next.runs.every(unanswered))) return `slow network not measured in ${cell}: none of ${next.runs.length} new runs finished (${why(next)})`;
	}
	return undefined;
}

/** A route green but for a page load whose old or new runs never finished (the lab's or the slow network's) is not checked, never green. */
export function unmeasuredNotChecked(route: RouteResult): RouteResult {
	const lab = route.load?.skipped && route.load.ok && !psiFailures(route.route, route.load.psi) ? `page load (lab) not measured: ${route.load.skipped}` : undefined;
	const why = route.ok && !route.infrastructure ? (lab ?? networkUnmeasured(route.load?.network)) : undefined;
	return why ? { ...route, ok: false, dimensions: { ...route.dimensions, load: 'skipped' }, infrastructure: { cause: 'not measured', message: why } } : route;
}

const SUMMARY_METRICS: readonly RunMetric[] = ['answered', 'visibleToAnswer', 'firstFrame', 'lcp', 'bytesByAnswer', 'jsExecutedByAnswer'];

/** What the route's slow-network measurement covered: cells measured, reused and skipped, and the time it took. */
export function networkHeadline(network: RouteNetwork): string {
	const cells = network.old.cells.map((old, i) => [old, network.new.cells[i]!] as const);
	const skipped = cells.filter(([o, n]) => o.unavailable || n.unavailable).length;
	const reused = cells.filter(([o]) => o.cached).length;
	const minutes = network.ms !== undefined ? `, ${(network.ms / 60_000).toFixed(1)} min` : '';
	return `slow network: ${cells.length - skipped} of ${cells.length} browser and network cells measured${skipped ? `, ${skipped} skipped` : ''}${reused ? `, old runs reused from an earlier check of the same deploy in ${reused}` : ''}${minutes}`;
}

/**
 * A cell's summary value: its median, or, where runs stopped waiting before showing the time (the other page had long shown it), the
 * median counting each such run at its stop, as a lower bound ("at least"). The verdicts count them the same way.
 */
export function summaryValue(cell: NetworkCell, metric: RunMetric): string | undefined {
	if (cell.median[metric] !== undefined) return formatValue(metric, cell.median[metric]);
	if (!cell.runs.some((r) => stoppedAt(r, metric) !== undefined)) return undefined;
	const bound = median(values(cell.runs, metric));
	return bound === undefined ? undefined : `at least ${formatValue(metric, bound)}`;
}

/** One line per browser and network: the summary's medians, old -> new, a gated time marked when it is slower beyond noise. */
export function networkLines(network: RouteNetwork | { readonly unavailable: string } | undefined): string[] {
	if (!network) return [];
	if ('unavailable' in network) return [`slow network: ${network.unavailable}`];
	const verdicts = routeVerdicts(network);
	return [
		networkHeadline(network),
		...network.old.cells.map((old, i) => {
			const next = network.new.cells[i]!;
			const label = `slow network, ${old.browser} ${NETWORK_PROFILES[old.profile]?.label ?? old.profile}`;
			const skip = old.unavailable ?? next.unavailable;
			if (skip) return `${label}: skipped, ${skip}`;
			const slower = new Set((verdicts[i] ?? []).filter((v) => !v.ok).map((v) => v.metric));
			const runs = Math.min(old.runs.filter((r) => !r.error).length, next.runs.filter((r) => !r.error).length);
			const parts = SUMMARY_METRICS.filter((m) => summaryValue(old, m) !== undefined || summaryValue(next, m) !== undefined).map((m) => `${RUN_METRIC_LABEL[m].replace(/ \(Chromium\)$/, '')} ${summaryValue(old, m) ?? '-'} -> ${summaryValue(next, m) ?? '-'}${slower.has(m) ? ' (slower)' : ''}`);
			const failed = [old, next].flatMap((c, side) => (c.runs.some((r) => r.error) ? [`${side ? 'new' : 'old'} ${c.runs.filter((r) => r.error).length} of ${c.runs.length} runs failed: ${c.runs.find((r) => r.error)!.error}`] : []));
			const none = [old, next].every((c) => c.runs.length && c.runs.every((r) => r.noControl)) ? '; nothing to click on either page' : '';
			return `${label} (median of ${runs} cold loads${old.cached ? ', old reused' : ''}): ${parts.join(', ') || 'no run finished'}${none}${failed.length ? `; ${failed.join('; ')}` : ''}`;
		}),
	];
}
