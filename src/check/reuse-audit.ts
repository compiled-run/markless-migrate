// The reuse audit: in every check that reuses, a seeded-random share of what it reused is checked again in full, with
// nothing reused, and the run fails, naming each route, when the two give different findings. A route reused whole is
// checked again and compared with its kept result; a route that took stage rows back is checked a second time with none
// and compared with itself. What a reuse key cannot see (a server answer a click asks for, a page-wide effect of code the
// key holds elsewhere) shows here as a difference. The seed is printed, so a failing audit can be run again as it was.
import { createHash } from 'node:crypto';
import type { RouteResult } from './types.ts';

/** The share of reused routes audited by default: one in twenty. */
export const AUDIT_SHARE = 0.05;

export interface AuditOptions {
	readonly seed: string;
	/** Routes reused whole, by route, with the result they reuse: each is checked in full and compared with it. */
	readonly whole: ReadonlyMap<string, RouteResult>;
	/** Routes to check twice when they take any stage row back: once as the run checks them, once with nothing reused. */
	readonly stages: ReadonlySet<string>;
	/** Told of each route checked again in full: what a second full check confirmed differs from what was reused, and what the two full checks did not agree on (the checker's own noise). */
	readonly checked: (route: string, confirmed?: AuditDifference, noise?: AuditDifference) => void;
}

export interface AuditDifference {
	readonly route: string;
	/** `whole`: a route reused whole; `stages`: a route that took stage rows back. */
	readonly level: 'whole' | 'stages';
	/** Findings only the reusing check gave, and only the full check gave. */
	readonly onlyReused: readonly string[];
	readonly onlyFull: readonly string[];
}

export interface AuditReport {
	readonly seed: string;
	readonly share: number;
	/** Every route the audit checked in full. */
	readonly checked: readonly string[];
	/** Differences two full checks of the route agree on: what reuse got wrong. They fail the run. */
	readonly differing: readonly AuditDifference[];
	/** Differences only one of the two full checks gave: the checker's own run-to-run noise, named, not failing the run. */
	readonly noise?: readonly AuditDifference[];
}

const rank = (seed: string, item: string) => createHash('sha256').update(`${seed}\0${item}`).digest('hex');

/**
 * The seeded-random `share` of `items`. For a whole run, exactly that share, at least one when there is any: the items whose
 * seeded hash is lowest. For one part of a run (`part`: a shard), each item on its own, picked when its seeded hash falls in
 * the share, so every part with the run's seed picks the same routes and the run as a whole audits about the share, not at
 * least one route in every shard.
 */
export function auditPick(items: readonly string[], share: number, seed: string, part = false): string[] {
	if (!items.length || share <= 0) return [];
	if (part) return items.filter((item) => Number.parseInt(rank(seed, item).slice(0, 12), 16) / 16 ** 12 < share).sort();
	const count = Math.min(items.length, Math.max(1, Math.ceil(items.length * share)));
	return [...items].sort((a, b) => (rank(seed, a) < rank(seed, b) ? -1 : 1)).slice(0, count).sort();
}

// The run-level stages (page-load timings, navigation) are measured afresh by every run or taken back by their own rule
// (run-stage-reuse.ts), not by a route's reuse: the audit compares what a route's own stages found.
const MEASURED_AFRESH: ReadonlySet<string> = new Set(['load', 'navigation']);
const compared = (r: RouteResult) => new Set(r.failures.filter((f) => !MEASURED_AFRESH.has(f.dimension)).map(finding));

/** A finding as the audit compares it: where it is (dimension and check) and whether a rule accepts it. Numbers inside its message are not compared. */
const finding = (f: RouteResult['failures'][number]) => `${f.dimension} | ${f.check}${f.accepted || f.automatic ? ' (accepted)' : ''}`;

/** What two checks of one route found differently; undefined when they found the same. */
export function auditDiff(route: string, level: AuditDifference['level'], reused: RouteResult, full: RouteResult): AuditDifference | undefined {
	if (reused.infrastructure || full.infrastructure) return undefined;
	const a = compared(reused);
	const b = compared(full);
	const onlyReused = [...a].filter((x) => !b.has(x)).sort();
	const onlyFull = [...b].filter((x) => !a.has(x)).sort();
	return onlyReused.length || onlyFull.length ? { route, level, onlyReused, onlyFull } : undefined;
}

/**
 * A difference the first full check found, held against a second full check of the route: what both full checks agree on
 * and the reused result does not (confirmed: reuse got it wrong), and what the two full checks do not agree on (noise: the
 * checker's own run-to-run variation, which reuse had no part in). A second check that could not run confirms nothing.
 */
export function auditConfirm(first: AuditDifference, second: RouteResult): { readonly confirmed?: AuditDifference; readonly noise?: AuditDifference } {
	const again = second.infrastructure ? undefined : compared(second);
	const split = (items: readonly string[], kept: (x: string) => boolean) => [items.filter(kept), items.filter((x) => !kept(x))] as const;
	const [reusedOnly, reusedNoise] = split(first.onlyReused, (x) => Boolean(again) && !again!.has(x));
	const [fullOnly, fullNoise] = split(first.onlyFull, (x) => Boolean(again?.has(x)));
	const of = (onlyReused: readonly string[], onlyFull: readonly string[]) => (onlyReused.length || onlyFull.length ? { route: first.route, level: first.level, onlyReused, onlyFull } : undefined);
	const confirmed = of(reusedOnly, fullOnly);
	const noise = of(reusedNoise, fullNoise);
	return { ...(confirmed ? { confirmed } : {}), ...(noise ? { noise } : {}) };
}

const lines = (list: readonly AuditDifference[]) => list.map((d) => `  ${d.route} (${d.level === 'whole' ? 'reused whole' : 'stage rows reused'}):${d.onlyReused.map((x) => `\n    only with reuse: ${x}`).join('')}${d.onlyFull.map((x) => `\n    only in full: ${x}`).join('')}\n`).join('');

export function auditLines(audit: AuditReport): string {
	const noise = audit.noise ?? [];
	const head = `Reuse audit (seed ${audit.seed}, ${Math.round(audit.share * 100)}%): ${audit.checked.length} route${audit.checked.length === 1 ? '' : 's'} checked again in full, ${audit.differing.length ? `${audit.differing.length} differ, confirmed by a second full check` : 'none differs that a second full check confirms'}${noise.length ? `; ${noise.length} with differences the two full checks did not share (the checker's own noise, listed below, not failing the run)` : ''}.\n`;
	return head + (audit.differing.length ? `Confirmed differences:\n${lines(audit.differing)}` : '') + (noise.length ? `Checker noise:\n${lines(noise)}` : '');
}
