// Each route's stage tally, one JSON line a route, for the run's reuse account (CLAUDE.md, rule 1; scripts/check-shards.ts
// reuse-account): the stages answered from kept rows, those observed, and whether the route's kept rows could be read at all.
import { appendFile } from 'node:fs/promises';
import type { StageTally } from './stage-reuse.ts';

export interface StageTallyLine {
	readonly route: string;
	readonly role?: string;
	readonly reused: readonly string[];
	readonly observed: readonly string[];
	/** Whether the route's kept rows could be read: false when the new app's server answers one of their GETs otherwise now. */
	readonly usable: boolean;
}

/** Appends a route's tally to `file`. */
export async function writeTally(file: string, route: string, role: string | undefined, tally: StageTally, usable: boolean): Promise<void> {
	const line: StageTallyLine = { route, ...(role ? { role } : {}), reused: tally.reused, observed: tally.observed, usable };
	await appendFile(file, `${JSON.stringify(line)}\n`);
}
