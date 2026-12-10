// Reuse impact: which stored observations of the frozen original a change makes stale, and for how many routes (CLAUDE.md, rule 1).
//   reuse-impact.ts keys <out.json> [<checkout>]              a checkout's key of every convert recording kind and check stage
//                                                             (this one's by default; the base of a pull request is another)
//   reuse-impact.ts coverage <store> <routes> <out.json>      from a convert recordings store: which kinds each route holds and what
//                                                             capturing the route cost (check's stages: every one of <routes>)
//   reuse-impact.ts compare <base.json> <head.json> <coverage.json|-> [<pr-body.md>]
//                                                             what goes stale between them; with a pull request's body, exit 1 when
//                                                             something goes stale and the body has no "Reuse impact:" line stating
//                                                             the count and the reason
// The keys are the ones the stores are read by: convert's KindVersion (src/convert/record-key.ts) and check's stage code keys
// (src/check/stage-code.ts), each the declaration closure of the code that would make that observation, read with the analyzer.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readVisits } from '../src/convert/record-key.ts';
import type { StageCode } from '../src/check/stage-code.ts';

/** One store's keys: by kind (convert) or stage (check), the key and what could not be attributed (then it is new every run). */
export type Keys = Readonly<Record<string, { readonly key: string; readonly problems: readonly string[]; readonly core?: string; readonly helpers?: readonly string[] }>>;

export interface ReuseKeys {
	readonly convert: Keys;
	readonly check: Keys;
}

/** What the stores hold for the corpus: per route, the convert kinds it holds and the seconds its capture took. */
export interface Coverage {
	/** Routes of the corpus (every one is checked, so every check stage covers each). */
	readonly routes: number;
	readonly convert: readonly { readonly route: string; readonly kinds: readonly string[]; readonly seconds?: number }[];
}

export interface Stale {
	readonly store: 'convert' | 'check';
	readonly name: string;
	/** Routes whose stored observation it makes stale; undefined when no coverage says. */
	readonly routes?: number;
	/** `carry`: only shared helpers changed (the same core), so a sample is re-recorded and the rest carried if it converts the same. */
	readonly why: 'code' | 'carry' | 'unkeyed' | 'new' | 'gone';
	/** For `carry`: the routes the sample re-records (carryShare). */
	readonly sample?: number;
}

export interface Impact {
	readonly stale: readonly Stale[];
	/** Routes with at least one convert kind made stale: each is captured again. */
	readonly convertRoutes?: number;
	/** What capturing those routes took when they were last captured, in route-seconds (one browser page each). */
	readonly convertSeconds?: number;
}

// Fixed for both sides: what the keys read of the environment is the same on both, so only the code differs.
const ORIGINAL = 'reuse-impact';
/**
 * Route-seconds to the pipeline's capture minutes, measured on run 48192867687: its 575 routes' costs added to 668,622
 * route-seconds and its capture job took 97 minutes on 24 shards.
 */
const CAPTURE_MINUTES_PER_ROUTE_SECOND = 97 / 668_622;

/**
 * The keys of a checkout, read by that checkout's own code (its key machinery is what its stores were written under). A
 * checkout older than a part of the machinery (no run-level stage keys, say) has no keys of that part.
 */
export async function reuseKeys(checkout = join(import.meta.dirname, '..')): Promise<ReuseKeys> {
	process.env.MIGRATE_ORIGINAL_ID = ORIGINAL;
	const record = (await import(pathToFileURL(join(checkout, 'src/convert/record-key.ts')).href)) as { recordingVersions: () => Promise<Record<string, { version: string; problems: readonly string[]; core?: string }>> };
	const stages = (await import(pathToFileURL(join(checkout, 'src/check/stage-code.ts')).href)) as { stageCode: () => Promise<StageCode>; runStageCode?: () => Promise<Map<string, string>> };
	const convert: Record<string, { key: string; problems: readonly string[] }> = {};
	for (const [kind, v] of Object.entries(await record.recordingVersions())) convert[kind] = { key: v.version, problems: v.problems, ...(typeof v.core === 'string' ? { core: v.core } : {}) };
	const check: Record<string, { key: string; problems: readonly string[] }> = {};
	const code = await stages.stageCode();
	if (code.unreadable) check['*'] = { key: '', problems: [code.unreadable] };
	for (const [stage, key] of code.stages) check[stage] = { key, problems: [] };
	for (const [stage, key] of (await stages.runStageCode?.()) ?? []) check[`run:${stage}`] = { key, problems: [] };
	return { convert, check };
}

