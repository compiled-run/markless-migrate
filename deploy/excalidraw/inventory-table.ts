// usage: node deploy/excalidraw/inventory-table.ts <compare-panel log>...: the inventory as a markdown table (one row per interaction:
// journey yes/no, same as the original yes/no, why left out or what differs), its counts, and the action registry's coverage.
import { readFileSync } from 'node:fs';
import { ACTIONS, ROWS, type Row } from './inventory.ts';

// Each journey's log line, by name: `name: static …, frames …[, files …]`.
const results = new Map<string, string>();
for (const file of process.argv.slice(2)) {
	for (const line of readFileSync(file, 'utf8').split('\n')) {
		const at = line.indexOf(': static ');
		if (at > 0) results.set(line.slice(0, at), line.slice(at + 2));
	}
}

const SAME = /^static 0( \/ 0)*, interactive 0( \/ 0)*(, export preview 0( \/ 0)*)*(, minimap 0( \/ 0)*)?, stored elements same( \/ same)*, controls missing \(original\/port\) \d+\/\d+, frames same(, files same)?$/;
const journeyOf = (row: Row): string | undefined => row.journey ?? (row.reason ? undefined : `${row.source}: ${row.name}`);
const brief = (result: string): string =>
	result
		.split(/, (?=static|interactive|export|minimap|stored|controls|frames|files)/)
		.filter((part) => !/^(static|interactive|export preview|minimap) 0( \/ 0)*$|^stored elements same( \/ same)*$|^controls missing|^frames same$|^files same$/.test(part))
		.join('; ')
		.replace(/\|/g, '/')
		.slice(0, 160);

let covered = 0;
let same = 0;
let differ = 0;
const outside: Record<string, number> = {};
const lines = ['| Source | Interaction | Journey | Same as original | Left out because / what differs |', '| --- | --- | --- | --- | --- |'];
for (const row of ROWS) {
	const journey = journeyOf(row);
	const result = journey && results.get(journey);
	if (!result) {
		const why = row.reason ?? `no journey yet (${journey})`;
		outside[row.reason ?? 'no journey yet'] = (outside[row.reason ?? 'no journey yet'] ?? 0) + 1;
		lines.push(`| ${row.source} | ${row.name} | no | - | ${why} |`);
		continue;
	}
	covered++;
	const isSame = SAME.test(result);
	if (isSame) same++;
	else differ++;
	lines.push(`| ${row.source} | ${row.name} | yes | ${isSame ? 'yes' : 'no'} | ${isSame ? '' : brief(result)} |`);
}
console.log(lines.join('\n'));
console.log(`\nTotal ${ROWS.length}, covered ${covered}, same ${same}, differ ${differ}, not run ${ROWS.length - covered}:`);
for (const [why, count] of Object.entries(outside).sort((a, b) => b[1] - a[1])) console.log(`- ${count}: ${why}`);
const actionRows = Object.entries(ACTIONS);
const run = actionRows.filter(([, by]) => /^(help|palette|context menu|journey|gesture) /.test(by)).length;
console.log(`\nAction registry: ${actionRows.length} actions, ${run} run by a row or journey above, ${actionRows.length - run} not run (each with its reason in deploy/excalidraw/inventory.ts).`);
