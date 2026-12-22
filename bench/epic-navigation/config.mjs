// What is compared, and under which conditions. Everything the harness does is decided here or by a flag of run.mjs.
import path from 'node:path';

export const HERE = import.meta.dirname;
export const REPO = path.resolve(HERE, '../..');
export const WORK = process.env.BENCH_WORK ?? path.join(HERE, '.work');
export const RESULTS = path.join(HERE, 'results');
export const ORIGINAL_COMMIT = '1b0bf39785545136971523622891b27db2654850';

/** Seconds the `-cached` versions let the browser keep data fetched ahead (the documented recipe uses 5 to 10). */
export const PREFETCH_MAX_AGE = 10;

const PORTS = Number(process.env.BENCH_PORTS ?? 47600);
/** `build` is the folder in .work/versions. The two `-again` versions are the same builds in a second process: the check that the harness agrees with itself. */
export const VERSIONS = [
	{ name: 'original', build: 'original', app: 'original', label: 'Original, as published' },
	{ name: 'original-intent', build: 'original-intent', app: 'original', label: 'Original, every link prefetch="intent"' },
	{ name: 'original-viewport', build: 'original-viewport', app: 'original', label: 'Original, every link prefetch="viewport"' },
	{ name: 'original-intent-cached', build: 'original-intent-cached', app: 'original', label: 'Original, every link "intent", prefetched data kept 10 s' },
	{ name: 'original-viewport-cached', build: 'original-viewport-cached', app: 'original', label: 'Original, every link "viewport", prefetched data kept 10 s' },
	{ name: 'port-default', build: 'port-default', app: 'port', label: 'Port, Markless default prefetch' },
	{ name: 'port-noprefetch', build: 'port-noprefetch', app: 'port', label: 'Port, prefetch: false' },
	{ name: 'original-again', build: 'original', app: 'original', label: 'Original, as published (second process)', again: 'original' },
	{ name: 'port-default-again', build: 'port-default', app: 'port', label: 'Port, Markless default (second process)', again: 'port-default' },
].map((version, i) => ({ ...version, serverPort: PORTS + 1 + i, proxyPort: PORTS + 51 + i }));

/** rtt in ms; down and up in kilobits a second, 0 for no limit. `urgentFirst`: the line follows the browser's priorities instead of sharing equally. */
export const NETWORKS = {
	none: { label: 'none added', rtt: 0, down: 0, up: 0 },
	rtt40: { label: '40 ms', rtt: 40, down: 0, up: 0 },
	'4g': { label: '150 ms, 9 Mbit/s (4G-like)', rtt: 150, down: 9000, up: 9000 },
	slow3g: { label: '400 ms, 400 kbit/s (slow 3G-like)', rtt: 400, down: 400, up: 400 },
	'4g-urgent': { label: '150 ms, 9 Mbit/s, urgent files first', rtt: 150, down: 9000, up: 9000, urgentFirst: true },
	'slow3g-urgent': { label: '400 ms, 400 kbit/s, urgent files first', rtt: 400, down: 400, up: 400, urgentFirst: true },
};

export const VIEWPORT = { width: 1280, height: 1100 };
/** How long the mouse button stays down, ms. 0 gives nothing to a version that starts loading at the press instead of the release. */
export const HOLD = Number(process.env.BENCH_HOLD ?? 0);
export const HOVER = 200;
export const RAPID_GAP = 100;

const ALL = VERSIONS.filter((v) => !v.again).map((v) => v.name);
const WITH_AGAIN = VERSIONS.map((v) => v.name);
const cell = (journey, o = {}) => ({ journey, delay: 500, hover: false, network: 'none', cpu: 1, browser: 'chromium', versions: ALL, ...o });
export const cellId = (c) => [c.journey, c.browser, `net=${c.network}`, `cpu=${c.cpu}x`, `after=${c.delay}`, c.hover ? 'hover' : 'nohover'].join(' ');
const timings = [0, 500, 3000].flatMap((delay) => [false, true].map((hover) => ({ delay, hover })));
const nets = Object.keys(NETWORKS);

export const PROFILES = {
	// Does everything work: one sample of each kind.
	smoke: () => [
		{ reps: 1, cells: [cell('switch'), cell('switch', { delay: 0 }), cell('rapid'), cell('edit'), cell('users'), cell('backforward'), cell('first'), cell('switch', { browser: 'webkit' }), cell('switch', { browser: 'firefox' }), cell('switch', { network: '4g' }), cell('switch', { network: 'slow3g' }), cell('switch', { cpu: 4 })] },
	],
	// A first look in one or two hours: every condition is touched, not every combination.
	provisional: () => [
		{
			reps: 30,
			cells: [
				...timings.map((t) => cell('switch', { ...t, versions: t.delay === 500 && !t.hover ? WITH_AGAIN : ALL })),
				cell('switch', { network: '4g', versions: WITH_AGAIN }),
			],
		},
		{
			reps: 10,
			cells: [
				cell('switch', { network: 'rtt40' }),
				cell('switch', { network: '4g', delay: 0 }),
				cell('switch', { network: '4g', hover: true }),
				cell('switch', { cpu: 4 }),
				cell('rapid'),
				cell('rapid', { network: '4g' }),
				cell('switch', { browser: 'webkit' }),
				cell('switch', { browser: 'firefox' }),
				cell('switch', { browser: 'webkit', network: '4g' }),
				cell('switch', { browser: 'firefox', network: '4g' }),
				...['users', 'edit', 'backforward', 'first'].flatMap((j) => [cell(j), cell(j, { network: '4g' })]),
			],
		},
		{ reps: 6, cells: [cell('switch', { network: 'slow3g' }), cell('first', { network: 'slow3g' })] },
		{ reps: 10, cells: ['4g-urgent', 'slow3g-urgent'].flatMap((network) => [cell('switch', { network }), cell('first', { network })]) },
	],
	// The numbers to quote.
	full: () => [
		{
			reps: 40,
			cells: [
				...nets.flatMap((network) => timings.map((t) => cell('switch', { ...t, network, versions: t.delay === 500 && !t.hover ? WITH_AGAIN : ALL }))),
				...['none', '4g'].flatMap((network) => timings.map((t) => cell('switch', { ...t, network, cpu: 4 }))),
				...nets.map((network) => cell('rapid', { network })),
				cell('rapid', { cpu: 4 }),
				...['webkit', 'firefox'].flatMap((browser) => ['none', '4g'].flatMap((network) => timings.filter((t) => t.delay < 3000).map((t) => cell('switch', { ...t, network, browser })))),
			],
		},
		{
			reps: 30,
			cells: [
				...nets.flatMap((network) => [...['users', 'edit'].flatMap((j) => [cell(j, { network }), cell(j, { network, hover: true })]), cell('backforward', { network }), cell('first', { network })]),
				...['users', 'edit', 'backforward', 'first'].map((j) => cell(j, { cpu: 4 })),
			],
		},
	],
};
