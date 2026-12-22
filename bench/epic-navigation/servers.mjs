// Starts one production server per version, each on its own copy of the seeded database, and the proxy in front of them.
// Stops only what it started.
import { fork, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { HERE, NETWORKS, VERSIONS, WORK } from './config.mjs';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function startServers(names) {
	const versions = VERSIONS.filter((v) => names.includes(v.name));
	const runDir = path.join(WORK, 'run');
	mkdirSync(runDir, { recursive: true });
	const base = parseEnv(readFileSync(path.join(WORK, 'original/.env'), 'utf8'));
	const children = [];
	const kill = () => { for (const child of children) if (child.exitCode === null && !child.killed) child.kill(); };
	// In groups of their own (a stop signal for the harness lets the sample in hand finish), so they are ended here whatever happens.
	process.on('exit', kill);
	const stop = async () => {
		kill();
		await sleep(200);
	};
	try {
		await Promise.all(versions.map(async (version) => {
			const db = path.join(runDir, `${version.name}.db`);
			for (const end of ['-wal', '-shm', '-journal']) rmSync(db + end, { force: true });
			copyFileSync(path.join(HERE, 'fixtures/seed.db'), db);
			const log = openSync(path.join(runDir, `${version.name}.log`), 'w');
			const build = path.join(WORK, 'versions', version.build);
			const env = {
				PATH: process.env.PATH, HOME: process.env.HOME,
				...base,
				NODE_ENV: 'production',
				// Images come from the app's own mock of its storage, as in its tests; no outside service is called.
				MOCKS: 'true',
				// Lifts the rate limits of both apps, as the original's own tests do.
				PLAYWRIGHT_TEST_BASE_URL: '1',
				// The example value ("your-dsn") would load Sentry into every page of the original only.
				SENTRY_DSN: '',
				DATABASE_URL: `file:${db}?connection_limit=1`,
				DATABASE_PATH: db,
				CACHE_DATABASE_PATH: path.join(runDir, `${version.name}-cache.db`),
				PORT: String(version.serverPort),
			};
			if (version.app === 'port')
				Object.assign(env, {
					IMAGE_FIXTURES_DIR: path.join(WORK, 'original/tests/fixtures/images'),
					EMAIL_FIXTURES_DIR: path.join(runDir, 'emails'),
					IMAGE_CACHE_DIR: path.join(runDir, `${version.name}-images`),
					PUBLIC_DIR: path.join(WORK, 'port/public'),
				});
			const child = spawn(process.execPath, [version.app === 'port' ? '.output/server/index.mjs' : 'index.ts'], { cwd: build, env, stdio: ['ignore', log, log], detached: true });
			children.push(child);
			let up = false;
			for (let i = 0; i < 120 && !up && child.exitCode === null; i++) {
				up = await fetch(`http://127.0.0.1:${version.serverPort}/users`).then((r) => r.ok, () => false);
				if (!up) await sleep(250);
			}
			if (!up) throw new Error(`${version.name} did not start: see ${path.join(runDir, `${version.name}.log`)}`);
		}));
		const proxy = fork(path.join(HERE, 'proxy.mjs'), [JSON.stringify({ versions, networks: NETWORKS, work: WORK })], { detached: true });
		children.push(proxy);
		const waiting = new Map();
		await new Promise((ready, failed) => {
			proxy.on('message', (message) => (message.ready ? ready() : (waiting.get(message.id)(message.answer), waiting.delete(message.id))));
			proxy.on('exit', (code) => failed(new Error(`the proxy stopped (${code})`)));
		});
		let id = 0;
		const ask = (command, version, network) => new Promise((done) => { waiting.set(++id, done); proxy.send({ id, command, version, network }); });
		return { versions, stop, ask };
	} catch (error) {
		await stop();
		throw error;
	}
}
