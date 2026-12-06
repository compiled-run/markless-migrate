// A whole-site check on machines you own instead of hosted runners (docs/check-hosts.md): the same `check` as each check.yml
// shard runs, with the same flags, dealt over every lane of every host by a queue on this machine, then joined by the merge
// job's own steps (scripts/check-shards.ts merge, join-old, keep, gate, uploaded).
//
//   node scripts/check-hosts.ts run --hosts <host[:lanes]>,... --build <url of the port's .tar.gz> --out <dir>
//        [--site shadcn-ui] [--app examples/shadcn-ui-markless] [--targets deploy/<site>/check-targets.json] [--original <id>]
//        [--earlier <report.json or route-times.json>]... [--batch-minutes 40] [--old-workers 2] [--cores 4] [--gb 8]
//        [--survey-slices 8] [--flags '<extra check flags>'] [--reuse-from <dir>] [--keep]
//
// A host is `local` (this machine) or an ssh destination; each host serves both sides itself (scripts/check-host.sh serve)
// and runs `lanes` jobs at once, each through ~/.claude/bin/heavy there. Nothing here listens for GitHub: no pull request,
// fork or workflow can start a job on a host. Exits 0 when every route was checked to the end, 1 otherwise.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, cpSync, rmSync } from 'node:fs';
import { hostname } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { costsOf, estimatesOf, sliceLong, split, SLICED_SHARD } from './check-shards.ts';
import { SHARD_CHECK } from '../src/check/ci-settings.ts';

interface Targets {
	routes: string[];
	endpoints?: string[];
	redirects?: string[];
	unchecked?: unknown[];
}

interface Host {
	readonly name: string;
	readonly lanes: number;
	readonly local: boolean;
	/** The run's folder on that host. */
	dir: string;
}

type Kind = 'survey' | 'check' | 'explore' | 'replay' | 'finish' | 'busy';

interface Job {
	readonly id: string;
	readonly kind: Kind;
	readonly targets: Targets;
	/** The shard number the merge reads its report under (check-<shard>), for check and finish jobs and a sliced route's parts. */
	readonly shard?: number;
	readonly slice?: string;
	readonly after: readonly string[];
	state: 'waiting' | 'running' | 'done' | 'failed';
	host?: string;
	startedAt?: number;
	endedAt?: number;
	error?: string;
	/** How many times a lane has started it: a lost job is run once more. */
	attempts?: number;
}

const REPO_ROOT = resolve(import.meta.dirname, '..');
const UNTIMED_ROUTE_S = 1385;

/** `<host>` or `<host>:<lanes>`, comma separated; `localhost` (or `local`, or this machine's name) runs here without ssh. */
export function parseHosts(spec: string, here = hostname().split('.')[0]!): Host[] {
	return spec.split(',').filter(Boolean).map((part) => {
		const [name, lanes] = part.split(':') as [string, string | undefined];
		const n = lanes === undefined ? 1 : Number(lanes);
		if (!Number.isInteger(n) || n < 1) throw new Error(`--hosts: ${part} needs a whole number of lanes of at least 1`);
		return { name, lanes: n, local: name === 'local' || name === 'localhost' || name.split('.')[0] === here, dir: '' };
	});
}

