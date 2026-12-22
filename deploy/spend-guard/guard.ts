// Port spend guard: `node deploy/spend-guard/guard.ts <report|check|enforce|prepare|register> ...` (README.md beside this file).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACCOUNT_ENV, CloudflareError, TOKEN_ENV, createClient, credentialsFromEnv, type CloudflareClient, type Fetch, type Names } from './client.ts';
import { REFUSE_DEPLOY_CENTS, TAKE_DOWN_CENTS, costLines, dollars, type Line, type Prices } from './cost.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const WINDOW_DAYS = 31;

export interface Port {
	script: string;
	d1: string[];
	hyperdrive: string[];
}

export interface PortsFile {
	prefix: string;
	ports: Port[];
}

export interface Deps {
	env: NodeJS.ProcessEnv;
	fetch?: Fetch;
	now?: Date;
	out?: (line: string) => void;
}

class Refusal extends Error {}

const readJson = <T>(file: string): T => JSON.parse(readFileSync(file, 'utf8')) as T;

export function loadPorts(file: string): PortsFile {
	const data = readJson<PortsFile>(file);
	if (typeof data.prefix !== 'string' || data.prefix.length < 4 || !Array.isArray(data.ports)) throw new Refusal(`${file} is not a ports allow-list`);
	for (const port of data.ports) {
		if (typeof port.script !== 'string' || !port.script.startsWith(data.prefix)) throw new Refusal(`${file} lists "${port.script}", which does not start with ${data.prefix}`);
	}
	return data;
}

function parseArgs(argv: string[]) {
	const flags: Record<string, string | true> = {};
	const positional: string[] = [];
	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]!;
		if (arg === '--dry-run') flags['dry-run'] = true;
		else if (arg.startsWith('--')) {
			const value = argv[++i];
			if (value === undefined) throw new Refusal(`${arg} needs a value`);
			flags[arg.slice(2)] = value;
		} else positional.push(arg);
	}
	return { flags, positional };
}

function fixtureFetch(file: string): Fetch {
	const fixture = readJson<{ graphql?: unknown; billing?: unknown; status?: Record<string, number> }>(file);
	return async (url) => {
		const kind = url.endsWith('/graphql') ? 'graphql' : url.endsWith('/billable-usage') ? 'billing' : 'action';
		const status = fixture.status?.[kind] ?? 200;
		const body = kind === 'graphql' ? fixture.graphql : kind === 'billing' ? fixture.billing : { success: true, result: {} };
		return { status, json: async () => body };
	};
}

interface Spend {
	lines: Line[];
	totalCents: number;
	fake: boolean;
	client?: CloudflareClient;
}

async function readSpend(flags: Record<string, string | true>, ports: PortsFile, deps: Deps): Promise<Spend> {
	const fixture = typeof flags.fixture === 'string' ? flags.fixture : undefined;
	let client: CloudflareClient | undefined;
	if (fixture) client = createClient({ token: 'fixture', accountId: 'fixture', fetch: fixtureFetch(fixture) });
	if (typeof flags['fake-total'] === 'string') {
		const value = Number(flags['fake-total']);
		if (!Number.isFinite(value) || value < 0) throw new Refusal(`--fake-total needs a dollar amount, not ${flags['fake-total']}`);
		return { lines: [], totalCents: Math.round(value * 100), fake: true, ...(client ? { client } : {}) };
	}
	if (!client) {
		const credentials = credentialsFromEnv(deps.env);
		if (!credentials) throw new Refusal(`${TOKEN_ENV} and ${ACCOUNT_ENV} must both be set to read port spend`);
		client = createClient({ ...credentials, fetch: deps.fetch ?? (globalThis.fetch as unknown as Fetch) });
	}
	const names: Names = { scripts: ports.ports.map((p) => p.script), d1: ports.ports.flatMap((p) => p.d1), hyperdrive: ports.ports.flatMap((p) => p.hyperdrive) };
	const now = deps.now ?? new Date();
	const usage = await client.usage(names, { from: new Date(now.getTime() - WINDOW_DAYS * 86_400_000), to: now });
	const prices = readJson<Prices>(join(HERE, 'prices.json'));
	const lines = costLines(usage, prices);
	return { lines, totalCents: lines.reduce((sum, line) => sum + line.cents, 0), fake: false, client };
}

