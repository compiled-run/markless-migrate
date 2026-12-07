import assert from 'node:assert/strict';
import { test } from 'node:test';
import { split } from '../scripts/check-shards.ts';
import { AUDIT_SHARE, auditConfirm, auditDiff, auditLines, auditPick } from '../src/check/reuse-audit.ts';
import type { RouteResult } from '../src/check/types.ts';

const routes = Array.from({ length: 200 }, (_, i) => `/r${i}`);

test('the audit picks a seeded one in twenty of the reused routes, the same for the same seed, and at least one', () => {
	const one = auditPick(routes, AUDIT_SHARE, 'seed-a');
	assert.equal(one.length, 10);
	assert.deepEqual(auditPick(routes, AUDIT_SHARE, 'seed-a'), one);
	assert.deepEqual(auditPick([...routes].reverse(), AUDIT_SHARE, 'seed-a'), one, 'the order they come in does not matter');
	assert.notDeepEqual(auditPick(routes, AUDIT_SHARE, 'seed-b'), one);
	assert.equal(auditPick(routes.slice(0, 3), AUDIT_SHARE, 'seed-a').length, 1);
	assert.deepEqual(auditPick([], AUDIT_SHARE, 'seed-a'), []);
	// Over many seeds every route is picked now and then: no route is never audited.
	const seen = new Set(Array.from({ length: 400 }, (_, i) => auditPick(routes, AUDIT_SHARE, `s${i}`)).flat());
	assert.equal(seen.size, routes.length);
});

const result = (failures: Partial<RouteResult['failures'][number]>[], extra: Partial<RouteResult> = {}) => ({ route: '/a', ok: !failures.length, dimensions: {}, failures: failures.map((f) => ({ route: '/a', expected: '', actual: '', ...f })), weight: { old: {}, new: {} }, visualDiffs: [], shots: [], ...extra }) as unknown as RouteResult;

test("a shard picks route by route with the run's seed: every shard picks the same routes, about one in twenty in all", () => {
	const all = auditPick(routes, AUDIT_SHARE, 'run-1', true);
	assert.deepEqual([...auditPick(routes.slice(0, 100), AUDIT_SHARE, 'run-1', true), ...auditPick(routes.slice(100), AUDIT_SHARE, 'run-1', true)].sort(), all);
	const many = Array.from({ length: 4000 }, (_, i) => `/p${i}`);
	const share = auditPick(many, AUDIT_SHARE, 'run-1', true).length / many.length;
	assert.ok(share > 0.04 && share < 0.06, String(share));
	assert.deepEqual(auditPick(['/only'], AUDIT_SHARE, 'run-1', true).length <= 1, true, 'a shard of one route need not audit it');
});

test('a full check that finds what the reused one found passes; any finding only one has fails, named', () => {
	const reused = result([{ dimension: 'behaviour', check: 'click button "Open"' }, { dimension: 'visual', check: 'desktop screenshot', actual: '3.1% differ' }]);
	assert.equal(auditDiff('/a', 'whole', reused, result([{ dimension: 'visual', check: 'desktop screenshot', actual: '3.4% differ' }, { dimension: 'behaviour', check: 'click button "Open"' }])), undefined, 'numbers in a message are not compared');
	const missed = auditDiff('/a', 'stages', reused, result([{ dimension: 'visual', check: 'desktop screenshot' }, { dimension: 'behaviour', check: 'click button "Open"' }, { dimension: 'behaviour', check: 'press Escape' }]));
	assert.deepEqual(missed, { route: '/a', level: 'stages', onlyReused: [], onlyFull: ['behaviour | press Escape'] });
	assert.match(auditLines({ seed: 's1', share: AUDIT_SHARE, checked: ['/a', '/b'], differing: [missed!] }), /seed s1, 5%\): 2 routes checked again in full, 1 differ, confirmed by a second full check\.\nConfirmed differences:\n {2}\/a \(stage rows reused\):\n {4}only in full: behaviour \| press Escape/);
	assert.ok(auditDiff('/a', 'whole', reused, result([{ dimension: 'behaviour', check: 'click button "Open"' }, { dimension: 'visual', check: 'desktop screenshot', accepted: true } as never])), 'an accepted finding is another finding');
});