const counts = (s: Stale) => s.why === 'code' || s.why === 'unkeyed';

/** The carry sample of a kind held by `routes` routes: all of them up to 21, else a tenth and never fewer than 10 (pipeline.ts carrySample). */
export const carrySample = (routes: number): number => (routes <= 21 ? routes : Math.max(10, Math.ceil(routes * 0.1)));

/**
 * What goes stale from `base` to `head`. A key with problems is new on every run, so all it covers goes stale; check's stage
 * keys add a random part when a load is unresolved, which shows as a changed key too. A kind that is new or gone stales
 * nothing stored: listed, not counted.
 */
export function impactBetween(base: ReuseKeys, head: ReuseKeys, coverage?: Coverage): Impact {
	const stale: Stale[] = [];
	const held = new Map<string, number>();
	for (const r of coverage?.convert ?? []) for (const kind of r.kinds) held.set(kind, (held.get(kind) ?? 0) + 1);
	for (const store of ['convert', 'check'] as const) {
		const b = base[store];
		const h = head[store];
		for (const name of [...new Set([...Object.keys(b), ...Object.keys(h)])].sort()) {
			const was = b[name];
			const now = h[name];
			const routes = !coverage ? undefined : store === 'convert' ? (held.get(name) ?? 0) : coverage.routes;
			if (!now) stale.push({ store, name, why: 'gone', routes: 0 });
			else if (now.problems.length) stale.push({ store, name, why: 'unkeyed', routes });
			else if (!was) stale.push({ store, name, why: 'new', routes: 0 });
			else if (store === 'convert' && was.key !== now.key && !was.problems.length && was.core && was.core === now.core) stale.push({ store, name, why: 'carry', routes, ...(routes === undefined ? {} : { sample: carrySample(routes) }) });
			else if (was.key !== now.key || was.problems.length) stale.push({ store, name, why: 'code', routes });
		}
	}
	if (!coverage) return { stale };
	const kinds = new Set(stale.filter((s) => s.store === 'convert' && counts(s)).map((s) => s.name));
	// A carried kind re-records its sample: the first routes by name stand for it here (the pipeline's pick is seeded).
	const sampled = new Map<string, Set<string>>();
	for (const s of stale) if (s.why === 'carry' && s.sample) sampled.set(s.name, new Set(coverage.convert.filter((r) => r.kinds.includes(s.name)).slice(0, s.sample).map((r) => r.route)));
	const again = coverage.convert.filter((r) => r.kinds.some((k) => kinds.has(k) || sampled.get(k)?.has(r.route)));
	return { stale, convertRoutes: again.length, convertSeconds: again.reduce((n, r) => n + (r.seconds ?? 0), 0) };
}

export function describe(impact: Impact, coverage?: Coverage): string[] {
	const lines: string[] = [];
	for (const s of impact.stale) {
		const what = s.store === 'convert' ? `convert capture kind ${s.name}` : `check stage ${s.name}`;
		const routes = s.routes === undefined ? 'routes unknown (no coverage)' : `${s.routes}${coverage ? ` of ${coverage.routes}` : ''} routes`;
		const why = { code: 'its code changed', carry: `only shared helpers changed: ${s.sample ?? '?'} routes re-recorded as a sample, the rest carried, not re-observed, if they convert the same`, unkeyed: 'its key cannot be read, so it is redone every run', new: 'new, nothing stored to stale', gone: 'removed' }[s.why];
		lines.push(`${what}: ${routes}, ${why}`);
	}
	const carried = impact.stale.filter((s) => s.why === 'carry').reduce((n, s) => n + Math.max(0, (s.routes ?? 0) - (s.sample ?? 0)), 0);
	if (carried) lines.push(`convert carries ${carried} kind recordings forward, not re-observed, if the samples convert the same (counted apart from reused)`);
	if (impact.convertRoutes) lines.push(`convert captures ${impact.convertRoutes} routes again: about ${Math.round((impact.convertSeconds ?? 0) / 60)} route-minutes, about ${Math.round((impact.convertSeconds ?? 0) * CAPTURE_MINUTES_PER_ROUTE_SECOND)} minutes of the pipeline's capture (estimated from the last capture's costs, scaled by run 48192867687's)`);
	return lines;
}

