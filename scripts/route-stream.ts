// Uploads each route's verdict as its own artifact the moment the check writes it, so a run's results can be read while it
// runs, and a shard stopped at its step limit or cancelled has still handed over every route it finished.
//
// `watch <.migrate dir> <artifact name prefix> <stop file>` polls <.migrate dir>/check-progress (check writes a route's
// result there as the route finishes, src/check/progress.ts) and uploads each new result as `<prefix>-<n>`: one verdict.json
// of `{ route, role?, result }`, the result as the report would mark it when the check kept that (`judged`), else as written.
// When <stop file> exists it uploads what is left, writes <stop file>.done and exits.
//
// It runs in the background beside the Check step, started by .github/actions/route-stream, the only way a step can hand it
// the job's artifact credentials (ACTIONS_RUNTIME_TOKEN and ACTIONS_RESULTS_URL, given to actions and not to `run` steps).
// The upload speaks to the same artifact service as actions/upload-artifact v4: create the artifact, put its zip to the
// signed URL it returns, finalize it with its size and SHA-256.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';

/** One file in a zip, stored (artifact downloads unzip what was uploaded). */
export function zipOne(name: string, data: Buffer): Buffer {
	const file = Buffer.from(name, 'utf8');
	const crc = crc32(data);
	const local = Buffer.alloc(30);
	local.writeUInt32LE(0x04034b50, 0);
	local.writeUInt16LE(20, 4);
	local.writeUInt16LE(0x0800, 6);
	local.writeUInt32LE(crc, 14);
	local.writeUInt32LE(data.length, 18);
	local.writeUInt32LE(data.length, 22);
	local.writeUInt16LE(file.length, 26);
	const central = Buffer.alloc(46);
	central.writeUInt32LE(0x02014b50, 0);
	central.writeUInt16LE(20, 4);
	central.writeUInt16LE(20, 6);
	central.writeUInt16LE(0x0800, 8);
	central.writeUInt32LE(crc, 16);
	central.writeUInt32LE(data.length, 20);
	central.writeUInt32LE(data.length, 24);
	central.writeUInt16LE(file.length, 28);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(1, 8);
	end.writeUInt16LE(1, 10);
	end.writeUInt32LE(central.length + file.length, 12);
	end.writeUInt32LE(local.length + file.length + data.length, 16);
	return Buffer.concat([local, file, data, central, file, end]);
}

/** The workflow run's and job's ids on the artifact service, from the runtime token's `Actions.Results:<run>:<job>` scope. */
export function backendIds(token: string): { workflow_run_backend_id: string; workflow_job_run_backend_id: string } {
	const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { scp?: string };
	const scope = (claims.scp ?? '').split(' ').map((s) => s.split(':')).find((parts) => parts[0] === 'Actions.Results' && parts.length === 3);
	if (!scope) throw new Error('the runtime token has no Actions.Results scope');
	return { workflow_run_backend_id: scope[1]!, workflow_job_run_backend_id: scope[2]! };
}

export interface ArtifactService {
	upload(name: string, file: string, data: Buffer): Promise<void>;
}

