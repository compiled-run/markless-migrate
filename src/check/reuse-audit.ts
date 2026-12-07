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
	/** Told of each route checked again in full, with what differed if anything did. */
	readonly checked: (route: string, difference?: AuditDifference) => void;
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
	readonly differing: readonly AuditDifference[];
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

// Page-load timings (Lighthouse, the slow network) are measured afresh by every run and never reused, so two runs of an
// unchanged page differ there by measurement alone: they are judged by their own repeated runs, not by the audit.
const MEASURED_AFRESH: ReadonlySet<string> = new Set(['load']);

/** A finding as the audit compares it: where it is (dimension and check) and whether a rule accepts it. Numbers inside its message are not compared. */
const finding = (f: RouteResult['failures'][number]) => `${f.dimension} | ${f.check}${f.accepted || f.automatic ? ' (accepted)' : ''}`;

/** What two checks of one route found differently; undefined when they found the same. */
export function auditDiff(route: string, level: AuditDifference['level'], reused: RouteResult, full: RouteResult): AuditDifference | undefined {
	if (reused.infrastructure || full.infrastructure) return undefined;
	const compared = (r: RouteResult) => new Set(r.failures.filter((f) => !MEASURED_AFRESH.has(f.dimension)).map(finding));
	const a = compared(reused);
	const b = compared(full);
	const onlyReused = [...a].filter((x) => !b.has(x)).sort();
	const onlyFull = [...b].filter((x) => !a.has(x)).sort();
	return onlyReused.length || onlyFull.length ? { route, level, onlyReused, onlyFull } : undefined;
}

export function auditLines(audit: AuditReport): string {
	const head = `Reuse audit (seed ${audit.seed}, ${Math.round(audit.share * 100)}%): ${audit.checked.length} route${audit.checked.length === 1 ? '' : 's'} checked again in full, ${audit.differing.length ? `${audit.differing.length} differ` : 'every one the same'}.\n`;
	return head + audit.differing.map((d) => `  ${d.route} (${d.level === 'whole' ? 'reused whole' : 'stage rows reused'}):${d.onlyReused.map((x) => `\n    only with reuse: ${x}`).join('')}${d.onlyFull.map((x) => `\n    only in full: ${x}`).join('')}\n`).join('');
}