// A pull request's description, not code: the line a person writes.
const LINE = /^\s*(?:[-*]\s*)?(?:\*\*)?Reuse impact:(?:\*\*)?\s*(.*)$/im;

/**
 * Whether a pull request's body accounts for what it stales: a "Reuse impact:" line that names a count (a number) and a reason
 * (some words beyond the number). Undefined when it does; otherwise what is missing.
 */
export function bodyAccounts(body: string): string | undefined {
	const m = LINE.exec(body);
	if (!m) return 'the description has no "Reuse impact:" line';
	const said = m[1]?.trim() ?? '';
	if (!/\d/.test(said)) return 'the "Reuse impact:" line states no count of routes';
	const words = said.split(/\s+/).filter((w) => /[a-z]{3,}/i.test(w));
	if (words.length < 4) return 'the "Reuse impact:" line gives no reason';
	return undefined;
}

/** A recordings store's coverage: per route, the kinds its last visit holds and what its capture cost (`costs/`). */
export async function storeCoverage(store: string, routes: number): Promise<Coverage> {
	const seconds = new Map<string, number>();
	for (const name of await readdir(join(store, 'costs')).catch(() => [] as string[])) {
		const cost = await readFile(join(store, 'costs', name), 'utf8').then((t) => JSON.parse(t) as { route?: string; seconds?: number }, () => undefined);
		if (typeof cost?.route === 'string' && typeof cost.seconds === 'number') seconds.set(cost.route, cost.seconds);
	}
	const convert = (await readVisits(store)).map((v) => ({ route: v.route, kinds: Object.keys(v.kinds).sort(), ...(seconds.has(v.route) ? { seconds: seconds.get(v.route) } : {}) }));
	return { routes, convert: convert.sort((a, b) => (a.route < b.route ? -1 : 1)) };
}

async function main(argv: readonly string[]): Promise<number> {
	const [cmd, ...rest] = argv;
	if (cmd === 'keys') {
		const [out, checkout] = rest;
		if (!out) throw new Error('keys <out.json> [<checkout>]');
		await writeFile(out, JSON.stringify(await reuseKeys(checkout), null, 1));
		return 0;
	}
	if (cmd === 'coverage') {
		const [store, routes, out] = rest;
		if (!store || !routes || !out) throw new Error('coverage <store> <routes> <out.json>');
		await writeFile(out, JSON.stringify(await storeCoverage(store, Number(routes))));
		return 0;
	}
	if (cmd === 'compare') {
		const [basePath, headPath, coveragePath, bodyPath] = rest;
		if (!basePath || !headPath || !coveragePath) throw new Error('compare <base.json> <head.json> <coverage.json|-> [<pr-body.md>]');
		const read = async <T>(p: string) => JSON.parse(await readFile(p, 'utf8')) as T;
		const coverage = coveragePath === '-' ? undefined : await read<Coverage>(coveragePath).catch(() => undefined);
		const impact = impactBetween(await read<ReuseKeys>(basePath), await read<ReuseKeys>(headPath), coverage);
		const counted = impact.stale.filter((s) => counts(s) || s.why === 'carry');
		if (!counted.length) {
			for (const line of describe(impact, coverage)) console.log(line);
			console.log('Reuse impact: nothing stored goes stale.');
			return 0;
		}
		console.log(`This change makes stored observations of the original stale (CLAUDE.md, rule 1): ${counted.length} kinds and stages${coverage ? '' : ' (routes unknown: no coverage)'}.`);
		for (const line of describe(impact, coverage)) console.log(`  ${line}`);
		if (bodyPath === undefined) return 0;
		const missing = bodyAccounts(await readFile(bodyPath, 'utf8'));
		if (!missing) return 0;
		console.log(`::error::${missing}. Add a line "Reuse impact: <routes> routes of <kinds> made stale, about <minutes> minutes to redo, because <why it cannot be avoided>", or change the code so nothing goes stale.`);
		return 1;
	}
	throw new Error(`unknown command ${cmd ?? ''}: keys | coverage | compare`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = await main(process.argv.slice(2));