function totalLine(spend: Spend): string {
	const what = spend.fake ? 'fake total (--fake-total)' : `estimated port cost, last ${WINDOW_DAYS} days`;
	return `${what}: ${dollars(spend.totalCents)} (deploys refused at ${dollars(REFUSE_DEPLOY_CENTS)}, port Workers taken down at ${dollars(TAKE_DOWN_CENTS)})`;
}

async function report(spend: Spend, ports: PortsFile, out: (line: string) => void) {
	out(`ports in the allow-list: ${ports.ports.length ? ports.ports.map((p) => p.script).join(', ') : 'none'}`);
	for (const line of spend.lines) out(`  ${line.resource}: ${line.usage} -> ${dollars(line.cents)}`);
	out(totalLine(spend));
	const verdict = spend.totalCents >= TAKE_DOWN_CENTS ? 'over the take-down line' : spend.totalCents >= REFUSE_DEPLOY_CENTS ? 'over the deploy line' : 'under both lines';
	out(`verdict: ${verdict}`);
	if (spend.client && !spend.fake) {
		try {
			const account = await spend.client.accountUsageCost();
			out(`whole account, usage charges this billing period (Cloudflare's own figure, all products and all Workers): ${account.currency} ${account.dollars.toFixed(2)}`);
		} catch (error) {
			out(`whole account billing figure not readable (${(error as Error).message}); the token needs Account > Billing > Read for it`);
		}
	}
}

