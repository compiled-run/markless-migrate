// What is compared, and under which conditions. The harness is that of bench/epic-navigation (its proxy, probe and statistics), with this shop's journeys.
import { homedir } from 'node:os';
import path from 'node:path';

export const HERE = import.meta.dirname;
export const REPO = path.resolve(HERE, '../../..');
export const DATA = process.env.NEXTFASTER_DATA ?? path.join(homedir(), '.mm-pg/nextfaster');
export const WORK = path.join(DATA, 'speed');
export const RESULTS = path.join(HERE, 'results');

const PORTS = Number(process.env.BENCH_PORTS ?? 47700);
/** The two `-again` versions are the same builds in a second process: the check that the harness agrees with itself. */
export const VERSIONS = [
	{ name: 'original', app: 'original', label: 'Original' },
	{ name: 'port', app: 'port', label: 'Markless port' },
	{ name: 'original-again', app: 'original', label: 'Original (second process)', again: 'original' },
	{ name: 'port-again', app: 'port', label: 'Markless port (second process)', again: 'port' },
].map((version, i) => ({ ...version, serverPort: PORTS + 1 + i, proxyPort: PORTS + 51 + i }));

/** rtt in ms; down and up in kilobits a second, 0 for no limit. `urgentFirst`: the line follows the browser's priorities instead of sharing equally. */
export const NETWORKS = {
	none: { label: 'none added', rtt: 0, down: 0, up: 0 },
	'4g': { label: '150 ms, 9 Mbit/s (4G-like)', rtt: 150, down: 9000, up: 9000 },
	slow3g: { label: '400 ms, 400 kbit/s (slow 3G-like)', rtt: 400, down: 400, up: 400 },
	'4g-urgent': { label: '150 ms, 9 Mbit/s, urgent files first', rtt: 150, down: 9000, up: 9000, urgentFirst: true },
	'slow3g-urgent': { label: '400 ms, 400 kbit/s, urgent files first', rtt: 400, down: 400, up: 400, urgentFirst: true },
};

export const VIEWPORT = { width: 1280, height: 800 };
/** How long the mouse button stays down, ms. The original moves on when the button goes down, so this matters; people take 50 to 100. */
export const HOLD = Number(process.env.BENCH_HOLD ?? 80);
/** How long the mouse rests on a thing before it is pressed. */
export const HOVER = 200;

const PAIR = ['original', 'port'];
const cell = (journey, o = {}) => ({ journey, delay: 1000, hover: true, network: 'none', cpu: 1, versions: PAIR, ...o });
export const cellId = (c) => [c.journey, `net=${c.network}`, `cpu=${c.cpu}x`, `after=${c.delay}`, c.hover ? 'hover' : 'nohover'].join(' ');
export const JOURNEYS = ['first-home', 'first-shelf', 'first-product', 'browse', 'search', 'add', 'count', 'order'];

export const PROFILES = {
	smoke: () => [{ reps: 1, cells: JOURNEYS.map((j) => cell(j)) }],
	full: () => [
		{ reps: 12, cells: ['none', '4g'].flatMap((network) => JOURNEYS.map((j) => cell(j, { network, versions: j === 'browse' ? VERSIONS.map((v) => v.name) : PAIR }))) },
		{ reps: 12, cells: ['none', '4g'].map((network) => cell('browse', { network, delay: 0, hover: false })) },
		{ reps: 6, cells: [...['first-home', 'first-shelf', 'first-product', 'browse', 'search', 'add'].map((j) => cell(j, { network: '4g-urgent' })), ...['first-shelf', 'browse'].map((j) => cell(j, { cpu: 4 }))] },
	],
	// Apart: one sample takes most of a minute.
	slow: () => [{ reps: 5, cells: ['first-home', 'first-shelf', 'first-product', 'browse', 'search', 'add'].map((j) => cell(j, { network: 'slow3g' })) }],
	// Why the original wins on slow 3G: the same, on a line that sends urgent files before pictures.
	'slow-urgent': () => [{ reps: 5, cells: ['browse', 'search', 'add'].map((j) => cell(j, { network: 'slow3g-urgent' })) }],
};
