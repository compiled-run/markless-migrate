import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Fetch } from './client.ts';
import { centsUp, costLines, type Prices } from './cost.ts';
import { gated } from './gate.ts';
import { run } from './guard.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORTS = join(HERE, 'fixtures/ports.example.json');
const USAGE = JSON.parse(readFileSync(join(HERE, 'fixtures/usage.json'), 'utf8')) as { graphql: unknown; billing: unknown };
const ENV = { SPEND_GUARD_API_TOKEN: 'test-token', SPEND_GUARD_ACCOUNT_ID: 'acct' };
const scratch = mkdtempSync(join(tmpdir(), 'spend-guard-test-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

interface Call {
	method: string;
	url: string;
	body?: string;
}

// A Cloudflare stand-in: GraphQL answers with `graphql`, billing with `billing`, every script action succeeds and is recorded.
function fakeCloudflare(graphql: unknown, options: { status?: number; throws?: boolean } = {}) {
	const calls: Call[] = [];
	const fetch: Fetch = async (url, init) => {
		calls.push({ method: init.method, url, ...(init.body === undefined ? {} : { body: init.body }) });
		if (options.throws) throw new Error('network down');
		if (url.endsWith('/graphql')) return { status: options.status ?? 200, json: async () => graphql };
		if (url.endsWith('/billable-usage')) return { status: 200, json: async () => USAGE.billing };
		return { status: 200, json: async () => ({ success: true, result: {} }) };
	};
	return { calls, fetch, actions: () => calls.filter((c) => !c.url.endsWith('/graphql') && !c.url.endsWith('/billable-usage')) };
}

// The two allow-listed D1 databases add $0.20 of monthly database fee to every total.
function workersAnswer(requests: number, cpuTimeUs = 0) {
	return { data: { viewer: { accounts: [{ w0: [{ sum: { requests, cpuTimeUs }, dimensions: { scriptName: 'markless-port-epic-stack-sqlite' } }] }] } } };
}

async function guard(argv: string[], deps: { env?: NodeJS.ProcessEnv; fetch?: Fetch } = {}) {
	const lines: string[] = [];
	const code = await run([...argv, '--ports', PORTS], { env: deps.env ?? ENV, ...(deps.fetch ? { fetch: deps.fetch } : {}), now: new Date('2026-12-21T12:00:00Z'), out: (l) => lines.push(l) });
	return { code, text: lines.join('\n') };
}

describe('cost from usage', () => {
	test('the usage fixture prices to $6.43 with every line rounded up', async () => {
		const cf = fakeCloudflare(USAGE.graphql);
		const { code, text } = await guard(['report'], { fetch: cf.fetch });
		assert.equal(code, 0);
		assert.match(text, /Worker markless-port-epic-stack-sqlite: 1000000 requests, 5000000 CPU ms -> \$0\.40/);
		assert.match(text, /Worker markless-port-epic-stack-postgres: 200000 requests, 900000 CPU ms -> \$0\.08/);
		assert.match(text, /D1 d1-epic: 2000000000 rows read, 3000000 rows written, 1000000000 bytes stored -> \$5\.85/);
		assert.match(text, /D1 d1-atomic: .* -> \$0\.10/);
		assert.match(text, /Hyperdrive hd-epic: 50000 queries -> \$0\.00/);
		assert.match(text, /estimated port cost, last 31 days: \$6\.43/);
		assert.doesNotMatch(text, /someone-elses-worker/);
		assert.match(text, /whole account.*USD 1\.75/);
	});

	test('one request still costs a cent, and exact cents stay exact', () => {
		const prices = JSON.parse(readFileSync(join(HERE, 'prices.json'), 'utf8')) as Prices;
		const [line] = costLines({ workers: [{ script: 'x', requests: 1, cpuMs: 0 }], d1: [], hyperdrive: [] }, prices);
		assert.equal(line?.cents, 1);
		assert.equal(centsUp(0.07), 7);
		assert.equal(centsUp(19.99), 1999);
	});

	test('the GraphQL query asks only for allow-listed names, in week slices covering 31 days', async () => {
		const cf = fakeCloudflare(USAGE.graphql);
		await guard(['report'], { fetch: cf.fetch });
		const query = (JSON.parse(cf.calls[0]!.body!) as { query: string }).query;
		assert.match(query, /scriptName_in: \["markless-port-atomic-crm-postgres","markless-port-atomic-crm-sqlite","markless-port-epic-stack-postgres","markless-port-epic-stack-sqlite"\]/);
		assert.match(query, /w4: workersInvocationsAdaptive/);
		assert.doesNotMatch(query, /w5:/);
		assert.match(query, /datetime_geq: "2026-11-20T12:00:00.000Z"/);
	});
});

describe('check refuses deploys at $20', () => {
	test('$19.99 passes', async () => {
		const { code, text } = await guard(['check', '--fake-total', '19.99']);
		assert.equal(code, 0);
		assert.match(text, /ok: under the deploy line/);
	});
	test('$20 refuses', async () => {
		const { code, text } = await guard(['check', '--fake-total', '20']);
		assert.equal(code, 1);
		assert.match(text, /REFUSED: port spend \$20\.00/);
	});
	test('usage priced at exactly $20.00 refuses', async () => {
		const cf = fakeCloudflare(workersAnswer(0, 9.9e11));
		const { code, text } = await guard(['check'], { fetch: cf.fetch });
		assert.equal(code, 1);
		assert.match(text, /REFUSED: port spend \$20\.00/);
	});
});

describe('enforce takes port Workers down at $40', () => {
	test('$39.99 does nothing', async () => {
		const cf = fakeCloudflare(workersAnswer(132_633_333));
		const { code, text } = await guard(['enforce'], { fetch: cf.fetch });
		assert.equal(code, 0);
		assert.match(text, /\$39\.99/);
		assert.match(text, /nothing done/);
		assert.deepEqual(cf.actions(), []);
	});

	test('$40 turns off exactly the allow-listed scripts and touches nothing else', async () => {
		const cf = fakeCloudflare(workersAnswer(132_633_334));
		const { code, text } = await guard(['enforce'], { fetch: cf.fetch });
		assert.equal(code, 3);
		const base = 'https://api.cloudflare.com/client/v4/accounts/acct/workers/scripts';
		const expected = ['markless-port-atomic-crm-postgres', 'markless-port-atomic-crm-sqlite', 'markless-port-epic-stack-postgres', 'markless-port-epic-stack-sqlite'].flatMap((s) => [
			{ method: 'POST', url: `${base}/${s}/subdomain`, body: '{"enabled":false,"previews_enabled":false}' },
			{ method: 'PUT', url: `${base}/${s}/schedules`, body: '[]' },
		]);
		assert.deepEqual(cf.actions(), expected);
		assert.equal(cf.calls.filter((c) => c.method === 'DELETE').length, 0);
		assert.match(text, /markless-port-epic-stack-sqlite: workers.dev and preview URLs turned off, cron triggers cleared/);
	});

	test('--fake-total makes no Cloudflare call even when credentials are set', async () => {
		const cf = fakeCloudflare(USAGE.graphql);
		const { code, text } = await guard(['enforce', '--fake-total', '45'], { fetch: cf.fetch });
		assert.equal(code, 3);
		assert.deepEqual(cf.calls, []);
		assert.match(text, /would turn off/);
	});

	test('an allow-list naming a Worker without the port prefix is refused before any call', async () => {
		const file = join(scratch, 'bad-ports.json');
		writeFileSync(file, JSON.stringify({ prefix: 'markless-port-', ports: [{ script: 'my-website', d1: [], hyperdrive: [] }] }));
		const cf = fakeCloudflare(workersAnswer(500_000_000));
		const lines: string[] = [];
		const code = await run(['enforce', '--ports', file], { env: ENV, fetch: cf.fetch, out: (l) => lines.push(l) });
		assert.equal(code, 2);
		assert.deepEqual(cf.calls, []);
		assert.match(lines.join('\n'), /does not start with markless-port-/);
	});
});

describe('fail closed', () => {
	for (const [name, cf] of [
		['GraphQL answers 500', fakeCloudflare({}, { status: 500 })],
		['GraphQL answers errors', fakeCloudflare({ errors: [{ message: 'unknown field cpuTimeUs' }], data: null })],
		['the network fails', fakeCloudflare({}, { throws: true })],
	] as const) {
		test(`${name}: check refuses, enforce acts on nothing`, async () => {
			const check = await guard(['check'], { fetch: cf.fetch });
			assert.equal(check.code, 2);
			assert.match(check.text, /cannot read port spend: .*deploy refused \(fail closed\)/);
			const enforce = await guard(['enforce'], { fetch: cf.fetch });
			assert.equal(enforce.code, 2);
			assert.deepEqual(cf.actions(), []);
		});
	}

	test('absent secrets: every command stops with a clear message and calls nothing', async () => {
		const cf = fakeCloudflare(USAGE.graphql);
		for (const command of ['report', 'check', 'enforce']) {
			const { code, text } = await guard([command], { env: {}, fetch: cf.fetch });
			assert.equal(code, 2, command);
			assert.match(text, /SPEND_GUARD_API_TOKEN and SPEND_GUARD_ACCOUNT_ID must both be set/);
		}
		assert.deepEqual(cf.calls, []);
	});
});

describe('prepare and register', () => {
	function app(config: Record<string, unknown>) {
		const dir = mkdtempSync(join(scratch, 'app-'));
		mkdirSync(join(dir, 'server'));
		mkdirSync(join(dir, 'public'));
		writeFileSync(join(dir, 'server/wrangler.json'), JSON.stringify({ main: 'index.mjs', assets: { directory: '../public' }, ...config }));
		return join(dir, 'server/wrangler.json');
	}
	const ports = () => {
		const file = join(scratch, `ports-${Math.random().toString(36).slice(2)}.json`);
		writeFileSync(file, JSON.stringify({ prefix: 'markless-port-', ports: [] }));
		return file;
	};

	test('a guarded config gets the limits, the gate entry and noindex', async () => {
		const config = app({ name: 'markless-port-epic-stack-sqlite', ratelimits: [{ name: 'APP_LIMIT', namespace_id: '1', simple: { limit: 5, period: 10 } }] });
		const code = await run(['prepare', config, '--ports', ports()], { env: {}, out: () => {} });
		assert.equal(code, 0);
		const written = JSON.parse(readFileSync(config, 'utf8'));
		assert.equal(written.main, 'spend-guard-entry.mjs');
		assert.deepEqual(written.limits, { cpu_ms: 3000, subrequests: 50 });
		assert.deepEqual(written.ratelimits.map((r: { name: string }) => r.name), ['APP_LIMIT', 'PORT_RATE_LIMIT', 'PORT_RATE_LIMIT_ALL']);
		assert.match(readFileSync(join(dirname(config), 'spend-guard-entry.mjs'), 'utf8'), /import app from "\.\/index\.mjs"/);
		assert.ok(existsSync(join(dirname(config), 'spend-guard-gate.mjs')));
		assert.match(readFileSync(join(dirname(config), '../public/_headers'), 'utf8'), /X-Robots-Tag: noindex/);
	});

	test('a name without the prefix, or a zone route, is refused', async () => {
		for (const config of [app({ name: 'my-website' }), app({ name: 'markless-port-x', routes: [{ pattern: 'example.com/*' }] })]) {
			const lines: string[] = [];
			assert.equal(await run(['prepare', config, '--ports', ports()], { env: {}, out: (l) => lines.push(l) }), 2);
			assert.match(lines.join('\n'), /^refused: /);
		}
	});

	test('register appends the script and its database ids once', async () => {
		const file = ports();
		const config = app({ name: 'markless-port-epic-stack-sqlite', d1_databases: [{ binding: 'DB', database_id: 'd1-epic' }], hyperdrive: [{ binding: 'PG', id: 'hd-epic' }] });
		for (let i = 0; i < 2; i++) assert.equal(await run(['register', config, '--ports', file], { env: {}, out: () => {} }), 0);
		assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).ports, [{ script: 'markless-port-epic-stack-sqlite', d1: ['d1-epic'], hyperdrive: ['hd-epic'] }]);
	});
});

