// The Reuse impact gate (CLAUDE.md, rule 1): a pull request that makes stored observations of the original stale says so,
// with the count and why. Seeded pull-request-shaped edits of a copy of the repository: one per convert recording kind (its
// recorder) and one per check stage (its producer), each must show that kind or stage stale, fail without the line and pass
// with it; an edit no key reads passes silently.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT, moduleEdges } from '../src/code-closure.ts';
import { declarationClosure } from '../src/declaration-closure.ts';
import type { N } from '../src/source/js.ts';
import { bodyAccounts, describe, impactBetween, reuseKeys, type Coverage, type ReuseKeys } from '../scripts/reuse-impact.ts';

const keys = (convert: Record<string, string>, check: Record<string, string> = {}, problems: Record<string, string[]> = {}): ReuseKeys => ({
	convert: Object.fromEntries(Object.entries(convert).map(([k, v]) => [k, { key: v, problems: problems[k] ?? [] }])),
	check: Object.fromEntries(Object.entries(check).map(([k, v]) => [k, { key: v, problems: [] }])),
});
const coverage: Coverage = {
	routes: 3,
	convert: [
		{ route: '/', kinds: ['captures', 'tables'], seconds: 100 },
		{ route: '/a', kinds: ['captures'], seconds: 50 },
		{ route: '/b', kinds: ['captures', 'clock'], seconds: 20 },
	],
};
const GOOD = 'Reuse impact: 135 routes of tables made stale, about 20 minutes, because the table recorder now reads sorted headers.';

test('what goes stale: changed keys and unkeyed kinds count, with the routes each covers and the routes captured again; new or removed kinds stale nothing', () => {
	const base = keys({ captures: 'a', tables: 'b', clock: 'c', gone: 'g' }, { load: 'l', menus: 'm' });
	assert.deepEqual(impactBetween(base, base, coverage).stale, []);
	const head = keys({ captures: 'a', tables: 'B', clock: 'c', fresh: 'f' }, { load: 'l', menus: 'M' }, { clock: ['unresolved'] });
	const impact = impactBetween(base, head, coverage);
	assert.deepEqual(
		impact.stale.map((s) => `${s.store} ${s.name} ${s.why} ${s.routes}`),
		['convert clock unkeyed 1', 'convert fresh new 0', 'convert gone gone 0', 'convert tables code 1', 'check menus code 3'],
	);
	assert.equal(impact.convertRoutes, 2, '/ for tables, /b for clock');
	assert.equal(impact.convertSeconds, 120);
	assert.ok(describe(impact, coverage).some((l) => l.startsWith('convert captures 2 routes again')));
	assert.equal(impactBetween(base, head).stale.find((s) => s.name === 'tables')?.routes, undefined, 'no coverage: routes unknown');
});

test('a description accounts for what it stales with a "Reuse impact:" line holding a count and a reason', () => {
	assert.equal(bodyAccounts(`TLDR: x\n\n${GOOD}\n`), undefined);
	assert.equal(bodyAccounts(`- **Reuse impact:** 12 routes of clock go stale, the clock recorder reads a new mark.`), undefined);
	assert.match(bodyAccounts('TLDR: nothing said') ?? '', /no "Reuse impact:" line/);
	assert.match(bodyAccounts('Reuse impact: some routes, because the recorder changed') ?? '', /no count/);
	assert.match(bodyAccounts('Reuse impact: 575') ?? '', /no reason/);
});

/** A copy of the repository's code: what a pull request's checkout holds. */
async function copyRepo(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'reuse-impact-'));
	for (const name of ['src', 'scripts', 'parts', 'package.json']) await cp(join(ROOT, name), join(dir, name), { recursive: true });
	await symlink(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
	return dir;
}