/** A bash command line with each argument quoted. */
const sh = (args: readonly string[]) => args.map((a) => `'${a.replaceAll("'", `'\\''`)}'`).join(' ');

/**
 * ssh that notices a dead link: a connection that cannot be made in 20 s fails, and one that stops answering for a minute
 * (4 keepalives 15 s apart) is closed, so no call waits on a host that has gone.
 */
export const SSH_OPTIONS = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4'];

/** What a call that ran out of time exits with, as timeout(1) does. */
const TIMED_OUT = 124;

/**
 * Runs a shell command on the host (a login shell over ssh, so node, pnpm and heavy are on its PATH), with stdin from `input`.
 * Every call has a deadline (10 minutes unless given): past it the command is killed and the call exits 124, so no call waits forever.
 */
export function onHost(host: Host, command: string, opts: { input?: NodeJS.ReadableStream; out?: NodeJS.WritableStream; quiet?: boolean; deadlineMs?: number } = {}): Promise<{ code: number; text: string }> {
	// zsh lowers what it puts in the background by 5 (BG_NICE), which would leave a nohup job below the host's other work.
	const [bin, args] = host.local ? ['bash', ['-c', command]] : ['ssh', [...SSH_OPTIONS, host.name, `zsh -lc ${sh([`setopt no_bg_nice; ${command}`])}`]];
	return new Promise((done) => {
		const child = spawn(bin as string, args as string[], { stdio: [opts.input ? 'pipe' : 'ignore', 'pipe', 'pipe'] });
		let text = '';
		let late = false;
		const timer = setTimeout(() => {
			late = true;
			child.kill('SIGKILL');
		}, opts.deadlineMs ?? 10 * 60_000);
		if (opts.input) {
			opts.input.pipe(child.stdin!);
			child.stdin!.on('error', () => {});
		}
		if (opts.out) child.stdout!.pipe(opts.out);
		else child.stdout!.on('data', (d: Buffer) => (text += d));
		child.stderr!.on('data', (d: Buffer) => {
			text += d;
			if (!opts.quiet) process.stderr.write(`[${host.name}] ${d}`);
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			done(late ? { code: TIMED_OUT, text: `${text}timed out after ${Math.round((opts.deadlineMs ?? 600_000) / 1000)} s` } : { code: code ?? 1, text });
		});
	});
}

/** How long copying a job's folder either way may take: a check's kept results are a few hundred MB at most. */
const COPY_DEADLINE_MS = 20 * 60_000;

/** A local folder's contents into a folder on the host. */
async function push(host: Host, from: string, to: string): Promise<void> {
	const tar = spawn('tar', ['-cf', '-', '-C', from, '.'], { stdio: ['ignore', 'pipe', 'inherit'] });
	const r = await onHost(host, `mkdir -p ${sh([to])} && tar -xf - -C ${sh([to])}`, { input: tar.stdout!, deadlineMs: COPY_DEADLINE_MS });
	if (r.code) {
		tar.kill('SIGKILL');
		throw new Lost(`copying ${from} to ${host.name}:${to} failed: ${r.text.trim()}`);
	}
}

/** A folder on the host into a local folder. The local tar gets a minute after the copy ends to finish writing, then is stopped. */
export async function pull(host: Host, from: string, to: string, deadlineMs = COPY_DEADLINE_MS): Promise<void> {
	mkdirSync(to, { recursive: true });
	const untar = spawn('tar', ['-xf', '-', '-C', to], { stdio: ['pipe', 'inherit', 'inherit'] });
	// Listened for before anything is read: tar can be done before the ssh command returns, and a missed close never comes.
	const unpacked = new Promise((done) => untar.on('close', done));
	untar.stdin!.on('error', () => {});
	const r = await onHost(host, `[ ! -d ${sh([from])} ] || tar -cf - -C ${sh([from])} .`, { out: untar.stdin!, deadlineMs });
	const grace = setTimeout(() => untar.kill('SIGKILL'), 60_000);
	await unpacked;
	clearTimeout(grace);
	if (r.code) throw new Lost(`copying ${host.name}:${from} back failed: ${r.text.trim()}`);
}

/** The dispatcher lost track of a job (its host stopped answering, a copy failed, or its process went without an exit status), as against a job that ran and failed. */
export class Lost extends Error {}

/**
 * Runs a long command on the host apart from this connection (nohup), and polls for its exit status: a dropped ssh session
 * or a dispatcher machine that loses the network for a while does not stop a job. Each poll also asks whether the job's process
 * is still there, so one that went without writing its status (the host restarted, something killed it) is lost at the next
 * poll, not waited on. Gives up (lost) after 30 minutes of failed polls.
 */
export async function detached(host: Host, command: string, dir: string, opts: { pollMs?: number; unreachableMs?: number } = {}): Promise<{ code: number; text: string }> {
	const q = (p: string) => sh([`${dir}/${p}`]);
	const started = await onHost(host, `rm -f ${q('exit')} ${q('pid')}; nohup bash -c ${sh([`${command}; echo $? > ${q('exit')}`])} > ${q('job.log')} 2>&1 < /dev/null & echo $! > ${q('pid')}; echo started`, { quiet: true, deadlineMs: 2 * 60_000 });
	if (!started.text.includes('started')) throw new Lost(`could not start on ${host.name}: ${started.text.trim()}`);
	let failingSince = 0;
	for (;;) {
		await new Promise((r) => setTimeout(r, opts.pollMs ?? 20_000));
		// The status is read again after the process is found gone: it may have written it between the two looks.
		const r = await onHost(host, `cat ${q('exit')} 2>/dev/null || { kill -0 "$(cat ${q('pid')})" 2>/dev/null && echo running; } || cat ${q('exit')} 2>/dev/null || echo gone`, { quiet: true, deadlineMs: 2 * 60_000 });
		if (r.code) {
			failingSince ||= Date.now();
			if (Date.now() - failingSince > (opts.unreachableMs ?? 30 * 60_000)) throw new Lost(`${host.name} unreachable for ${Math.round((opts.unreachableMs ?? 1_800_000) / 60_000)} minutes: ${r.text.trim()}`);
			continue;
		}
		failingSince = 0;
		if (/^gone\s*$/m.test(r.text)) throw new Lost(`the job's process on ${host.name} went without an exit status`);
		const code = /^(\d+)\s*$/m.exec(r.text)?.[1];
		if (code === undefined) continue;
		const tail = await onHost(host, `tail -n 5 ${q('job.log')}`, { quiet: true, deadlineMs: 2 * 60_000 });
		return { code: Number(code), text: tail.text };
	}
}

/**
 * What becomes of a job when its run ends. A job whose files came back is done when it exited 0, or when the dispatcher lost
 * track of it after it finished (its files are the result); a job that ran and exited otherwise failed; a lost job with no
 * files is run again once, then reported failed.
 */
