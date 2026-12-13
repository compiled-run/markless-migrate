// The plan's key holds the code the plan runs, by the analyzer's declaration closure: a change to check or prefetch code
// the plan never runs keeps the plan (the whole-site run 49020514624 planned again for 1,394 s after #1023 changed the
// prefetch recorder and #1042 check's journeys), and a change to the inventory's code makes it again.
import assert from 'node:assert/strict';
import { appendFile, cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');

test("a change to check or prefetch code the plan does not run keeps the plan's key; a change to the inventory's code changes it", { timeout: 600_000 }, async () => {
	const repo = await mkdtemp(join(tmpdir(), 'plan-key-'));
	try {
		for (const name of ['src', 'scripts', 'parts', 'package.json']) await cp(join(ROOT, name), join(repo, name), { recursive: true });
		await symlink(join(ROOT, 'node_modules'), join(repo, 'node_modules'));
		const pipeline = (await import(pathToFileURL(join(repo, 'scripts/pipeline.ts')).href)) as typeof import('../scripts/pipeline.ts');
		const key = async () => pipeline.digest(await pipeline.planCodeParts(repo));
		const base = await key();
		// The key as it was: every file the plan's modules import.
		const files = async () => (await pipeline.codeClosure(pipeline.PLAN_ENTRIES.map((f) => join(repo, f)))).map((f) => f.slice(repo.length + 1));
		const importKey = async () => pipeline.digest(await pipeline.fileParts(repo, await files()));
		const importBase = await importKey();
		const reached = await files();
		for (const file of ['src/prefetch/record.ts', 'src/check/journeys.ts']) {
			assert.ok(reached.includes(file), `${file} is imported by the plan's modules`);
			await appendFile(join(repo, file), '\nexport function seededUnusedByPlan(): number {\n\treturn 1;\n}\n');
		}
		assert.notEqual(await importKey(), importBase, 'the import-closure key made the plan again for it');
		assert.equal(await key(), base, 'a change to code the plan never runs keeps its key');
		// The inventory's own code: the plan's `plan` function, found by the analyzer, a comment put inside it.
		const { declarationClosure } = (await import(pathToFileURL(join(repo, 'src/declaration-closure.ts')).href)) as typeof import('../src/declaration-closure.ts');
		const inventory = join(repo, 'src/plan/inventory.ts');
		const declared = (await declarationClosure([{ file: inventory, names: ['plan'] }])).statements.find((st) => st.file === inventory && st.name === 'plan');
		assert.ok(declared, 'plan/inventory.ts declares plan');
		const text = await readFile(inventory, 'utf8');
		await writeFile(inventory, `${text.slice(0, declared.end - 1)}/* seeded */${text.slice(declared.end - 1)}`);
		assert.notEqual(await key(), base, "a change to the inventory's code makes the plan again");
	} finally {
		await rm(repo, { recursive: true, force: true });
	}
});
