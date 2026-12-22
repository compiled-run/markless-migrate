// Starts one production server per version and the proxy in front of them. Both read the same Postgres. Stops only what it started.
import { execFileSync, fork, spawn } from 'node:child_process';
import { existsSync, mkdirSync, openSync } from 'node:fs';
import path from 'node:path';
import { DATA, HERE, NETWORKS, REPO, VERSIONS, WORK } from './config.mjs';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const database = (name) => `postgres://postgres@localhost:55462/${name}`;
const pictures = path.join(DATA, 'catalogue/pictures');
const secret = 'local-made-up-secret-for-tests-only';

function command({ app, name, serverPort }) {
	if (app === 'original')
		return {
			cwd: path.join(REPO, 'deploy/nextfaster/old'),
			args: ['node_modules/next/dist/bin/next', 'start', '-p', String(serverPort)],
			env: {
				DATABASE_URL: 'postgres://shop:shop@db.nextfaster.invalid/shop', LOCAL_POSTGRES_URL: database('nextfaster_old'), LOCAL_PICTURES: pictures,
				KV_REST_API_URL: 'https://kv.nextfaster.invalid', KV_REST_API_TOKEN: 'local', VERCEL_ENV: 'preview', VERCEL_BRANCH_URL: 'shop.nextfaster.invalid',
				NEXT_TELEMETRY_DISABLED: '1', NODE_OPTIONS: `--require=${path.join(REPO, 'deploy/nextfaster/local-services.cjs')}`,
			},
		};
	const build = path.join(WORK, 'port');
	return { cwd: build, args: ['server/index.mjs'], env: { DATABASE_URL: database('nextfaster_new'), PICTURES: pictures, PICTURE_CACHE: path.join(WORK, `pictures-${name}`) } };
}

export async function startServers(names) {
	const versions = VERSIONS.filter((v) => names.includes(v.name));
	const runDir = path.join(WORK, 'run');
	mkdirSync(runDir, { recursive: true });
	if (!existsSync(path.join(WORK, 'cert.pem')))
		execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-days', '30', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-keyout', path.join(WORK, 'key.pem'), '-out', path.join(WORK, 'cert.pem')], { stdio: 'ignore' });
	// The port as built now, copied, so a later build cannot change what is being measured.
	execFileSync('rsync', ['-a', '--delete', `${path.join(REPO, 'examples/nextfaster-markless/.output')}/`, `${path.join(WORK, 'port')}/`]);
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
			const log = openSync(path.join(runDir, `${version.name}.log`), 'w');
			const { cwd, args, env } = command(version);
			const child = spawn(process.execPath, args, { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: 'production', AUTH_SECRET: secret, PORT: String(version.serverPort), ...env }, stdio: ['ignore', log, log], detached: true });
			children.push(child);
			let up = false;
			for (let i = 0; i < 120 && !up && child.exitCode === null; i++) {
				up = await fetch(`http://127.0.0.1:${version.serverPort}/robots.txt`).then((r) => r.ok, () => false);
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