/** Runs `compare` the way CI does: exit code and output, for a base, a head and a description. */
async function gate(base: ReuseKeys, head: ReuseKeys, body: string): Promise<{ code: number; out: string }> {
	const dir = await mkdtemp(join(tmpdir(), 'reuse-gate-'));
	try {
		await writeFile(join(dir, 'base.json'), JSON.stringify(base));
		await writeFile(join(dir, 'head.json'), JSON.stringify(head));
		await writeFile(join(dir, 'body.md'), body);
		const { spawnSync } = await import('node:child_process');
		const got = spawnSync(process.execPath, [join(ROOT, 'scripts/reuse-impact.ts'), 'compare', join(dir, 'base.json'), join(dir, 'head.json'), '-', join(dir, 'body.md')], { encoding: 'utf8' });
		return { code: got.status ?? -1, out: got.stdout + got.stderr };
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}

/** Inserts a comment before the last character of the code `file` holds from `start` to `end` (its closing brace or semicolon), and returns the undo. */
async function seed(file: string, start: number, end: number): Promise<() => Promise<void>> {
	const text = await readFile(file, 'utf8');
	assert.ok(end > start + 1);
	await writeFile(file, `${text.slice(0, end - 1)}/* seeded */${text.slice(end - 1)}`);
	return () => writeFile(file, text);
}

test('a seeded edit of each convert recording kind and each check stage stales it, fails the gate without the line and passes with it; an edit no key reads passes', { timeout: 600_000 }, async () => {
	const repo = await copyRepo();
	try {
		const base = await reuseKeys(repo);
		assert.ok(Object.keys(base.convert).length > 5 && Object.keys(base.check).length > 10, 'the keys of every kind and stage are read');
		assert.ok(Object.values(base.convert).every((v) => !v.problems.length), 'every kind is keyed');

		// Unread by every key: a doc beside the code.
		await writeFile(join(repo, 'src', 'NOTES.md'), 'a note\n');
		const quiet = await gate(base, await reuseKeys(repo), 'TLDR: a note.');
		assert.equal(quiet.code, 0, quiet.out);
		assert.match(quiet.out, /nothing stored goes stale/);

		// Each convert kind: the declaration of its first recorder.
		const { recordingFacts } = (await import(join(repo, 'src/convert/record-facts.ts'))) as typeof import('../src/convert/record-facts.ts');
		for (const [kind, facts] of recordingFacts().kinds) {
			const entry = facts.entries[0];
			assert.ok(entry, `${kind} has a recorder`);
			const closure = await declarationClosure([{ file: entry.file, names: [entry.name] }]);
			const declared = closure.statements.find((st) => st.file === entry.file && st.name === entry.name);
			assert.ok(declared, `${kind}: ${entry.name} is declared in ${entry.file}`);
			const undo = await seed(entry.file, declared.start, declared.end);
			try {
				const head = await reuseKeys(repo);
				const stale = impactBetween(base, head).stale.filter((s) => s.why === 'code');
				assert.ok(stale.some((s) => s.store === 'convert' && s.name === kind), `an edit of ${entry.name} stales ${kind}`);
				assert.ok(!stale.some((s) => s.store === 'check'), `an edit of the ${kind} recorder stales no check stage`);
				const failed = await gate(base, head, 'TLDR: a recorder edit.');
				assert.equal(failed.code, 1, failed.out);
				assert.match(failed.out, new RegExp(`convert capture kind ${kind}: `));
				assert.equal((await gate(base, head, GOOD)).code, 0);
			} finally {
				await undo();
			}
		}

		// Each check stage: its producer in run.ts's liveProducers.
		const run = join(repo, 'src/check/run.ts');
		const { program } = await moduleEdges(run, await readFile(run, 'utf8'));
		const producers = (program?.body as N[]).map((s) => (s.type === 'ExportNamedDeclaration' ? s.declaration : s)).find((d: N | null) => d?.type === 'FunctionDeclaration' && d.id?.name === 'liveProducers');
		const returned = (producers?.body?.body as N[] | undefined)?.at(-1);
		assert.equal(returned?.argument?.type, 'ObjectExpression');
		const props = (returned.argument.properties as N[]).filter((p) => p.type === 'Property');
		assert.ok(props.length > 10);
		for (const prop of props) {
			const stage = prop.key.name as string;
			const undo = await seed(run, prop.value.start, prop.value.end);
			try {
				const head = await reuseKeys(repo);
				const stale = impactBetween(base, head).stale.filter((s) => s.why === 'code');
				assert.deepEqual(stale.map((s) => `${s.store} ${s.name}`), [`check ${stage}`], `an edit of the ${stage} producer stales that stage alone`);
				assert.equal((await gate(base, head, 'TLDR: a producer edit.')).code, 1);
				assert.equal((await gate(base, head, GOOD)).code, 0);
			} finally {
				await undo();
			}
		}
	} finally {
		await rm(repo, { recursive: true, force: true });
	}
});
