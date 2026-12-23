#!/usr/bin/env node
// report.mjs <out>: turns results/raw/<out>.jsonl into results/<out>.md and results/<out>.json. Every number can be made again from the raw file.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { NETWORKS, RESULTS, VERSIONS } from './config.mjs';

const out = process.argv[2] ?? 'full';
const rows = readFileSync(path.join(RESULTS, 'raw', `${out}.jsonl`), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
const runs = rows.filter((r) => r.kind === 'run'), slices = rows.filter((r) => r.kind === 'slice'), samples = rows.filter((r) => r.kind === 'sample');
const label = Object.fromEntries(VERSIONS.map((v) => [v.name, v.label]));
const order = VERSIONS.map((v) => v.name);

const quantile = (sorted, q) => { const at = (sorted.length - 1) * q, low = Math.floor(at); return sorted[low] + ((sorted[low + 1] ?? sorted[low]) - sorted[low]) * (at - low); };
const sorted = (list) => Float64Array.from(list).sort();
let state = 1;
const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const draw = (list) => sorted(list.map(() => list[Math.floor(random() * list.length)]));
/** Median and 95th percentile, each with a 95% interval from 2,000 bootstrap resamples (fixed seed). */
function stats(list) {
	if (!list.length) return null;
	state = 1;
	const all = sorted(list), medians = [], highs = [];
	for (let i = 0; i < 2000; i++) { const s = draw(list); medians.push(quantile(s, 0.5)); highs.push(quantile(s, 0.95)); }
	const interval = (l) => { const s = sorted(l); return [quantile(s, 0.025), quantile(s, 0.975)]; };
	return { n: list.length, median: quantile(all, 0.5), medianInterval: interval(medians), p95: quantile(all, 0.95), p95Interval: interval(highs) };
}
function difference(a, b) {
	state = 1;
	const d = [];
	for (let i = 0; i < 2000; i++) d.push(quantile(draw(b), 0.5) - quantile(draw(a), 0.5));
	const s = sorted(d);
	return { ms: quantile(sorted(b), 0.5) - quantile(sorted(a), 0.5), interval: [quantile(s, 0.025), quantile(s, 0.975)] };
}
const median = (list) => { const l = list.filter((n) => typeof n === 'number' && !Number.isNaN(n)); return l.length ? quantile(sorted(l), 0.5) : null; };

const PRESSES = { 'first-home': { 0: 'First load: home' }, 'first-shelf': { 0: 'First load: a shelf of 40 products' }, 'first-product': { 0: 'First load: a product' }, browse: { 1: 'Category to shelf', 2: 'Shelf to product' }, search: { 1: 'Search: first letter to first result' }, add: { 1: 'Add to cart: press to "Item added"' }, count: { 1: 'Add to cart: press to the count in the header' }, order: { 1: 'Product to order, one thing in the cart' } };
const cells = new Map();
for (const s of samples)
	for (const [step, name] of Object.entries(PRESSES[s.journey])) {
		const id = `${s.id} step=${step}`;
		if (!cells.has(id)) cells.set(id, { id, press: name, journey: s.journey, step: +step, network: s.network, cpu: s.cpu, delay: s.delay, hover: s.hover, versions: {} });
		(cells.get(id).versions[s.version] ??= []).push(s);
	}
const summary = [];
for (const cell of cells.values()) {
	for (const version of order) {
		const list = cell.versions[version];
		if (!list) continue;
		const good = list.filter((s) => !s.failed).map((s) => ({ s, press: s.steps.find((p) => p.step === cell.step) }));
		const timed = good.filter(({ press }) => press && !press.failed);
		summary.push({
			...cell, versions: undefined, version, taken: list.length, failed: list.length - timed.length, right: good.filter(({ s }) => s.right).length,
			ms: stats(timed.map(({ press }) => press.ms)), inPageMs: median(timed.map(({ press }) => press.domMs)), newDocument: timed.filter(({ press }) => press.newDocument).length,
			shift: median(timed.map(({ press }) => press.shift)),
			requestsBefore: median(timed.map(({ press }) => press.requestsBefore)), bytesBefore: median(timed.map(({ press }) => press.bytesBefore)),
			requests: median(good.map(({ s }) => s.requests)), bytes: median(good.map(({ s }) => s.bytes)), scriptMs: median(good.map(({ s }) => s.scriptMs)), taskMs: median(good.map(({ s }) => s.taskMs)),
			serverErrors: good.reduce((n, { s }) => n + s.serverErrors, 0),
		});
	}
}

const ms = (n) => (n === null || n === undefined ? '–' : n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(0));
const kb = (n) => (n === null ? '–' : Math.round(n / 1000).toLocaleString('en-US'));
const table = (head, body) => [`| ${head.join(' | ')} |`, `| ${head.map((_, i) => (i ? '---:' : '---')).join(' | ')} |`, ...body.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const first = (r) => r.journey.startsWith('first');
const timing = (r) => (first(r) ? '' : `, ${r.delay ? `${r.delay / 1000} s after the page appeared` : 'as soon as the page appeared'}${r.hover ? '' : ', the mouse not resting there first'}`);
const title = (r) => `${r.press}${timing(r)}; network ${NETWORKS[r.network].label}${r.cpu > 1 ? `, processor ${r.cpu}x slower` : ''}`;
const head = ['Version', 'Median ms (95% interval)', '95th percentile ms (interval)', 'Right page', 'Requests before / total', 'KB before / total', 'Script ms, whole journey', 'Layout shift', 'Whole new document'];
const line = (r) => [
	label[r.version],
	r.ms ? `**${ms(r.ms.median)}** (${ms(r.ms.medianInterval[0])}–${ms(r.ms.medianInterval[1])})` : 'no result',
	r.ms ? `${ms(r.ms.p95)} (${ms(r.ms.p95Interval[0])}–${ms(r.ms.p95Interval[1])})` : '–',
	`${r.right}/${r.taken}${r.failed ? `, ${r.failed} without a time` : ''}`,
	first(r) ? `– / ${ms(r.requests)}` : `${ms(r.requestsBefore)} / ${ms(r.requests)}`,
	first(r) ? `– / ${kb(r.bytes)}` : `${kb(r.bytesBefore)} / ${kb(r.bytes)}`,
	ms(r.scriptMs), r.shift === null ? '–' : r.shift.toFixed(3), `${r.newDocument}/${r.taken - r.failed}`,
];
const section = (list) => table(head, list.map(line));

const md = [];
md.push(`# Speed beside the original: \`${out}\`\n`);
const quiet = slices.filter((s) => s.quiet).length;
const pct = (n) => `${Math.round(n * 100)}%`;
const range = (list) => { const s = sorted(list); return `median ${pct(quantile(s, 0.5))}, from ${pct(s[0])} to ${pct(s.at(-1))}`; };
const run = runs.at(-1);
md.push(
	`Taken ${samples[0]?.at.slice(0, 16)} to ${samples.at(-1)?.at.slice(0, 16)} UTC; ${samples.length} samples in ${slices.length} short runs; order seed ${run.seed}; the mouse button held ${run.hold} ms.`,
	`Original at \`${run.built.originalCommit.slice(0, 12)}\`, port at \`${run.built.portCommit.slice(0, 12)}\` (Markless ${run.built.markless}).`,
	`${run.machine.model}, ${run.machine.cores} cores, ${run.machine.memoryGb} GB, ${run.machine.system}, Node ${run.machine.node}; Chromium ${run.browsers.chromium} (Playwright ${run.playwright}).`,
	`Processor of the whole machine just before each run: ${slices.length ? range(slices.map((s) => s.busyBefore)) : '–'} busy; during it: ${slices.length ? range(slices.map((s) => s.busyDuring)) : '–'}. ${quiet} of ${slices.length} runs started under the limit; the others started after the longest wait allowed.\n`,
);
// One line a condition: who is first, and is the difference larger than chance?
const values = (id, version) => cells.get(id).versions[version].filter((s) => !s.failed).map((s) => s.steps.find((p) => p.step === cells.get(id).step)).filter((p) => p && !p.failed).map((p) => p.ms);
const pairs = [...cells.values()].filter((c) => c.versions.original && c.versions.port).map((c) => { const by = (v) => summary.find((r) => r.id === c.id && r.version === v); return { c, o: by('original'), p: by('port'), d: difference(values(c.id, 'original'), values(c.id, 'port')) }; }).filter(({ o, p }) => o.ms && p.ms);
for (const network of Object.keys(NETWORKS)) {
	const list = pairs.filter(({ c }) => c.network === network);
	if (!list.length) continue;
	const place = ({ c }) => [Object.keys(PRESSES).indexOf(c.journey), c.step, c.cpu, -c.delay];
	list.sort((a, b) => { const x = place(a), y = place(b); const i = x.findIndex((n, j) => n !== y[j]); return i < 0 ? 0 : x[i] - y[i]; });
	md.push(`## Network: ${NETWORKS[network].label}\n\n${table(['What', 'Original ms', 'Port ms', 'Port minus original (95% interval)', 'First', 'Requests, original / port', 'KB, original / port'], list.map(({ c, o, p, d }) => [`${c.press}${c.delay ? '' : ', pressed at once'}${c.cpu > 1 ? `, processor ${c.cpu}x slower` : ''}`, ms(o.ms.median), ms(p.ms.median), `${d.ms.toFixed(0)} (${d.interval[0].toFixed(0)} to ${d.interval[1].toFixed(0)})`, d.interval[0] > 0 ? '**original**' : d.interval[1] < 0 ? 'port' : 'no difference', `${ms(o.requests)} / ${ms(p.requests)}`, `${kb(o.bytes)} / ${kb(p.bytes)}`]))}\n`);
}
md.push('Requests and bytes are of the whole visit, everything loaded ahead included.\n');

const again = summary.filter((r) => r.version.endsWith('-again'));
if (again.length) {
	const valuesOf = (id, version) => cells.get(id).versions[version].filter((s) => !s.failed).map((s) => s.steps.find((p) => p.step === cells.get(id).step)).filter((p) => p && !p.failed).map((p) => p.ms);
	const checks = again.filter((r) => valuesOf(r.id, r.version).length).map((r) => { const base = r.version.replace('-again', ''); return { r, base, d: difference(valuesOf(r.id, base), valuesOf(r.id, r.version)) }; });
	md.push(`## Does the harness agree with itself?\n\nThe same build, served by a second process and measured as if it were another version. The difference should be about zero; a difference between two versions smaller than the ones here means nothing.\n\n${table(['Condition', 'Version', 'First ms', 'Second ms', 'Difference (95% interval)', 'Zero inside the interval'], checks.map(({ r, base, d }) => [`${r.press}, ${NETWORKS[r.network].label}`, label[base], ms(summary.find((s) => s.id === r.id && s.version === base).ms.median), ms(r.ms.median), `${d.ms.toFixed(1)} (${d.interval[0].toFixed(1)} to ${d.interval[1].toFixed(1)})`, d.interval[0] <= 0 && d.interval[1] >= 0 ? 'yes' : '**no**']))}\n`);
}

md.push('## Every condition\n');
const ids = pairs.map(({ c }) => c.id);
for (const id of ids) { const list = summary.filter((r) => r.id === id && !r.version.endsWith('-again')); md.push(`### ${title(list[0])}\n\n${section(list)}\n`); }

const failures = samples.filter((s) => s.failed || !s.right || s.serverErrors);
const why = {};
for (const s of failures) { const k = `${label[s.version]}: ${s.failed ?? (!s.right ? `wrong page at the end (${JSON.stringify(s.shown)})` : 'a request the server refused')} in ${s.id}`; why[k] = (why[k] ?? 0) + 1; }
md.push(`## What went wrong\n\n${failures.length ? Object.entries(why).map(([k, n]) => `- ${n} x ${k}`).join('\n') : 'Nothing: every sample ended on the right page.'}\n`);
writeFileSync(path.join(RESULTS, `${out}.md`), md.join('\n'));
writeFileSync(path.join(RESULTS, `${out}.json`), JSON.stringify({ run, slices: slices.length, quietSlices: quiet, cells: summary }, null, '\t') + '\n');
console.log(`[report] results/${out}.md`);
