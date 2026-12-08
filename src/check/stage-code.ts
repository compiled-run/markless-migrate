// The code each stage of a route's check runs, as a key: a change to one stage's producer changes that stage's key only.
// Read with the analyzer from run.ts: each property of the object `liveProducers` returns is one stage's producer. Its code
// is the property's own text, the text of every local helper of `liveProducers` it reaches, and the declaration closure
// (declaration-closure.ts) of every top-level name those reach. Beside it, every stage runs under the same harness: the
// browsers and side settings `runCheck` builds and the watched run `liveRouteCheck` hands the producers, read the same way.
// The judge is in no stage's key: it runs again from the rows on every check.
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { moduleEdges } from '../code-closure.ts';
import { declarationClosure, references, type DataDir, type ParsedFiles } from '../declaration-closure.ts';
import { PARTS, partSelectors } from './probe-parts.ts';
import { patternNames, type N } from '../source/js.ts';

export const RUN_FILE = join(import.meta.dirname, 'run.ts');
// The server-side recorder both servers preload (deploy/*/ci-serve.sh): what it does is part of every row.
const SERVER_RECORDER = join(import.meta.dirname, 'record-server.cjs');

/**
 * Where the harness starts: in each function, the local declarations whose code every stage runs under. `opaque`: locals
 * not followed. The old side's cache (cache.ts) is one, and the same store kept for other engines' journeys: it hands a producer what that producer observed before, validated by
 * every response the old page loaded and keyed by every file of src/check, so its code decides when to observe, not what.
 */
export const HARNESS: readonly { readonly fn: string; readonly from: readonly string[]; readonly opaque?: readonly string[] }[] = [
	{ fn: 'runCheck', from: ['relaunched', 'base'], opaque: ['oldCache', 'engineCache'] },
	{ fn: 'liveRouteCheck', from: ['run', 'watched', 'walls', 'adopt'] },
];
const PRODUCERS = 'liveProducers';
// parts/ is read by the widget probes as data, for the selectors each part claims its markup by: those count, not the parts' code.
const DATA_DIRS: readonly DataDir[] = [{ dir: PARTS, read: async () => JSON.stringify(await partSelectors()) }];

export interface StageCode {
	/** Each stage's key, by stage name. */
	readonly stages: ReadonlyMap<string, string>;
	/** How many top-level statements and whole files each stage's code holds. */
	readonly sizes?: ReadonlyMap<string, number>;
	/** The top-level names of run.ts the harness reaches, in every stage's key. */
	readonly harness?: readonly string[];
	/** Why the stages could not be read, when they could not: then no stage is reused. */
	readonly unreadable?: string;
}

interface Scope {
	/** Local declarations at the top of the function's body, by name, with the node whose code they run. */
	readonly locals: ReadonlyMap<string, N>;
	readonly params: ReadonlySet<string>;
	readonly body: readonly N[];
}

function functionScope(fn: N): Scope {
	const locals = new Map<string, N>();
	const body = ((fn.body?.body ?? []) as N[]).filter(Boolean);
	for (const stmt of body) {
		if (stmt.type === 'VariableDeclaration') for (const d of stmt.declarations as N[]) for (const name of patternNames(d.id)) locals.set(name, d);
		else if (stmt.type === 'FunctionDeclaration' && stmt.id?.name) locals.set(stmt.id.name, stmt);
	}
	return { locals, params: new Set((fn.params as N[]).flatMap((p) => patternNames(p.type === 'TSParameterProperty' ? p.parameter : p))), body };
}

/** From `start`, every local of `scope` reached (their texts, by name) and every other name read. */
function reach(start: readonly N[], scope: Scope, text: string, opaque: ReadonlySet<string> = new Set()): { readonly locals: Map<string, string>; readonly names: Set<string> } {
	const locals = new Map<string, string>();
	const names = new Set<string>();
	const queue = start.flatMap((node) => [...references(node)]);
	while (queue.length) {
		const name = queue.shift()!;
		if (opaque.has(name)) continue;
		const local = scope.locals.get(name);
		if (local) {
			if (locals.has(name)) continue;
			locals.set(name, text.slice(local.start, local.end));
			queue.push(...references(local));
		} else if (!scope.params.has(name)) names.add(name);
	}
	return { locals, names };
}

const keyOf = (parts: readonly (readonly [string, string | Uint8Array])[], unresolved: readonly string[]): string => {
	const hash = createHash('sha256');
	for (const [name, value] of parts) {
		const bytes = typeof value === 'string' ? Buffer.from(value) : value;
		hash.update(`${name}\0${bytes.length}\0`).update(bytes);
	}
	if (unresolved.length) hash.update(`unresolved\0${unresolved.join('\n')}\0${randomUUID()}`);
	return hash.digest('base64url').slice(0, 22);
};

/** parts/ beside the checked-out checker `file` belongs to. */
const dataDirs = (file: string): DataDir[] => (file === RUN_FILE ? [...DATA_DIRS] : [{ dir: join(file, '../../../parts'), read: async () => JSON.stringify(await partSelectors(join(file, '../../..'))) }]);

