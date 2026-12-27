// check --reuse on two builds of a Markless port fixture that differ by one seeded part defect: the dialog part's Close button
// no longer closes its dialog. The old side is the same page built with React and Radix. The page that uses the part serves
// other code, so its key is new and the defect is reported; a page that does not use it serves the same HTML, files and code,
// so its kept result stands (or, picked by the audit, is checked in full and found the same).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import type { Report } from '../../src/check/types.ts';
import { ROOT, type App } from './harness.ts';
import { buildFixture, startStatic } from '../ports/servers.ts';

function freePort(): Promise<number> {
	return new Promise((resolve, reject) => {
		const server = createServer();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			server.close(() => (typeof address === 'object' && address ? resolve(address.port) : reject(new Error('no port'))));
		});
	});
}

function run(cmd: string, args: readonly string[], cwd: string, ok: readonly number[] = [0]): Promise<string> {
	return new Promise((resolve, reject) => {
		const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
		let output = '';
		child.stdout.on('data', (chunk) => (output += chunk));
		child.stderr.on('data', (chunk) => (output += chunk));
		child.on('exit', (code) => (ok.includes(code ?? -1) ? resolve(output) : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}:\n${output.slice(-4000)}`))));
	});
}

// A page beside the dialogs that uses no part: what it serves does not change with the dialog part.
const PLAIN = `import { state } from '@markless/core';

export default function Plain() @{
	let count = state(0);

	<main class="p-8">
		<h1 class="text-2xl font-semibold">Plain page</h1>
		<p>Clicks: <output>{count}</output></p>
		<button type="button" onClick={() => count++}>Count</button>
	</main>
}
`;

/**
 * The radix-dialog fixture with its own copy of the parts beside it, as in the repository (the dialog part seeded with
 * `defect` when given), and a plain page, built where every build of this test is built (a build names its modules by where
 * they are, as CI builds every port in one checkout), its output then moved to a folder of its own.
 */
async function buildPort(name: string, defect?: { find: string; replace: string }): Promise<string> {
	const source = join(ROOT, 'fixtures/radix-dialog-markless');
	const root = join(ROOT, '.mutants', 'reuse-build');
	await rm(root, { recursive: true, force: true });
	await mkdir(join(root, 'src/library'), { recursive: true });
	await cp(join(ROOT, 'src/library/ports'), join(root, 'src/library/ports'), { recursive: true });
	const dir = join(root, 'fixtures/radix-dialog-markless');
	await cp(source, dir, { recursive: true, filter: (path) => !/\/(node_modules|\.output|\.migrate)(\/|$)/.test(path.slice(source.length)) });
	await symlink(join(source, 'node_modules'), join(dir, 'node_modules'));
	await writeFile(join(dir, 'pages/plain.tsrx'), PLAIN);
	if (defect) {
		const file = join(root, 'src/library/ports/radix-ui-react-dialog/dialog.tsrx');
		const text = await readFile(file, 'utf8');
		assert.ok(text.includes(defect.find), `${defect.find} not in the dialog part`);
		await writeFile(file, text.replace(defect.find, defect.replace));
	}
	await run(join(dir, 'node_modules/.bin/vp'), ['build'], dir);
	const out = join(ROOT, '.mutants', `reuse-${name}`);
	await rm(out, { recursive: true, force: true });
	await mkdir(out, { recursive: true });
	await cp(join(dir, '.output'), join(out, '.output'), { recursive: true });
	await cp(join(dir, 'package.json'), join(out, 'package.json'));
	return out;
}

/** A built port served by its Nitro node server, on `at` when given. */
async function serve(dir: string, at?: number): Promise<App & { dir: string }> {
	at ??= await freePort();
	const child = spawn(process.execPath, [join(dir, '.output/server/index.mjs')], { cwd: dir, stdio: 'ignore', env: { ...process.env, PORT: String(at), HOST: '127.0.0.1' } });
	const origin = `http://127.0.0.1:${at}`;
	for (const deadline = Date.now() + 30_000; ; ) {
		if (await fetch(origin).then((r) => r.body?.cancel().then(() => true), () => false)) break;
		if (Date.now() > deadline || child.exitCode !== null) throw new Error(`the Markless server did not start (${child.exitCode})`);
		await new Promise((done) => setTimeout(done, 100));
	}
	return { origin, dir, stop: () => new Promise<void>((done) => (child.exitCode !== null ? done() : (child.once('exit', () => done()), child.kill()))) };
}

const ROUTES = ['/', '/plain'];
// 1: a red route; 4: a partial run (two routes of a site) that is green.
const CHECK_EXITS = [0, 1, 4];
// What the test needs of a check: the routes' own stages, and nothing measured at the run's level.
const FLAGS = ['--no-load', '--no-navigation', '--no-embeds', '--no-touch', '--no-media', '--no-probes', '--no-motion', '--no-behaviours', '--no-shortcuts', '--no-long-press', '--no-feel', '--no-reentry', '--no-layer-drag', '--no-responsiveness', '--every-dimension', '--concurrency', '2'];

describe('check --reuse on a port rebuilt with one seeded part defect', () => {
	let old: App;
	let goodDir: string;
	let defectDir: string;
	let store: string;
	// The new side is served on one address for both checks, as a deploy is: what a page renders of its own address counts.
	let newPort: number;

	before(async () => {
		// One build after the other: the two copies share the fixture's node_modules, and a build writes its caches there.
		// The original: the same page built with React and Radix itself (fixtures/radix-dialog-react).
		const react = join(ROOT, 'fixtures/radix-dialog-react');
		await buildFixture(react, 'dist/index.html', ['vite', 'build']);
		old = await startStatic(join(react, 'dist'));
		goodDir = await buildPort('good');
		newPort = await freePort();
		defectDir = await buildPort('defect', { find: 'if (event.defaultPrevented) return;\n\t\t\td.setOpen(false);\n', replace: 'if (event.defaultPrevented) return;\n' });
		store = await mkdtemp(join(tmpdir(), 'reuse-seeded-'));
	});

	after(() => old?.stop());

	/** One check of the routes, the good build as the old side, with the reuse store, in the new build's folder. */
	async function check(dir: string): Promise<{ report: Report; output: string }> {
		const port = await serve(dir, newPort);
		try {
		const closures = (await run('find', [join(port.dir, '.output'), '-name', 'interaction-closures.json'], port.dir)).trim().split('\n')[0]!;
		assert.ok(closures, 'the build writes its interaction closures');
		const output = await run(process.execPath, [join(ROOT, 'src/cli.ts'), 'check', '--old', old.origin, '--new', port.origin, ...ROUTES.flatMap((r) => ['--route', r]), '--reuse', store, '--closures', closures, '--audit-seed', 'seeded', ...FLAGS], port.dir, CHECK_EXITS);
		return { report: JSON.parse(await readFile(join(port.dir, '.migrate/report.json'), 'utf8')) as Report, output };
		} finally {
			await port.stop();
		}
	}
	const findings = (report: Report, route: string) => report.routes.find((r) => r.route === route)!.failures.map((f) => `${f.dimension} | ${f.check}`).sort();

	test('the defect is reported on the page that uses the part, and the page that does not keeps its result', async () => {
		const first = await check(goodDir);
		assert.match(first.output, /--reuse: 0 routes ship what they shipped/);
		const second = await check(defectDir);
		// The page with the dialogs serves other code: it is checked, and the Close button that no longer closes is reported.
		const added = findings(second.report, '/').filter((f) => !findings(first.report, '/').includes(f));
		assert.ok(added.some((f) => f.startsWith('behaviour |')), `the seeded defect is reported:\n${added.join('\n')}\n${second.output}`);
		// The plain page loads byte-identical HTML, files and code: its kept result stands, or the audit checked it in full and found it the same.
		const plain = second.report.routes.find((r) => r.route === '/plain')!;
		assert.ok(plain.reused || second.report.audit?.checked.includes('/plain'), second.output);
		assert.deepEqual(findings(second.report, '/plain'), findings(first.report, '/plain'));
		assert.deepEqual(second.report.audit?.differing ?? [], []);
	});
});