/** The job's artifact service, from the credentials the runner gives an action. */
export function artifactService(env: NodeJS.ProcessEnv, retentionDays: number): ArtifactService {
	const token = env.ACTIONS_RUNTIME_TOKEN;
	const base = env.ACTIONS_RESULTS_URL;
	if (!token || !base) throw new Error('no ACTIONS_RUNTIME_TOKEN or ACTIONS_RESULTS_URL: start this from an action (.github/actions/route-stream)');
	const ids = backendIds(token);
	const twirp = async (method: string, body: object): Promise<Record<string, unknown>> => {
		const response = await fetch(new URL(`twirp/github.actions.results.api.v1.ArtifactService/${method}`, base.endsWith('/') ? base : `${base}/`), { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ ...ids, ...body }) });
		const text = await response.text();
		if (!response.ok) throw new Error(`${method}: ${response.status} ${text.slice(0, 200)}`);
		return JSON.parse(text) as Record<string, unknown>;
	};
	// The repository's own limit, when the runner says it, caps what is asked for.
	const days = Math.min(retentionDays, Number(env.GITHUB_RETENTION_DAYS) || retentionDays);
	return {
		async upload(name, file, data) {
			const zip = zipOne(file, data);
			const created = await twirp('CreateArtifact', { name, version: 4, expires_at: new Date(Date.now() + days * 86_400_000).toISOString() });
			const url = created.signed_upload_url;
			if (created.ok !== true || typeof url !== 'string') throw new Error(`CreateArtifact: no upload URL for ${name}`);
			const put = await fetch(url, { method: 'PUT', headers: { 'x-ms-blob-type': 'BlockBlob', 'content-type': 'application/zip' }, body: new Uint8Array(zip) });
			if (!put.ok) throw new Error(`upload of ${name}: ${put.status} ${(await put.text()).slice(0, 200)}`);
			const done = await twirp('FinalizeArtifact', { name, size: String(zip.length), hash: `sha256:${createHash('sha256').update(zip).digest('hex')}` });
			if (done.ok !== true) throw new Error(`FinalizeArtifact: ${name} was not finalized`);
		},
	};
}

/** One route's verdict as the stream uploads it, from a progress file's text. */
export function verdictOf(text: string): { route: string; role?: string; result: unknown } | undefined {
	try {
		const saved = JSON.parse(text) as { route?: string; role?: string; result?: unknown; judged?: unknown };
		const result = saved.judged ?? saved.result;
		return typeof saved.route === 'string' && result ? { route: saved.route, ...(saved.role ? { role: saved.role } : {}), result } : undefined;
	} catch {
		return undefined;
	}
}

/**
 * Uploads every progress file under `dir` not uploaded yet (or rewritten since), as `<prefix>-<n>`. A failed upload is tried
 * again on the next pass. Returns how many were uploaded and how many failed.
 */
export async function pass(dir: string, prefix: string, service: ArtifactService, sent: Map<string, number>, next: { n: number }, log: (line: string) => void): Promise<{ uploaded: number; failed: number }> {
	const root = join(dir, 'check-progress');
	if (!existsSync(root)) return { uploaded: 0, failed: 0 };
	let uploaded = 0;
	let failed = 0;
	for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
		if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
		const path = join(entry.parentPath, entry.name);
		const at = (await stat(path).catch(() => undefined))?.mtimeMs;
		if (at === undefined || sent.get(path) === at) continue;
		const verdict = verdictOf(await readFile(path, 'utf8').catch(() => ''));
		if (!verdict) continue;
		const name = `${prefix}-${next.n}`;
		try {
			await service.upload(name, 'verdict.json', Buffer.from(JSON.stringify(verdict)));
			next.n++;
			sent.set(path, at);
			uploaded++;
			log(`${new Date().toISOString()} uploaded ${name}: ${verdict.role ? `${verdict.route} as ${verdict.role}` : verdict.route}`);
		} catch (error) {
			failed++;
			log(`${new Date().toISOString()} ${verdict.route} not uploaded yet: ${(error as Error).message}`);
		}
	}
	return { uploaded, failed };
}

async function main(): Promise<void> {
	const [command, dir, prefix, stop] = process.argv.slice(2);
	if (command !== 'watch' || !dir || !prefix || !stop) {
		console.error('usage: route-stream.ts watch <.migrate dir> <artifact name prefix> <stop file>');
		process.exit(2);
	}
	const log = (line: string) => console.log(line);
	const service = artifactService(process.env, 14);
	const sent = new Map<string, number>();
	const next = { n: 1 };
	const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
	for (;;) {
		const stopping = existsSync(stop);
		let { failed } = await pass(dir, prefix, service, sent, next, log);
		// The last pass: an upload that failed gets two more tries before the stream stops.
		for (let retry = 0; stopping && failed && retry < 2; retry++) {
			await wait(5_000);
			({ failed } = await pass(dir, prefix, service, sent, next, log));
		}
		if (stopping) break;
		await wait(10_000);
	}
	await writeFile(`${stop}.done`, `${next.n - 1}\n`);
	log(`${new Date().toISOString()} stopped: ${next.n - 1} verdicts uploaded`);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