/**
 * The check engine's code as one key: the declaration closure of `runCheck`, the code every route's check and the run-level
 * stages run, with parts/ read as the probes read it. Unique per call when any load in it is unresolved.
 */
export async function engineKey(file = RUN_FILE): Promise<string> {
	const closure = await declarationClosure([{ file, names: ['runCheck'] }], new Map(), { dirs: dataDirs(file) });
	return keyOf(closure.parts, closure.unresolved);
}

/** The code each run-level stage runs, by the names in run.ts it calls (run-stage-reuse.ts). */
export const RUN_STAGES: Readonly<Record<string, readonly string[]>> = {
	lighthouse: ['measureLoad', 'loadable'],
	psi: ['measurePsi', 'psiKey'],
	network: ['measureRoutesNetwork'],
	navTiming: ['measureNavTiming', 'navTimedRoutes'],
	waste: ['measureWaste'],
};

/** Each run-level stage's code key: the declaration closure of the names it calls, with parts/ read as the probes read it. */
export async function runStageCode(file = RUN_FILE): Promise<Map<string, string>> {
	const parsed: ParsedFiles = new Map();
	const out = new Map<string, string>();
	for (const [stage, names] of Object.entries(RUN_STAGES)) {
		const closure = await declarationClosure([{ file, names: [...names] }], parsed, { dirs: dataDirs(file) });
		out.set(stage, keyOf([['run stage', stage], ...closure.parts], closure.unresolved));
	}
	return out;
}

/** Each stage's code key, read from `file` (run.ts). */
export async function stageCode(file = RUN_FILE): Promise<StageCode> {
	const text = await readFile(file, 'utf8');
	const { program, unresolved } = await moduleEdges(file, text);
	if (!program) return { stages: new Map(), unreadable: unresolved[0] ?? `${file} does not parse` };
	const top = new Map<string, N>();
	const names = new Set<string>();
	for (const stmt of program.body as N[]) {
		const decl = stmt.type === 'ExportNamedDeclaration' || stmt.type === 'ExportDefaultDeclaration' ? stmt.declaration : stmt;
		if (stmt.type === 'ImportDeclaration' && stmt.importKind !== 'type') for (const s of (stmt.specifiers ?? []) as N[]) if (s.importKind !== 'type') names.add(s.local.name);
		if (decl?.type === 'FunctionDeclaration' && decl.id?.name) (top.set(decl.id.name, decl), names.add(decl.id.name));
		if (decl?.type === 'VariableDeclaration') for (const d of decl.declarations as N[]) for (const name of patternNames(d.id)) names.add(name);
		if (decl?.type === 'ClassDeclaration' && decl.id?.name) names.add(decl.id.name);
	}
	const producers = top.get(PRODUCERS);
	if (!producers) return { stages: new Map(), unreadable: `${PRODUCERS} is not a top-level function of ${file}` };
	const scope = functionScope(producers);
	const returned = scope.body.at(-1);
	if (returned?.type !== 'ReturnStatement' || returned.argument?.type !== 'ObjectExpression') return { stages: new Map(), unreadable: `${PRODUCERS} does not end by returning an object of producers` };

	// The harness, the same for every stage.
	const harnessParts: [string, string | Uint8Array][] = [['file record-server.cjs', await readFile(SERVER_RECORDER)]];
	const harnessNames = new Set<string>();
	for (const { fn, from, opaque } of HARNESS) {
		const node = top.get(fn);
		if (!node) return { stages: new Map(), unreadable: `${fn} is not a top-level function of ${file}` };
		const s = functionScope(node);
		const missing = from.find((name) => !s.locals.has(name));
		if (missing) return { stages: new Map(), unreadable: `${fn} declares no ${missing}` };
		const got = reach(from.map((name) => s.locals.get(name)!), s, text, new Set(opaque));
		for (const [name, code] of [...got.locals].sort(([a], [b]) => (a < b ? -1 : 1))) harnessParts.push([`harness ${fn} ${name}`, code]);
		for (const name of got.names) if (names.has(name)) harnessNames.add(name);
	}

	const parsed: ParsedFiles = new Map();
	const stages = new Map<string, string>();
	const sizes = new Map<string, number>();
	for (const prop of returned.argument.properties as N[]) {
		if (prop.type !== 'Property' || prop.computed || prop.key?.type !== 'Identifier') return { stages: new Map(), unreadable: `${PRODUCERS} returns a producer that is not a plain named property (at ${prop.start})` };
		const stage = prop.key.name as string;
		const got = reach([prop.value], scope, text);
		const entries = [...new Set([...harnessNames, ...[...got.names].filter((name) => names.has(name))])].sort();
		const closure = await declarationClosure([{ file, names: entries }], parsed, { dirs: dataDirs(file) });
		const parts: (readonly [string, string | Uint8Array])[] = [['stage', stage], ['producer', text.slice(prop.value.start, prop.value.end)], ...[...got.locals].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, code]) => [`local ${name}`, code] as [string, string]), ...harnessParts, ...closure.parts];
		stages.set(stage, keyOf(parts, closure.unresolved));
		sizes.set(stage, closure.units.length + closure.files.length);
	}
	return { stages, sizes, harness: [...harnessNames].sort() };
}
