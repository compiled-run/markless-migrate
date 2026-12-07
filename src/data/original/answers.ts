import type { Run, StepResult } from '../../check/journeys.ts';
import type { OriginalJourneys } from './read.ts';

/** The paths the original's build answers with a fixed output (build-facts.cjs, MARKLESS_MIGRATE_BUILD_FACTS). */
export interface BuildFacts {
	readonly fixed: ReadonlySet<string>;
}

export function buildFacts(json: unknown): BuildFacts {
	const fixed = (json as { fixed?: unknown } | null)?.fixed;
	if (!Array.isArray(fixed) || !fixed.every((p) => typeof p === 'string')) throw new Error('build facts: expected { fixed: [path...] }');
	return { fixed: new Set(fixed) };
}

/**
 * A step's request line (browser.ts requestLine) as its method and path: `GET /api/search?query` is GET and /api/search.
 * A step keeps only requests to the app's own origins, so the path is the line's second word up to its query.
 */
function methodAndPath(line: string): { readonly method: string; readonly path: string } {
	const space = line.indexOf(' ');
	const rest = line.slice(space + 1);
	const ends = [rest.indexOf('?'), rest.indexOf(' ')].filter((i) => i >= 0);
	return { method: line.slice(0, space), path: ends.length ? rest.slice(0, Math.min(...ends)) : rest };
}

/** Why a step's answer can change between runs: it wrote, ended on the old app's front door, or asked for an answer not a GET of a fixed output. */
export function changingStep(step: StepResult, facts: BuildFacts): string | undefined {
	if (step.writes?.length) return `writes ${step.writes[0]!.line}`;
	if (step.door) return 'ends on a page the front door serves from the old app';
	for (const line of step.requests) {
		const { method, path } = methodAndPath(line);
		if (method !== 'GET') return `asks ${line}`;
		if (!facts.fixed.has(path)) return `asks ${line}, which the original computes per request`;
	}
	return undefined;
}

/**
 * Why a route's stored journeys are that moment's data, or undefined when every answer they read is fixed: then a
 * check reads them from the dataset though the producer marked them live, since it marks any request at all.
 */
export function changingJourneys(stored: OriginalJourneys, facts: BuildFacts): string | undefined {
	const runs: readonly Run[] = [...stored.runs, stored.oldRisky, stored.oldRiskyAgain, ...(stored.dark ?? []), ...(stored.arrival?.runs ?? [])];
	for (const run of runs) for (const steps of run) for (const step of steps) {
		const why = changingStep(step, facts);
		if (why) return why;
	}
	return undefined;
}