describe('gate', () => {
	const limiter = (success: boolean) => ({ limit: async () => ({ success }) });
	const env = { PORT_PASSWORD: 'open sesame', PORT_RATE_LIMIT: limiter(true), PORT_RATE_LIMIT_ALL: limiter(true) };
	const worker = gated({ fetch: async () => new Response('app', { headers: { 'content-type': 'text/html' } }) });
	const request = (password?: string) => new Request('https://port.example/notes', password ? { headers: { authorization: `Basic ${btoa(`any:${password}`)}` } } : {});

	test('no password, a wrong one, then the right one', async () => {
		const none = await worker.fetch(request(), env, {});
		assert.equal(none.status, 401);
		assert.match(none.headers.get('www-authenticate') ?? '', /^Basic/);
		assert.equal((await worker.fetch(request('guess'), env, {})).status, 401);
		const ok = await worker.fetch(request('open sesame'), env, {});
		assert.equal(ok.status, 200);
		assert.equal(await ok.text(), 'app');
		assert.equal(ok.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
		assert.equal(none.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
	});

	test('over the rate limit answers 429 before the app runs', async () => {
		let ran = false;
		const counting = gated({ fetch: async () => ((ran = true), new Response('app')) });
		assert.equal((await counting.fetch(request('open sesame'), { ...env, PORT_RATE_LIMIT_ALL: limiter(false) }, {})).status, 429);
		assert.equal(ran, false);
	});

	test('a missing password secret or rate limit binding fails closed', async () => {
		assert.equal((await worker.fetch(request('open sesame'), { ...env, PORT_PASSWORD: undefined }, {})).status, 503);
		assert.equal((await worker.fetch(request('open sesame'), { PORT_PASSWORD: 'open sesame' }, {})).status, 503);
	});
});
