import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { networkLines } from '../src/check/slow-network-verdicts.ts';
import { browserInstalled, loopbackAlias, networkRun, summarizeCell, throughAlias, type NetworkRun } from '../src/check/slow-network.ts';
import { NETWORK_PROFILES } from '../src/check/throttle.ts';

test('a loopback page is loaded by a .test name only the proxy knows, and what it requested is written with its own origin again', () => {
	assert.deepEqual(loopbackAlias('http://127.0.0.1:4560/a?b=1'), { name: 'mm-loopback-4560.test', origin: '127.0.0.1:4560', url: 'http://mm-loopback-4560.test:4560/a?b=1' });
	assert.equal(loopbackAlias('http://localhost/')?.origin, 'localhost');
	assert.equal(loopbackAlias('https://127.0.0.1:4560/'), undefined, 'https is tunnelled, by its own name');
	assert.equal(loopbackAlias('http://example.com/'), undefined);
	assert.equal(throughAlias('http://mm-loopback-4560.test:4560/assets/x.js', 'mm-loopback-4560.test', '127.0.0.1:4560'), 'http://127.0.0.1:4560/assets/x.js');
	assert.equal(throughAlias('https://cdn.example/x.js', 'mm-loopback-4560.test', '127.0.0.1:4560'), 'https://cdn.example/x.js');
});

test("an old page's runs that stopped waiting (the new page had long painted and answered) read as at least their stop, not as no value", () => {
	const stopped = (at: number): NetworkRun => ({ clicks: 0, bytes: 1, jsDownloaded: 1, requests: [], answeredAfter: at, firstFrameAfter: at, lcpAfter: at });
	const answered = (ms: number): NetworkRun => ({ firstFrame: 1000, lcp: 1000, answered: ms, clicks: 1, bytes: 1, jsDownloaded: 1, requests: [] });
	const old = summarizeCell('regular-3g', 'chromium', [stopped(7000), stopped(7100), stopped(6900)]);
	const next = summarizeCell('regular-3g', 'chromium', [answered(3000), answered(3100), answered(2900)]);
	const [, line] = networkLines({ old: { url: 'http://old.test/', cells: [old] }, new: { url: 'http://new.test/', cells: [next] } });
	assert.match(line!, /First click answered at least 7\.00 s -> 3\.00 s/);
	assert.match(line!, /First painted frame at least 7\.00 s -> 1\.00 s/);
	assert.match(line!, /Largest paint \(LCP\) at least 7\.00 s -> 1\.00 s/);
	// Painted to answered has no bound when neither time was shown.
	assert.match(line!, /Painted to first click answered - -> 2\.00 s/);
});

let site: Server;
let url = '';
before(async () => {
	site = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><title>t</title><h1>Hello</h1><script>/*${'x'.repeat(60_000)}*/</script>`));
	await new Promise<void>((done) => site.listen(0, '127.0.0.1', done));
	url = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
});
after(() => site.close());

test('a loopback page measured in WebKit crosses the throttling proxy: its first byte pays the round trips and its bytes are counted', { skip: !browserInstalled('webkit') && 'WebKit is not installed' }, async () => {
	const run = await networkRun(url, NETWORK_PROFILES['regular-3g']!, 'webkit', { timeoutMs: 30_000, firstFrame: false });
	assert.equal(run.error?.startsWith('nothing crossed') ?? false, false, run.error);
	assert.ok(run.bytes > 60_000, `${run.bytes} bytes through the proxy`);
	// A connection, a name lookup and a request: three 100 ms round trips before the first byte.
	assert.ok((run.ttfb ?? 0) >= 250, `first byte after ${run.ttfb} ms`);
	assert.ok(run.requests.every((r) => r.url.startsWith(url.slice(0, -1))), run.requests.map((r) => r.url).join(', '));
});
