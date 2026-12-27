// The check command's flags, apart from the CLI so a step that keys routes before check runs (scripts/check-select.ts)
// reads them as check does, and the options' part of a route's reuse key.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

export const TIMING_FLAGS = {
	'no-responsiveness': { type: 'boolean' },
	'interaction-budget': { type: 'string' },
	'cpu-throttle': { type: 'string' },
	'network-latency': { type: 'string' },
	'interaction-controls': { type: 'string' },
	'no-motion': { type: 'boolean' },
	'no-embeds': { type: 'boolean' },
	'no-probes': { type: 'boolean' },
	'no-control-parity': { type: 'boolean' },
	'control-webkit': { type: 'boolean' },
	'busy-cpu': { type: 'boolean' },
	'behaviour-engine': { type: 'string', multiple: true },
	'no-behaviour-engines': { type: 'boolean' },
	'no-behaviours': { type: 'boolean' },
	'no-media': { type: 'boolean' },
	'no-shortcuts': { type: 'boolean' },
	'no-long-press': { type: 'boolean' },
	'no-feel': { type: 'boolean' },
	'feel-quick': { type: 'boolean' },
	'feel-controls': { type: 'string' },
	'no-reentry': { type: 'boolean' },
	'no-layer-drag': { type: 'boolean' },
	'no-touch': { type: 'boolean' },
	touch: { type: 'string' },
	'no-navigation': { type: 'boolean' },
	'no-load': { type: 'boolean' },
	'load-runs': { type: 'string' },
	'load-cpu': { type: 'string' },
	'psi-key': { type: 'string' },
	'psi-runs': { type: 'string' },
	'no-psi': { type: 'boolean' },
	'slow-network': { type: 'string', multiple: true },
	'slow-network-browser': { type: 'string', multiple: true },
	'slow-network-runs': { type: 'string' },
	'slow-network-control': { type: 'string' },
	'slow-network-concurrency': { type: 'string' },
	'no-slow-network': { type: 'boolean' },
	'no-nav-timing': { type: 'boolean' },
	'nav-timing-runs': { type: 'string' },
	'nav-timing-layouts': { type: 'string' },
	'nav-timing-cell': { type: 'string', multiple: true },
	'nav-timing-cells': { type: 'string' },
	'no-waste': { type: 'boolean' },
	'waste-profile': { type: 'string' },
	'js-budget': { type: 'string' },
	'waste-maps': { type: 'string' },
	reference: { type: 'string', multiple: true },
	'nav-entries': { type: 'string' },
	'nav-destinations': { type: 'string' },
} as const;

export const CHECK_OPTIONS = {
	observations: { type: 'string' },
	original: { type: 'string' },
	'original-build': { type: 'string' },
	old: { type: 'string' },
	new: { type: 'string' },
	route: { type: 'string', multiple: true },
	json: { type: 'boolean' },
	open: { type: 'boolean' },
	source: { type: 'string' },
	'old-hash-routes': { type: 'boolean' },
	data: { type: 'string' },
	'live-window': { type: 'string' },
	staging: { type: 'boolean' },
	block: { type: 'string', multiple: true },
	allow: { type: 'string', multiple: true },
	'no-freeze': { type: 'boolean' },
	'server-clock': { type: 'boolean' },
	time: { type: 'string' },
	seed: { type: 'string' },
	timezone: { type: 'string' },
	locale: { type: 'string' },
	auth: { type: 'string' },
	header: { type: 'string', multiple: true },
	cookie: { type: 'string', multiple: true },
	'user-agent': { type: 'string' },
	all: { type: 'boolean' },
	'allow-unchecked': { type: 'boolean' },
	changed: { type: 'boolean' },
	reuse: { type: 'string' },
	'engine-pass': { type: 'string' },
	closures: { type: 'string' },
	'audit-seed': { type: 'string' },
	concurrency: { type: 'string' },
	'new-source': { type: 'string' },
	'journey-budget': { type: 'string' },
	'max-journeys': { type: 'string' },
	'journey-depth': { type: 'string' },
	timeout: { type: 'string' },
	only: { type: 'string' },
	'every-dimension': { type: 'boolean' },
	'no-cache': { type: 'boolean' },
	resume: { type: 'boolean' },
	targets: { type: 'string' },
	'write-targets': { type: 'string' },
	'site-targets': { type: 'string' },
	'layout-survey': { type: 'string' },
	'write-layout-survey': { type: 'string' },
	slices: { type: 'string' },
	'slice-dir': { type: 'string' },
	slice: { type: 'string' },
	'continue-dir': { type: 'string' },
	...TIMING_FLAGS,
} as const;

/**
 * Flags that do not change what a route's check finds: where things are read from and written to, how many run at once,
 * how long they may take, the route list, and reuse itself. Also `original`: the old side read from the original's dataset
 * is the old side observed (the dataset canary proves it), and only some shards of a run hold a dataset; and
 * `layout-survey`, which the run works out from the original and `site-targets`, both keyed. `psi-key` is a credential.
 */
export const UNKEYED: ReadonlySet<string> = new Set(['observations', 'original', 'route', 'json', 'open', 'all', 'allow-unchecked', 'changed', 'reuse', 'closures', 'audit-seed', 'concurrency', 'timeout', 'resume', 'targets', 'write-targets', 'layout-survey', 'write-layout-survey', 'slices', 'slice-dir', 'slice', 'continue-dir', 'psi-key', 'slow-network-concurrency']);

// Flags that name a file whose content is what counts, not where it is.
const BY_CONTENT: ReadonlySet<string> = new Set(['site-targets']);

/** The options' part of a route's reuse key: the check flags `args` name, by value, every flag outside UNKEYED, in any order. */
export function optionsKey(args: readonly string[]): string {
	const { values } = parseArgs({ args: [...args], options: CHECK_OPTIONS, strict: false });
	const kept = Object.entries(values)
		.filter(([name, value]) => !UNKEYED.has(name) && value !== undefined)
		.map(([name, value]) => [name, BY_CONTENT.has(name) && typeof value === 'string' ? `content ${createHash('sha256').update(readFileSync(value)).digest('hex')}` : Array.isArray(value) ? [...value].sort() : value] as const)
		.sort(([a], [b]) => (a < b ? -1 : 1));
	return createHash('sha256').update(JSON.stringify(kept)).digest('base64url').slice(0, 22);
}
