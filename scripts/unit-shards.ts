// The unit job's shards, one entry file per test file in unit-shards/ (`test/a.test.ts` is `unit-shards/test/a.test.ts.json`),
// the budget in unit-shards/budget.json: `run <k>/<n>` runs shard k's test files, longest first, LANES at a time, then prints
// each file's time; `pack <n>` deals every file afresh by its seconds and rewrites the entries (it moves files: a deliberate
// rebalance only). A file's shard is its own entry file, so adding, renaming or removing a file never moves or edits another.
import { globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';

/** Files one shard runs at once: node's default on the 4-CPU ubuntu-24.04 runner (its CPUs less one), the times were measured at. */
export const LANES = 3;
const DIR = new URL('unit-shards/', import.meta.url);
const BUDGET = new URL('budget.json', DIR);
/** Where a test file's entry is kept. */
export const entryFile = (file: string): string => `scripts/unit-shards/${file}.json`;

export interface Entry {
	readonly shard: number;
	/** The file's slowest measured time on a runner, in seconds, LANES files at once. */
	readonly seconds: number;
}

export interface ShardList {
	/** No shard's modelled time may pass this. */
	readonly budgetSeconds: number;
	readonly files: Readonly<Record<string, Entry>>;
}

export const unitTestFiles = (): string[] => globSync('test/*.test.ts', { cwd: new URL('..', import.meta.url) }).sort();
export const readList = (): ShardList => ({
	budgetSeconds: (JSON.parse(readFileSync(BUDGET, 'utf8')) as { budgetSeconds: number }).budgetSeconds,
	files: Object.fromEntries(entryFiles().map((f) => [f.slice(0, -'.json'.length), JSON.parse(readFileSync(new URL(f, DIR), 'utf8')) as Entry])),
});
const entryFiles = (): string[] => globSync('test/*.json', { cwd: DIR }).sort();

/** How long files of these seconds take when run longest first, each starting as soon as one of `lanes` frees. */
export function modelled(seconds: readonly number[], lanes = LANES): number {
	const free = new Array<number>(lanes).fill(0);
	for (const s of [...seconds].sort((a, b) => b - a)) free[free.indexOf(Math.min(...free))]! += s;
	return Math.max(...free);
}

/** Each of `n` shards' files, longest first. A listed file goes to its entry's shard; a file the list lacks goes to the shard with the least modelled time, counted from the list alone. */
export function shards(list: ShardList, files: readonly string[], n: number): string[][] {
	const out = Array.from({ length: n }, () => [] as string[]);
	const listed = files.filter((f) => list.files[f]);
	for (const f of listed) out[list.files[f]!.shard - 1]!.push(f);
	const times = out.map((s) => modelled(s.map((f) => list.files[f]!.seconds)));
	const lightest = times.indexOf(Math.min(...times));
	for (const f of files) if (!list.files[f]) out[lightest]!.push(f);
	const seconds = (f: string) => list.files[f]?.seconds ?? 0;
	return out.map((s) => s.sort((a, b) => seconds(b) - seconds(a) || (a < b ? -1 : 1)));
}

/** A fresh deal: longest first, each file to the shard with the least seconds so far, so every shard carries about the same work. */
export function pack(seconds: Readonly<Record<string, number>>, n: number): Record<string, Entry> {
	const load = new Array<number>(n).fill(0);
	const out: Record<string, Entry> = {};
	for (const [f, s] of Object.entries(seconds).sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))) {
		const at = load.indexOf(Math.min(...load));
		out[f] = { shard: at + 1, seconds: s };
		load[at]! += s;
	}
	return out;
}

const write = (list: ShardList) => {
	for (const f of entryFiles()) if (!list.files[f.slice(0, -'.json'.length)]) rmSync(new URL(f, DIR));
	mkdirSync(new URL('test/', DIR), { recursive: true });
	writeFileSync(BUDGET, `${JSON.stringify({ budgetSeconds: list.budgetSeconds })}\n`);
	for (const [f, e] of Object.entries(list.files)) writeFileSync(new URL(`${f}.json`, DIR), `${JSON.stringify(e)}\n`);
};

async function main(): Promise<void> {
	const [command, arg] = process.argv.slice(2);
	const list = readList();
	const total = Math.max(...Object.values(list.files).map((e) => e.shard));
	if (command === 'run' && arg && /^\d+\/\d+$/.test(arg)) {
		const [k, n] = arg.split('/').map(Number) as [number, number];
		if (n !== total || k < 1 || k > n) throw new Error(`scripts/unit-shards/ deals ${total} shards; asked for ${arg}`);
		const files = shards(list, unitTestFiles(), n)[k - 1]!;
		const took = new Map<string, number>();
		const stream = run({ files, concurrency: LANES, timeout: 600_000 });
		stream.on('test:fail', (event) => {
			if (event.todo === undefined || event.todo === false) process.exitCode = 1;
		});
		for (const kind of ['test:pass', 'test:fail'] as const)
			stream.on(kind, (event) => {
				if (event.nesting === 0 && event.file) took.set(event.file, (took.get(event.file) ?? 0) + event.details.duration_ms);
			});
		stream.on('end', () => {
			const rows = files.map((f) => [f, Math.round((took.get(new URL(`../${f}`, import.meta.url).pathname) ?? 0) / 1000), list.files[f]?.seconds] as const);
			console.log(`\nshard ${arg}, each file's tests in seconds (listed seconds in brackets):`);
			for (const [f, s, listed] of rows) console.log(`  ${f} ${s} (${listed ?? 'not listed'})`);
		});
		stream.compose(spec).pipe(process.stdout);
		return;
	}
	if (command === 'pack' && arg && /^\d+$/.test(arg)) {
		const seconds = Object.fromEntries(unitTestFiles().map((f) => [f, list.files[f]?.seconds ?? 1]));
		write({ budgetSeconds: list.budgetSeconds, files: pack(seconds, Number(arg)) });
		return;
	}
	console.error('usage: unit-shards.ts run <k>/<n> | pack <n>');
	process.exit(2);
}

if (import.meta.main) await main();