test('a difference fails the run only when a second full check agrees with the first; one they do not share is named as noise', () => {
	const reused = result([{ dimension: 'behaviour', check: 'click tab "bun"' }, { dimension: 'behaviour', check: 'click button "Open"' }]);
	const first = result([{ dimension: 'behaviour', check: 'press Escape' }, { dimension: 'motion', check: 'the dialog, closing' }]);
	const second = result([{ dimension: 'behaviour', check: 'press Escape' }, { dimension: 'behaviour', check: 'click tab "bun"' }]);
	const diff = auditDiff('/a', 'stages', reused, first)!;
	const { confirmed, noise } = auditConfirm(diff, second);
	// Both full checks lack "Open" and find "Escape": reuse got those wrong. They split on "bun" and on the motion: noise.
	assert.deepEqual(confirmed, { route: '/a', level: 'stages', onlyReused: ['behaviour | click button "Open"'], onlyFull: ['behaviour | press Escape'] });
	assert.deepEqual(noise, { route: '/a', level: 'stages', onlyReused: ['behaviour | click tab "bun"'], onlyFull: ['motion | the dialog, closing'] });
	assert.deepEqual(auditConfirm(diff, result([], { infrastructure: { message: 'timeout' } as never })).confirmed, undefined, 'a second check that could not run confirms nothing');
	const text = auditLines({ seed: 's', share: AUDIT_SHARE, checked: ['/a'], differing: [confirmed!], noise: [noise!] });
	assert.match(text, /1 differ, confirmed by a second full check; 1 with differences the two full checks did not share/);
	assert.match(text, /Confirmed differences:\n {2}\/a \(stage rows reused\):\n {4}only with reuse: behaviour \| click button "Open"/);
	assert.match(text, /Checker noise:\n {2}\/a \(stage rows reused\):\n {4}only with reuse: behaviour \| click tab "bun"/);
});

test('page-load timings and navigation, measured at the run level, and a check that could not run are not what the audit compares', () => {
	const reused = result([{ dimension: 'load', check: 'page load: slow network, webkit Regular 2G: First painted frame' }]);
	assert.equal(auditDiff('/a', 'whole', reused, result([])), undefined);
	assert.equal(auditDiff('/a', 'whole', result([{ dimension: 'navigation', check: 'back to /a: stylesheets' }]), result([])), undefined);
	assert.equal(auditDiff('/a', 'whole', result([{ dimension: 'http', check: 'status' }]), result([], { infrastructure: { message: 'timeout' } as never })), undefined);
});

test("the routes the selection sends to be audited go to the shard that checks them", () => {
	const shards = split({ routes: ['/a', '/b', '/c', '/d'], audit: ['/c'] }, 2);
	assert.deepEqual(shards.map((s) => s.audit), [['/c'], []]);
	assert.equal(split({ routes: ['/a', '/b'] }, 2)[0]!.audit, undefined);
	assert.deepEqual(split({ routes: ['/a', '/b'], audit: [] }, 2).map((s) => s.audit), [[], []], 'named empty: no shard picks its own');
});

test("what reuse keeps beside the verdicts (a route's server answers, the audit's routes) is not what check judge compares; ok is", async () => {
	const { reportDifferences } = await import('../src/check/judge.ts');
	const route = { route: '/a', ok: true, dimensions: {}, failures: [], weight: { old: {}, new: {} }, visualDiffs: [], shots: [] };
	const judged = { version: 1, old: 'o', new: 'n', startedAt: 't', ok: true, routes: [route] } as never;
	const { jsonReport } = await import('../src/check/report-judge.ts');
	const plain = jsonReport(judged, {}) as unknown as { routes: Record<string, unknown>[] };
	const written = { ...plain, audit: { seed: 's', share: 0.05, checked: ['/a'], differing: [] }, routes: plain.routes.map((r) => ({ ...r, answered: { '/api/x': '200 h' } })) };
	assert.deepEqual(reportDifferences(written, judged), []);
	assert.equal(reportDifferences({ ...written, ok: false }, judged).length, 1);
});
