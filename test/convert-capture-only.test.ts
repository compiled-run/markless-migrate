// convert --capture-only: the old pages are captured into .migrate/convert and no page is written; a later full convert
// of the same app takes its pages from those captures without loading them from the old site again.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, test } from 'node:test';
import { convert } from '../src/convert/index.ts';
import { visitFile } from '../src/convert/record-key.ts';
import { auditCompare } from '../scripts/pipeline.ts';

// Recordings are read back only for a named old site (record-key.ts): this one is the server below.
process.env.MIGRATE_ORIGINAL_ID = 'capture-only-fixture';

const PAGES: Record<string, string> = {
	'/': '<!doctype html><html lang="en"><head><title>Home</title></head><body><main><h1>Home</h1><a href="/about">About</a></main></body></html>',
	'/about': '<!doctype html><html lang="en"><head><title>About</title></head><body><main><h1>About</h1><a href="/">Home</a></main></body></html>',
};

let server: Server;
let origin: string;
const loads: string[] = [];
before(async () => {
	server = createServer((req, res) => {
		const path = new URL(req.url ?? '/', 'http://x').pathname;
		const page = PAGES[path];
		// A browser's load: the plain request convert keys a page's recordings with is not one.
		if (page && req.headers['user-agent'] !== 'node') loads.push(path);
		res.writeHead(page ? 200 : 404, { 'content-type': 'text/html' }).end(page ?? '<!doctype html><title>Not found</title>');
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

test('convert --capture-only captures every route and writes no page; the full convert after it loads no page again', async () => {
	const app = await mkdtemp(join(tmpdir(), 'capture-only-'));
	try {
		await mkdir(join(app, '.migrate'), { recursive: true });
		await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: Object.keys(PAGES).map((route) => ({ route, status: 200 })) }));
		await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'capture-only', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		const only = Object.keys(PAGES);
		const captured = await convert({ old: origin, app, only, reveal: false, captureOnly: true });
		assert.deepEqual(captured.routes, []);
		assert.equal(existsSync(join(app, 'pages')), false, 'no page is written');
		assert.equal((await readdir(join(app, '.migrate', 'convert', 'captures'))).length, only.length);
		const costs = await Promise.all((await readdir(join(app, '.migrate', 'convert', 'costs'))).map(async (f) => JSON.parse(await readFile(join(app, '.migrate', 'convert', 'costs', f), 'utf8')) as { route: string; seconds: number }));
		assert.deepEqual(costs.map((c) => c.route).sort(), [...only].sort(), "each page's capture time, for the next run's shards to be packed by");
		assert.ok(costs.every((c) => Number.isInteger(c.seconds) && c.seconds >= 0));
		const before = loads.length;
		assert.ok(before >= only.length);
		const report = await convert({ old: origin, app, only, reveal: false });
		assert.deepEqual(report.routes.map((r) => r.route).sort(), [...only].sort());
		assert.equal(loads.length, before, 'every page came from the captures');
	} finally {
		await rm(app, { recursive: true, force: true });
	}
});

test('with controls used, a kind of several recorders is kept by recorder, and a convert after it records nothing again', { timeout: 600_000 }, async () => {
	const app = await mkdtemp(join(tmpdir(), 'capture-recorders-'));
	try {
		await mkdir(join(app, '.migrate'), { recursive: true });
		await writeFile(join(app, '.migrate', 'inventory.json'), JSON.stringify({ origin, routes: Object.keys(PAGES).map((route) => ({ route, status: 200 })) }));
		await writeFile(join(app, 'package.json'), JSON.stringify({ name: 'capture-recorders', private: true, type: 'module', dependencies: {} }));
		await writeFile(join(app, '.migrate', 'libraries.json'), JSON.stringify({ libraries: [] }));
		const only = Object.keys(PAGES);
		await convert({ old: origin, app, only, captureOnly: true });
		const store = join(app, '.migrate', 'convert');
		const kinds = (await readdir(store, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
		assert.ok(kinds.includes('toggles.captureToggles') && kinds.includes('reveals.captureRouteReveals'), kinds.join());
		assert.ok(!kinds.includes('toggles') && !kinds.includes('reveals'), 'no recording is kept under a kind of several recorders as a whole');
		const files = async () => (await readdir(store, { recursive: true })).filter((f) => !f.startsWith('visits') && !f.startsWith('costs')).sort();
		const kept = await files();
		const before = loads.length;
		await convert({ old: origin, app, only, captureOnly: true });
		assert.equal(loads.length - before, 0, 'no page is loaded again');
		assert.deepEqual(await files(), kept, 'no recording is made again');
		// The reuse audit: the same routes recorded again from nothing match the kept recordings file for file.
		const again = await mkdtemp(join(tmpdir(), 'capture-recorders-again-'));
		try {
			await mkdir(join(again, '.migrate'), { recursive: true });
			for (const f of ['inventory.json', 'libraries.json']) await writeFile(join(again, '.migrate', f), await readFile(join(app, '.migrate', f)));
			await writeFile(join(again, 'package.json'), await readFile(join(app, 'package.json')));
			await convert({ old: origin, app: again, only, captureOnly: true });
			// The prefetch recorder keeps when each request started and ended: two recordings of a frozen page differ in those
			// bytes. The audit then converts both and compares what is emitted, which is what a recording is for.
			const differ = await auditCompare(join(again, '.migrate', 'convert'), store, only, visitFile);
			assert.ok(differ.every((d) => d.split(' ')[1] === 'prefetch'), differ.join('\n'));
			await convert({ old: origin, app, only });
			await convert({ old: origin, app: again, only });
			// What is emitted, not convert's own state (.migrate: the recordings and the facts they hold, timings and all).
			for (const dir of [app, again]) await rename(join(dir, '.migrate'), join(dir, '..', `${basename(dir)}.state`));
			try {
				const diff = spawnSync(process.execPath, [join(import.meta.dirname, '../scripts/convert-diff.ts'), again, app], { encoding: 'utf8' });
				assert.equal(diff.status, 0, diff.stdout + diff.stderr);
			} finally {
				for (const dir of [app, again]) await rename(join(dir, '..', `${basename(dir)}.state`), join(dir, '.migrate'));
			}
		} finally {
			await rm(again, { recursive: true, force: true });
		}
	} finally {
		await rm(app, { recursive: true, force: true });
	}
});