async function enforce(spend: Spend, ports: PortsFile, dryRun: boolean, out: (line: string) => void): Promise<number> {
	out(totalLine(spend));
	if (spend.totalCents < TAKE_DOWN_CENTS) {
		out('under the take-down line: nothing done');
		return 0;
	}
	if (!ports.ports.length) {
		out('over the take-down line, but the allow-list is empty: nothing to take down');
		return 3;
	}
	const client = dryRun ? undefined : spend.client;
	let failed = false;
	for (const { script } of ports.ports) {
		if (!client) {
			out(`${script}: would turn off its workers.dev and preview URLs and clear its cron triggers (no Cloudflare call made)`);
			continue;
		}
		try {
			const urls = await client.disableWorkersDev(script);
			if (urls === 'missing') {
				out(`${script}: no such Worker on the account, nothing to do`);
				continue;
			}
			await client.clearSchedules(script);
			out(`${script}: workers.dev and preview URLs turned off, cron triggers cleared (script, secrets and data kept)`);
		} catch (error) {
			failed = true;
			out(`${script}: FAILED ${(error as Error).message}`);
		}
	}
	return failed ? 2 : 3;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function prepare(configFile: string, ports: PortsFile) {
	const config = readJson<Record<string, unknown>>(configFile);
	const name = config.name;
	if (typeof name !== 'string' || !name.startsWith(ports.prefix)) throw new Refusal(`${configFile}: name "${String(name)}" does not start with ${ports.prefix}`);
	for (const key of ['routes', 'route']) {
		if (config[key] !== undefined && !(Array.isArray(config[key]) && (config[key] as unknown[]).length === 0)) {
			throw new Refusal(`${configFile} has ${key}: a guarded port runs on workers.dev only, which enforce can turn off`);
		}
	}
	if (typeof config.main !== 'string') throw new Refusal(`${configFile} has no main module`);
	const fragment = readJson<Record<string, unknown>>(join(HERE, 'wrangler.limits.json'));
	const ratelimits = [...(Array.isArray(config.ratelimits) ? config.ratelimits : []), ...(fragment.ratelimits as unknown[])];
	const seen = new Set<string>();
	const merged = ratelimits.filter((r) => isRecord(r) && typeof r.name === 'string' && !seen.has(r.name) && seen.add(r.name));
	const dir = dirname(configFile);
	const entry = 'spend-guard-entry.mjs';
	if (config.main !== entry) {
		writeFileSync(join(dir, 'spend-guard-gate.mjs'), stripTypeScriptTypes(readFileSync(join(HERE, 'gate.ts'), 'utf8')));
		const app = `./${config.main.replace(/^\.\//, '')}`;
		writeFileSync(join(dir, entry), `import app from ${JSON.stringify(app)};\nimport { gated } from './spend-guard-gate.mjs';\nexport * from ${JSON.stringify(app)};\nexport default gated(app);\n`);
	}
	Object.assign(config, { main: entry, limits: fragment.limits, ratelimits: merged, observability: fragment.observability, workers_dev: true, preview_urls: true });
	writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
	const assets = isRecord(config.assets) && typeof config.assets.directory === 'string' ? resolve(dir, config.assets.directory) : undefined;
	if (assets && existsSync(assets)) {
		const headers = join(assets, '_headers');
		const before = existsSync(headers) ? readFileSync(headers, 'utf8') : '';
		if (!before.includes('X-Robots-Tag')) writeFileSync(headers, `${before}${before && !before.endsWith('\n') ? '\n' : ''}/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n`);
	}
	return name;
}

export function register(configFile: string, portsFile: string): Port {
	const ports = loadPorts(portsFile);
	const config = readJson<Record<string, unknown>>(configFile);
	const script = config.name;
	if (typeof script !== 'string' || !script.startsWith(ports.prefix)) throw new Refusal(`${configFile}: name "${String(script)}" does not start with ${ports.prefix}`);
	const ids = (key: string, field: string) =>
		(Array.isArray(config[key]) ? (config[key] as unknown[]) : []).flatMap((b) => (isRecord(b) && typeof b[field] === 'string' ? [b[field] as string] : []));
	const port: Port = { script, d1: ids('d1_databases', 'database_id'), hyperdrive: ids('hyperdrive', 'id') };
	const others = ports.ports.filter((p) => p.script !== script);
	const old = ports.ports.find((p) => p.script === script);
	const union = (a: string[] = [], b: string[]) => [...new Set([...a, ...b])].sort();
	const next = { script, d1: union(old?.d1, port.d1), hyperdrive: union(old?.hyperdrive, port.hyperdrive) };
	writeFileSync(portsFile, JSON.stringify({ prefix: ports.prefix, ports: [...others, next].sort((a, b) => a.script.localeCompare(b.script)) }, null, '\t') + '\n');
	return next;
}

export async function run(argv: string[], deps: Deps): Promise<number> {
	const out = deps.out ?? ((line: string) => console.log(line));
	const [command, ...rest] = argv;
	try {
		const { flags, positional } = parseArgs(rest);
		const portsFile = typeof flags.ports === 'string' ? flags.ports : join(HERE, 'ports.json');
		if (command === 'prepare' || command === 'register') {
			const config = positional[0];
			if (!config) throw new Refusal(`${command} needs the path of a wrangler.json`);
			if (command === 'prepare') out(`prepared ${prepare(config, loadPorts(portsFile))}: limits, rate limits, password gate and noindex added`);
			else out(`registered ${JSON.stringify(register(config, portsFile))} in ${portsFile}`);
			return 0;
		}
		if (command !== 'report' && command !== 'check' && command !== 'enforce') {
			out('usage: guard.ts report|check|enforce [--fake-total <dollars>] [--fixture <file>] [--ports <file>] [--dry-run] | prepare <wrangler.json> | register <wrangler.json>');
			return 64;
		}
		const ports = loadPorts(portsFile);
		const spend = await readSpend(flags, ports, deps);
		if (command === 'report') {
			await report(spend, ports, out);
			return 0;
		}
		if (command === 'check') {
			out(totalLine(spend));
			if (spend.totalCents >= REFUSE_DEPLOY_CENTS) {
				out(`REFUSED: port spend ${dollars(spend.totalCents)} is at or over ${dollars(REFUSE_DEPLOY_CENTS)}; no port may be deployed`);
				return 1;
			}
			out('ok: under the deploy line');
			return 0;
		}
		return await enforce(spend, ports, flags['dry-run'] === true, out);
	} catch (error) {
		if (!(error instanceof Refusal || error instanceof CloudflareError || error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT')) throw error;
		if (command === 'prepare' || command === 'register') out(`refused: ${(error as Error).message}`);
		else {
			const action = command === 'check' ? 'deploy refused (fail closed)' : command === 'enforce' ? 'nothing taken down' : 'no report';
			out(`cannot read port spend: ${(error as Error).message}; ${action}`);
		}
		return 2;
	}
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	process.exitCode = await run(process.argv.slice(2), { env: process.env });
}
