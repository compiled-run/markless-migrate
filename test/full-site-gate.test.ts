import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { ahead, routeCount, runSize, SLOTS, SUBSET } from '../scripts/full-site-gate.ts';

test('a run is full-site at 50 routes or more, or with no route list at all', () => {
	const files: Record<string, string> = { 'all.json': JSON.stringify({ routes: Array(534).fill('/'), endpoints: [] }), 'few.json': JSON.stringify({ routes: Array(25).fill('/') }), 'few.txt': '/a\n\n# note\n/b\n' };
	const read = (p: string) => files[p]!;
	assert.equal(SUBSET, 50);
	assert.equal(routeCount('', read), Infinity);
	assert.equal(routeCount('all.json', read), 534);
	assert.equal(routeCount('few.json', read), 25);
	assert.equal(routeCount('few.txt', read), 2);
	assert.equal(routeCount('count:0', read), 0);
	assert.equal(routeCount('words: /a /b  /c ', read), 3);
});

test('admitted runs and older waiting runs are ahead; a newer waiting run and a run without the gate are not', () => {
	const me = { id: 5, created: '2026-10-31T05:00:00Z', step: 'waiting' as const };
	const runs = [
		me,
		{ id: 9, created: '2026-10-31T06:00:00Z', step: 'admitted' as const },
		{ id: 3, created: '2026-10-31T04:00:00Z', step: 'waiting' as const },
		{ id: 7, created: '2026-10-31T05:30:00Z', step: 'waiting' as const },
		{ id: 2, created: '2026-10-31T03:00:00Z', step: 'none' as const },
	];
	assert.equal(SLOTS, 2);
	assert.equal(ahead(me, runs), 2);
	assert.equal(ahead({ id: 3, created: '2026-10-31T04:00:00Z', step: 'waiting' }, runs), 1);
	assert.equal(ahead(me, runs.filter((r) => r.id !== 9)), 1);
});

// Check runs 47990471608 and 47990516778 checked 3 routes and 1 of shadcn's 612 (the routes input) and were sized by the
// whole targets file: each held one of the two full-site slots for hours, and a whole-site run waited behind them.
test("a run of some routes of a targets file is sized by its own route list, not the file's", () => {
	const files: Record<string, string> = { 'all.json': JSON.stringify({ routes: Array(612).fill('/') }) };
	const read = (p: string) => files[p]!;
	assert.equal(runSize('all.json', '/docs/a /docs/b /docs/c', read), 3);
	assert.equal(runSize('all.json', '  ', read), 612, 'no route list: the whole file');
	assert.equal(runSize('all.json', undefined, read), 612);
	const size = (...args: string[]) => execFileSync(process.execPath, [new URL('../scripts/full-site-gate.ts', import.meta.url).pathname, 'size', ...args], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
	assert.equal(size('deploy/shadcn-ui/check-targets.json', '/docs/components/radix/input-otp /docs/installation /docs/components/base/kbd'), 'full=false');
	assert.equal(size('deploy/shadcn-ui/check-targets.json', ''), 'full=true');
	assert.equal(size('deploy/shadcn-ui/check-targets.json'), 'full=true');
});
