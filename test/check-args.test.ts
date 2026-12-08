import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { optionsKey } from '../src/check/check-args.ts';

test("a route's options key changes with what it is checked with, and not with where, how fast or in what order", async () => {
	const dir = await mkdtemp(join(tmpdir(), 'check-args-'));
	const site = join(dir, 'site.json');
	await writeFile(site, '{"routes":["/a","/b"]}');
	const base = ['--old', 'http://localhost:4000', '--new', 'http://127.0.0.1:3000', '--control-webkit', '--busy-cpu', '--server-clock', '--site-targets', site];
	const key = optionsKey(base);
	// What check.yml's shard runs, against what the pipeline's selection names.
	assert.equal(optionsKey(['--old', 'http://localhost:4000', '--new', 'http://127.0.0.1:3000', '--targets', join(dir, 'shard-3.json'), '--site-targets', site, '--layout-survey', join(dir, 'survey.json'), '--concurrency', '2', '--timeout', '1800', '--control-webkit', '--busy-cpu', '--server-clock', '--reuse', '.migrate/reuse', '--closures', join(dir, 'c.json'), '--original', join(dir, 'dataset'), '--audit-seed', 'x']), key);
	assert.equal(optionsKey([...base].reverse().reverse()), key);
	assert.equal(optionsKey(['--busy-cpu', ...base.filter((a) => a !== '--busy-cpu')]), key, 'order does not count');
	assert.notEqual(optionsKey(base.filter((a) => a !== '--busy-cpu')), key);
	assert.notEqual(optionsKey([...base, '--no-touch']), key);
	assert.notEqual(optionsKey([...base, '--journey-budget', '90']), key);
	assert.notEqual(optionsKey(base.map((a) => (a === 'http://localhost:4000' ? 'http://localhost:4100' : a))), key);
	const moved = join(dir, 'moved.json');
	await writeFile(moved, '{"routes":["/a","/b"]}');
	assert.equal(optionsKey(base.map((a) => (a === site ? moved : a))), key, 'the site targets count by what they hold');
	await writeFile(moved, '{"routes":["/a","/b","/c"]}');
	assert.notEqual(optionsKey(base.map((a) => (a === site ? moved : a))), key);
});