export function settle(job: Pick<Job, 'attempts'>, end: { exit?: number; returned: boolean; lost?: string }): { state: 'done' | 'failed' | 'waiting'; error?: string } {
	if (end.exit === 0 && end.returned) return { state: 'done' };
	if (end.exit !== undefined && end.exit !== 0) return { state: 'failed', error: `exit ${end.exit}` };
	if (end.returned && end.lost) return { state: 'done' };
	const why = end.lost ?? 'exited 0 but brought nothing back';
	return (job.attempts ?? 1) < 2 ? { state: 'waiting', error: `lost, run again: ${why}` } : { state: 'failed', error: `lost twice: ${why}` };
}

const git = (args: string[]) => new Promise<string>((done, fail) => {
	const child = spawn('git', args, { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
	let out = '';
	child.stdout.on('data', (d: Buffer) => (out += d));
	child.on('close', (code) => (code ? fail(new Error(`git ${args.join(' ')} exited ${code}`)) : done(out.trim())));
});

const run = (bin: string, args: string[], cwd = REPO_ROOT) => new Promise<{ code: number; out: string }>((done) => {
	const child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'] });
	let out = '';
	child.stdout.on('data', (d: Buffer) => (out += d));
	child.on('close', (code) => done({ code: code ?? 1, out }));
});

/** Each route's newest time in the earlier reports or route-times files given, newest first. */
function earlierTimes(files: readonly string[]) {
	type Timed = Parameters<typeof estimatesOf>[0][number];
	const runs = files.map((f) => (JSON.parse(readFileSync(f, 'utf8')) as { routes?: Timed[] }).routes ?? []).filter((r) => r.length);
	const seen = new Set<string>();
	const newest = runs.flat().filter((r) => !seen.has(r.route) && seen.add(r.route));
	return { costs: runs.length ? costsOf(...runs) : undefined, estimates: estimatesOf(newest) };
}

/**
 * The run's jobs: the layout survey in slices, then the routes in batches of about `batchMinutes` of earlier-run time each
 * (check-shards.ts split, as check.yml packs its shards), and each route longer than three quarters of a route's limit
 * explored, replayed in slices and finished as check.yml's slice jobs do.
 */
export function planJobs(site: Targets, opts: { lanes: number; batchMinutes: number; timeoutSeconds: number; surveySlices: number; survey: boolean; earlier: ReturnType<typeof earlierTimes>; only?: readonly string[]; busyApart?: boolean }): Job[] {
	// The survey always covers the whole site (every check picks layout owners from it); --only narrows what is checked.
	const targets: Targets = opts.only ? { routes: site.routes.filter((r) => opts.only!.includes(r)), endpoints: [], redirects: [], unchecked: [] } : site;
	const jobs: Job[] = [];
	const surveyIds: string[] = [];
	if (opts.survey) {
		for (const [i, slice] of split(site, opts.surveySlices).entries()) {
			if (!slice.routes.length) continue;
			surveyIds.push(`survey-${i + 1}`);
			jobs.push({ id: `survey-${i + 1}`, kind: 'survey', targets: { routes: slice.routes, endpoints: [], redirects: [], unchecked: [] }, after: [], state: 'waiting' });
		}
	}
	const { kept, sliced } = sliceLong(targets, opts.earlier.estimates, opts.timeoutSeconds * 1000);
	const lone = { endpoints: [], redirects: [], unchecked: [] };
	for (const r of sliced) {
		const base = `slice-${r.shard}`;
		jobs.push({ id: `${base}-explore`, kind: 'explore', targets: { routes: [r.route], ...lone }, shard: r.shard, after: surveyIds, state: 'waiting' });
		for (let i = 1; i <= r.slices; i++) jobs.push({ id: `${base}-part-${i}`, kind: 'replay', targets: { routes: [r.route], ...lone }, shard: r.shard, slice: `${i}/${r.slices}`, after: [`${base}-explore`], state: 'waiting' });
		jobs.push({ id: `${base}-finish`, kind: 'finish', targets: { routes: [r.route], ...lone }, shard: r.shard, after: Array.from({ length: r.slices }, (_, i) => `${base}-part-${i + 1}`), state: 'waiting' });
	}
	// A batch's estimate stays within batchMinutes of earlier-run time; the first batch also
	// takes every endpoint and redirect, as check.yml's first shard does.
	// With no earlier times for a quarter of the routes, split deals by count: batches of the routes a batch holds at the mean
	// route time of the first full shadcn check (1385 s on a hosted runner, pipeline run 47436495221).
	const timed = kept.routes.filter((r) => opts.earlier.costs?.has(r)).length;
	const wanted = timed * 4 >= kept.routes.length && timed ? opts.lanes : Math.max(opts.lanes, Math.ceil((kept.routes.length * UNTIMED_ROUTE_S) / (opts.batchMinutes * 60)));
	const batches: Targets[] = split(kept, wanted, opts.earlier.costs, opts.batchMinutes * 60_000).filter((s) => s.routes.length).map((s, i) => ({ ...s, endpoints: i ? [] : [...(kept.endpoints ?? [])], redirects: i ? [] : [...(kept.redirects ?? [])] }));
	const cost = (b: Targets) => b.routes.reduce((s, r) => s + (opts.earlier.estimates.get(r) ?? 0), 0);
	// The longest batches first, so the last ones to finish are short.
	const order = batches.map((b, i) => ({ b, i })).sort((x, y) => cost(y.b) - cost(x.b) || x.i - y.i);
	for (const { b, i } of order) jobs.push({ id: `check-${i + 1}`, kind: 'check', targets: b, shard: i + 1, after: surveyIds, state: 'waiting' });
	if (batches.length >= SLICED_SHARD) throw new Error(`${batches.length} batches would reach the sliced routes' shard numbers (${SLICED_SHARD}+): raise --batch-minutes`);
	// The busy-CPU lane of each check (and of each sliced route's last part), on the same routes, after it: a job that keeps
	// every CPU of its host busy, so nextJob runs it with nothing else of the run on that host.
	if (opts.busyApart) for (const j of jobs.filter((x) => x.kind === 'check' || x.kind === 'finish')) jobs.push({ id: `busy-${j.shard}`, kind: 'busy', targets: j.targets, shard: j.shard, after: [j.id], state: 'waiting' });
	return jobs;
}

/**
 * The next job a free lane of `host` takes: a sliced route's parts first (they are a chain), then the rest in plan order.
 * A busy-CPU lane job runs on a host alone: only when no other job of the run is ready, and once nothing else of the run is
 * running there (until then the lane waits, so the host drains); while one runs, the host's other lanes take nothing.
 */
export function nextJob(jobs: readonly Job[], host?: string): Job | undefined {
	const here = jobs.filter((j) => j.state === 'running' && (host === undefined || j.host === host));
	if (here.some((j) => j.kind === 'busy')) return undefined;
	const ready = jobs.filter((j) => j.state === 'waiting' && j.after.every((id) => jobs.find((k) => k.id === id)?.state === 'done'));
	const rank = (j: Job) => ({ survey: 0, finish: 1, replay: 2, explore: 3, check: 4, busy: 5 })[j.kind];
	const next = ready.sort((a, b) => rank(a) - rank(b))[0];
	if (next?.kind !== 'busy') return next;
	return here.length ? undefined : next;
}

/** A job that cannot run because one it needs failed. */
const blocked = (jobs: readonly Job[], j: Job) => j.after.some((id) => ['failed'].includes(jobs.find((k) => k.id === id)?.state ?? ''));

async function main(): Promise<void> {
	const [command, ...rest] = process.argv.slice(2);
	if (command !== 'run') {
		console.error('usage: check-hosts.ts run --hosts <host[:lanes]>,... --build <url> --out <dir> [--site] [--app] [--targets] [--original <id>] [--earlier <file>]... [--batch-minutes n] [--old-workers n] [--cores n] [--gb n] [--survey-slices n] [--flags s] [--reuse-from dir] [--keep]');
		process.exit(2);
	}
	const { values } = parseArgs({
		args: rest,
		options: {
			hosts: { type: 'string' }, build: { type: 'string' }, out: { type: 'string' }, site: { type: 'string', default: 'shadcn-ui' },
			app: { type: 'string', default: 'examples/shadcn-ui-markless' }, targets: { type: 'string' }, original: { type: 'string' },
			earlier: { type: 'string', multiple: true, default: [] }, 'batch-minutes': { type: 'string', default: '40' }, 'old-workers': { type: 'string', default: '2' },
			cores: { type: 'string', default: '4' }, gb: { type: 'string', default: '8' }, 'survey-slices': { type: 'string', default: '8' }, survey: { type: 'string' },
			flags: { type: 'string', default: '' }, 'reuse-from': { type: 'string' }, keep: { type: 'boolean', default: false },
			only: { type: 'string' }, ref: { type: 'string' },
		},
	});
	if (!values.hosts || !values.build || !values.out) throw new Error('--hosts, --build and --out are required');
	const site = values.site, app = values.app, targetsPath = values.targets ?? `deploy/${site}/check-targets.json`;
	const out = resolve(values.out);
	mkdirSync(join(out, 'shards', 'check-shards'), { recursive: true });
	const hosts = parseHosts(values.hosts);
	const head = await git(['rev-parse', 'HEAD']);
	const sha = values.ref ? await git(['rev-parse', `${values.ref}^{commit}`]) : head;
	if (await git(['status', '--porcelain', '--untracked-files=no'])) console.error(`warning: uncommitted changes are not run; the hosts run ${head.slice(0, 9)}`);
	const runId = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}-${sha.slice(0, 7)}`;
	const log = (line: string) => {
		const at = new Date().toISOString().slice(11, 19);
		console.log(`${at} ${line}`);
		writeFileSync(join(out, 'run.log'), `${at} ${line}\n`, { flag: 'a' });
	};
	const started = Date.now();

	// The original every host serves, by id: the one check.yml's original job would name for this recipe.
	let original = values.original;
	if (!original) {
		const recipe = (await run('bash', ['-c', `files="deploy/${site}/fetch-old.sh"; [ ! -f deploy/${site}/old-fixtures.json ] || files="$files deploy/${site}/old-fixtures.json"; cat $files | shasum -a 256 | cut -c1-16`])).out.trim();
		const r = await run('bash', ['-c', `GITHUB_REPOSITORY=compiled-run/markless-migrate GITHUB_OUTPUT=/dev/stdout SITE=${site} RECIPE=${recipe} bash .github/actions/old-site/original.sh resolve`]);
		original = /id=([0-9a-f]{64})/.exec(r.out)?.[1];
		if (!original) throw new Error(`no original is published for ${site}'s recipe ${recipe}: run check.yml once, or pass --original`);
	}
	log(`run ${runId}: ${sha.slice(0, 9)}, original ${original.slice(0, 12)}, build ${values.build}`);

	// The repository at this commit on every host, prepared and serving.
	const archive = join(out, 'src.tar');
	await run('git', ['archive', '--format=tar', '-o', archive, sha]);
	// --ref checks with an older checker (to compare with a run made at that commit): the host's own scripts still come from
	// this checkout, so the run is served and driven the same way.
	if (sha !== head) {
		const overlay = join(out, 'overlay');
		rmSync(overlay, { recursive: true, force: true });
		for (const f of ['scripts/check-host.sh', `deploy/${site}/ci-serve.sh`]) {
			mkdirSync(join(overlay, f, '..'), { recursive: true });
			writeFileSync(join(overlay, f), await git(['show', `${head}:${f}`]) + '\n');
		}
		await run('tar', ['-rf', archive, '-C', overlay, 'scripts/check-host.sh', `deploy/${site}/ci-serve.sh`]);
		rmSync(overlay, { recursive: true, force: true });
	}
	// `run:<id>` names a check or pipeline run: its layout survey, or its route times, downloaded here.
	const fromRun = async (spec: string, what: 'survey' | 'times'): Promise<string[]> => {
		const id = /^run:(\d+)$/.exec(spec)?.[1];
		if (!id) return [resolve(spec)];
		const dir = join(out, 'from-run', id, what);
		const args = what === 'survey' ? ['-n', 'check-layout-survey'] : ['-p', 'check-times-*'];
		const r = await run('gh', ['run', 'download', id, '-R', 'compiled-run/markless-migrate', ...args, '-D', dir]);
		if (r.code) throw new Error(`could not download the ${what} of run ${id}`);
		const files = (readdirSync(dir, { recursive: true }) as string[]).filter((f) => f.endsWith(what === 'survey' ? 'layout-survey.json' : 'route-times.json')).map((f) => join(dir, f));
		if (!files.length) throw new Error(`run ${id} has no ${what}`);
		return files;
	};
	const earlierFiles = (await Promise.all(values.earlier.map((e) => fromRun(e, 'times')))).flat();
	const givenSurvey = values.survey ? (await fromRun(values.survey, 'survey'))[0] : undefined;
	const only = values.only ? (existsSync(values.only) ? readFileSync(values.only, 'utf8') : values.only).split(/[\s,]+/).filter(Boolean) : undefined;
	await Promise.all(hosts.map(async (host) => {
		host.dir = (await onHost(host, `mkdir -p ~/check-hosts/${runId} && cd ~/check-hosts/${runId} && pwd`, { quiet: true, deadlineMs: 2 * 60_000 })).text.trim().split('\n').pop()!;
		const tar = spawn('cat', [archive], { stdio: ['ignore', 'pipe', 'inherit'] });
		const r = await onHost(host, `mkdir -p ${sh([`${host.dir}/src`])} && tar -xf - -C ${sh([`${host.dir}/src`])} && printf %s ${sh([original!])} > ${sh([`${host.dir}/original-id`])}`, { input: tar.stdout!, deadlineMs: COPY_DEADLINE_MS });
		if (r.code) throw new Error(`${host.name}: copying the repository failed: ${r.text}`);
		const hostScript = `${host.dir}/src/scripts/check-host.sh`;
		// Apart from the connection, as jobs are: the install waits its turn in heavy's queue, which a dropped ssh session must not end.
		const prepared = await detached(host, sh(['bash', hostScript, 'prepare', host.dir, site, original!, values.build!]), host.dir);
		if (prepared.code) throw new Error(`${host.name}: prepare failed: ${prepared.text.trim()}`);
		log(prepared.text.trim().split('\n').pop()!);
		const served = await detached(host, sh(['bash', hostScript, 'serve', host.dir, site, values['old-workers']]), host.dir, { pollMs: 5000 });
		if (served.code) throw new Error(`${host.name}: serve failed: ${served.text.trim()}`);
		log(`${host.name}: ${served.text.trim().split('\n').slice(-2).join(' ')}`);
	}));
	rmSync(archive, { force: true });

	// The plan: the survey (unless one is given), sliced routes and batches.
	const targets = JSON.parse(readFileSync(join(REPO_ROOT, targetsPath), 'utf8')) as Targets;
	const lanes = hosts.reduce((s, h) => s + h.lanes, 0);
	// The busy-CPU lane runs apart when CI's check runs it and the checker sent can run it alone (`check --only busy`).
	const laneAlone = (await git(['show', `${sha}:src/check/route-judge.ts`]).catch(() => '')).includes('export async function busyOnly');
	const busyApart = [...SHARD_CHECK.flags, ...values.flags.split(/\s+/)].includes('--busy-cpu') && laneAlone;
	if (!laneAlone) log(`the checker at ${sha.slice(0, 9)} has no check --only busy: the busy-CPU lane runs inside each check, alongside the others on its host`);
	const jobs = planJobs(targets, { lanes, batchMinutes: Number(values['batch-minutes']), timeoutSeconds: SHARD_CHECK.timeoutSeconds, surveySlices: Number(values['survey-slices']), survey: !givenSurvey, earlier: earlierTimes(earlierFiles), busyApart, ...(only ? { only } : {}) });
	for (const j of jobs) if (j.shard && (j.kind === 'check' || j.kind === 'explore')) writeFileSync(join(out, 'shards', 'check-shards', `shard-${j.shard}.json`), `${JSON.stringify(j.targets)}\n`);
	const surveyFile = join(out, 'layout-survey.json');
	if (givenSurvey) cpSync(givenSurvey, surveyFile);
	log(`${jobs.length} jobs on ${lanes} lanes: ${jobs.filter((j) => j.kind === 'check').length} batches of ${only?.length ?? targets.routes.length} routes, ${jobs.filter((j) => j.kind === 'explore').length} routes in slices, ${jobs.filter((j) => j.kind === 'survey').length} survey slices`);

	// Every check reads the whole site's survey: joined here from the slices once they are all back, and sent to each host.
	const sendSurvey = () => Promise.all(hosts.map(async (h) => {
		const r = await onHost(h, `cat > ${sh([`${h.dir}/layout-survey.json`])}`, { input: spawn('cat', [surveyFile], { stdio: ['ignore', 'pipe', 'inherit'] }).stdout!, deadlineMs: COPY_DEADLINE_MS });
		if (r.code) throw new Error(`${h.name}: sending the layout survey failed`);
	}));
	let surveyShipped = jobs.every((j) => j.kind !== 'survey');
	if (givenSurvey) await sendSurvey();
	let shipping: Promise<void> | undefined;
	const shipSurveyOnce = () => (shipping ??= (async () => {
		const parts = readdirSync(join(out, 'survey')).map((f) => join(out, 'survey', f));
		const joined = await run('node', ['scripts/check-shards.ts', 'survey-join', targetsPath, surveyFile, ...parts]);
		if (joined.code || !existsSync(surveyFile)) throw new Error('joining the layout survey failed');
		log(`survey joined: ${joined.out.trim()}`);
		await sendSurvey();
		surveyShipped = true;
	})());

	const runJob = async (host: Host, job: Job) => {
		const local = join(out, 'jobs', job.id);
		mkdirSync(local, { recursive: true });
		const env = [`KIND=${job.kind}`, `APP=${app}`, `TARGETS=${targetsPath}`, `CORES=${values.cores}`, `GB=${values.gb}`, `FLAGS=${sh([values.flags])}`, job.slice ? `SLICE=${job.slice}` : '', busyApart && job.kind !== 'busy' ? 'BUSY_APART=1' : ''].filter(Boolean).join('\n');
		const stage = join(out, 'stage', job.id);
		rmSync(stage, { recursive: true, force: true });
		mkdirSync(stage, { recursive: true });
		writeFileSync(join(stage, 'job.env'), `${env}\n`);
		writeFileSync(join(stage, 'targets.json'), `${JSON.stringify(job.targets)}\n`);
		// A sliced route's part reads what the parts before it wrote: the exploration, and for the joining part every slice.
		if (job.kind === 'replay' || job.kind === 'finish') for (const dep of job.after) cpSync(join(out, 'slices', dep), join(stage, 'slice'), { recursive: true });
		if (job.kind === 'finish') cpSync(join(out, 'slices', job.after[0]!.replace(/-part-\d+$/, '-explore')), join(stage, 'slice'), { recursive: true, force: false });
		if (values['reuse-from'] && (job.kind === 'check')) cpSync(resolve(values['reuse-from']), join(stage, 'reuse-in'), { recursive: true });
		// Each attempt in a folder of its own, so a run again never shares one with a lost run that may still be going.
		const remote = `${host.dir}/jobs/${job.id}-${job.attempts ?? 1}`;
		for (const d of where(job)) rmSync(d, { recursive: true, force: true });
		let exit: number | undefined;
		let lost: string | undefined;
		let tail = '';
		const keep = async (step: () => Promise<void>) => {
			try {
				await step();
			} catch (error) {
				if (!(error instanceof Lost)) throw error;
				lost ??= error.message;
			}
		};
		await keep(async () => {
			await push(host, stage, remote);
			const r = await detached(host, sh(['bash', `${host.dir}/src/scripts/check-host.sh`, 'job', host.dir, remote]), remote);
			exit = r.code;
			tail = r.text;
		});
		rmSync(stage, { recursive: true, force: true });
		// Copied back even when the job was lost: one that finished before the dispatcher lost track of it has its files there.
		if (job.kind === 'survey') await keep(() => pull(host, `${remote}/out`, local));
		else if (job.kind === 'explore' || job.kind === 'replay') await keep(() => pull(host, `${remote}/slice`, join(out, 'slices', job.id)));
		// What check.yml uploads as check-<shard> (a check job, or a sliced route's last part); the other parts' logs are kept apart.
		if (job.kind === 'check' || job.kind === 'finish') await keep(() => pull(host, `${remote}/out`, join(out, 'shards', `check-${job.shard}`)));
		// Kept apart from the shards, which the merge reads every report.json of: busy-join adds it to its shard first.
		else if (job.kind === 'busy') await keep(() => pull(host, `${remote}/out`, join(out, 'busy', job.id)));
		else if (job.kind !== 'survey') await keep(() => pull(host, `${remote}/out`, join(out, 'partial', job.id)));
		if (job.kind === 'survey' && existsSync(join(local, 'layout-survey.json'))) cpSync(join(local, 'layout-survey.json'), join(out, 'survey', `layout-survey-${job.id.split('-')[1]}.json`));
		// A lost run's processes are stopped (the whole tree under its nohup shell) before its folder goes; best effort, with a deadline.
		const stopTree = 'kt() { for c in $(pgrep -P "$1"); do kt "$c"; done; kill -TERM "$1" 2>/dev/null; }';
		await onHost(host, `${stopTree}; [ -f ${sh([`${remote}/exit`])} ] || { [ ! -f ${sh([`${remote}/pid`])} ] || kt "$(cat ${sh([`${remote}/pid`])})"; }; rm -rf ${sh([remote])}`, { quiet: true, deadlineMs: 2 * 60_000 });
		return { exit, lost, returned: returned(job), tail };
	};

	/** The local folders a job's files come back to. */
	const where = (job: Job): string[] => {
		if (job.kind === 'survey') return [join(out, 'jobs', job.id), join(out, 'survey', `layout-survey-${job.id.split('-')[1]}.json`)];
		if (job.kind === 'explore' || job.kind === 'replay') return [join(out, 'slices', job.id), join(out, 'partial', job.id)];
		if (job.kind === 'busy') return [join(out, 'busy', job.id)];
		return [join(out, 'shards', `check-${job.shard}`)];
	};
	/** Whether a job's result came back: the survey slice, the slice part, or the shard's report. */
	const returned = (job: Job): boolean => {
		if (job.kind === 'survey') return existsSync(where(job)[1]!);
		if (job.kind === 'explore' || job.kind === 'replay') return existsSync(where(job)[0]!) && readdirSync(where(job)[0]!).length > 0;
		return existsSync(join(where(job)[0]!, '.migrate', 'report.json'));
	};

	mkdirSync(join(out, 'survey'), { recursive: true });
	const misses = new Map<string, number>();
	const down = (h: Host) => (misses.get(h.name) ?? 0) >= 2;
	const lane = async (host: Host, n: number) => {
		for (;;) {
			if (down(host)) {
				log(`${host.name} lane ${n}: stopped, the host lost two jobs in a row`);
				return;
			}
			for (const j of jobs) if (j.state === 'waiting' && blocked(jobs, j)) {
				j.state = 'failed';
				j.error = 'a job it needs failed';
				log(`${j.id}: not run, a job it needs failed`);
			}
			const surveys = jobs.filter((j) => j.kind === 'survey');
			if (!surveyShipped && surveys.every((j) => j.state === 'done')) await shipSurveyOnce();
			if (!surveyShipped && surveys.some((j) => j.state === 'failed')) throw new Error('a layout survey slice failed, so no route can be checked');
			const job = nextJob(surveyShipped ? jobs : surveys, host.name);
			if (!job) {
				if (jobs.every((j) => j.state === 'done' || j.state === 'failed')) return;
				await new Promise((r) => setTimeout(r, 2000));
				continue;
			}
			job.state = 'running';
			job.host = host.name;
			job.startedAt = Date.now();
			job.attempts = (job.attempts ?? 0) + 1;
			log(`${job.id} (${job.kind}, ${job.targets.routes.length} routes) on ${host.name} lane ${n}${job.attempts > 1 ? `, attempt ${job.attempts}` : ''}`);
			try {
				const end = await runJob(host, job);
				const next = settle(job, end);
				job.state = next.state;
				job.error = next.error && next.state === 'failed' && end.exit ? `${next.error}: ${end.tail.trim().split('\n').slice(-5).join(' | ')}` : next.error;
				// A host that loses two jobs running and brings nothing back stops taking jobs, so its lanes do not lose the rest.
				misses.set(host.name, end.lost && !end.returned ? (misses.get(host.name) ?? 0) + 1 : 0);
			} catch (error) {
				job.state = 'failed';
				job.error = (error as Error).message;
			}
			job.endedAt = Date.now();
			if (job.state === 'waiting') {
				log(`${job.id} on ${host.name}: ${job.error}`);
				continue;
			}
			const done = jobs.filter((j) => j.state === 'done' || j.state === 'failed').length;
			log(`${job.id} ${job.state} on ${host.name} in ${Math.round((job.endedAt - job.startedAt) / 1000)} s${job.error ? `: ${job.error}` : ''} (${done} of ${jobs.length} jobs)`);
		}
	};
	// A line every 10 minutes naming what runs and for how long, so a quiet stretch of long jobs reads as work, and a stuck one shows.
	const heartbeat = setInterval(() => {
		const running = jobs.filter((j) => j.state === 'running').map((j) => `${j.id} ${Math.round((Date.now() - j.startedAt!) / 60_000)} min`);
		log(`running on ${running.length} lanes: ${running.join(', ') || 'nothing'}`);
	}, 10 * 60_000);
	heartbeat.unref();
	try {
		await Promise.all(hosts.flatMap((h) => Array.from({ length: h.lanes }, (_, i) => lane(h, i + 1))));
		for (const j of jobs) if (j.state === 'waiting') {
			j.state = 'failed';
			j.error = 'no host left to run it';
			log(`${j.id}: not run, no host left`);
		}
	} finally {
		clearInterval(heartbeat);
		await Promise.all(hosts.map(async (h) => {
			await onHost(h, `cat ${sh([`${h.dir}/tmp/load.log`])}`, { out: (await import('node:fs')).createWriteStream(join(out, `load-${h.name}.log`)), quiet: true, deadlineMs: 5 * 60_000 });
			await onHost(h, sh(['bash', `${h.dir}/src/scripts/check-host.sh`, values.keep ? 'stop' : 'clean', h.dir]), { quiet: true, deadlineMs: 5 * 60_000 });
		}));
	}
	const checks = jobs.filter((j) => j.kind !== 'survey' && j.startedAt);
	const checkWall = checks.length ? Math.round((Math.max(...checks.map((j) => j.endedAt ?? Date.now())) - Math.min(...checks.map((j) => j.startedAt!))) / 1000) : 0;
	log(`checks took ${checkWall} s from the first job to the last, on ${lanes} lanes`);
	writeFileSync(join(out, 'jobs.json'), `${JSON.stringify(jobs.map(({ targets, ...j }) => ({ ...j, routes: targets.routes.length })), null, '\t')}\n`);

	// Each check's busy-CPU lane into its shard, before the merge reads it. A lane that did not come back (its job failed, or
	// the check before it) leaves the shard's pages not checked to the end: no route is reported without its lane.
	for (const b of jobs.filter((j) => j.kind === 'busy')) {
		const shardDir = join(out, 'shards', `check-${b.shard}`);
		if (!existsSync(shardDir)) continue;
		const lane = join(out, 'busy', b.id, '.migrate', 'report.json');
		const missing = async (why: string) => {
			const file = join(out, 'busy', `${b.id}-missing.json`);
			mkdirSync(join(out, 'busy'), { recursive: true });
			const page = (route: string) => ({ route, ok: false, failures: [], infrastructure: { cause: 'incomplete', message: `the busy-CPU lane did not run: ${why}` } });
			writeFileSync(file, `${JSON.stringify({ routes: [...b.targets.routes.map(page), ...[...(b.targets.endpoints ?? []), ...(b.targets.redirects ?? [])].map((route) => ({ route, ok: true, failures: [] }))] })}\n`);
			return run('node', ['scripts/check-shards.ts', 'busy-join', shardDir, file]);
		};
		let r = b.state === 'done' && existsSync(lane) ? await run('node', ['scripts/check-shards.ts', 'busy-join', shardDir, lane]) : await missing(b.error ?? 'its job did not finish');
		if (r.code && b.state === 'done') r = await missing(`joining it failed: ${r.out.trim().split('\n').pop() ?? ''}`);
		log(`${b.id}: ${r.out.trim().split('\n').pop() ?? ''}${r.code ? ` (exit ${r.code})` : ''}`);
	}

	// The merge job's steps, on this machine.
	const shards = join(out, 'shards');
	const merged = join(out, 'merged');
	const step = async (name: string, args: string[]) => {
		const r = await run('node', ['scripts/check-shards.ts', ...args]);
		log(`${name}: ${r.out.trim().split('\n').slice(-1)[0] ?? ''}${r.code ? ` (exit ${r.code})` : ''}`);
		return r.code;
	};
	await step('merge', ['merge', shards, merged, join(shards, 'check-shards'), '--original', original]);
	await step('join old side', ['join-old', shards, join(out, 'old-joined')]);
	await step('kept results', ['keep', shards, join(out, 'reuse')]);
	const uploaded = await step('every job brought back what it kept', ['uploaded', shards]);
	const gate = await step('every route checked to the end', ['gate', merged]);
	const wall = Math.round((Date.now() - started) / 1000);
	log(`wall ${Math.floor(wall / 3600)} h ${Math.round((wall % 3600) / 60)} min; ${jobs.filter((j) => j.state === 'failed').length} jobs failed; report ${join(merged, 'report.json')}`);
	process.exit(gate || uploaded ? 1 : 0);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
