import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ElementCoverage, Exploration, RecordedJourney, StepResult } from '../src/check/journeys.ts';
import { audited, instanceOf, pageTarget, partCode, partOwners, recordedParts, recordedRows, type PartInstance } from '../src/check/parts.ts';
import { auditFailures, shareLayout } from '../src/check/report-judge.ts';
import { readClosures } from '../src/check/ship-key.ts';
import type { RouteResult } from '../src/check/types.ts';

const row = (over: Partial<StepResult> = {}): StepResult => ({ url: '/a', added: ['Copied'], removed: [], requests: [], errors: [], announcements: [], focus: 'button "Copy"', navigated: false, ...over });

/** One route's recording: a Copy button at `nth` and its journey, whose step answered with `result`. */
function recording(route: string, nth: number, result: StepResult): { explored: Exploration; runs: RecordedJourney['expected'][][] } {
	const target = { role: 'button', name: 'Copy', nth };
	const journey: RecordedJourney = { name: `click button "Copy"${nth ? ` #${nth + 1}` : ''}`, steps: [{ action: 'click', target }], expected: [result] };
	const element: ElementCoverage = { element: 'button "Copy"', signature: `page|button|Copy|${nth}`, layout: false, by: journey.name, journeys: [journey.name] };
	return { explored: { journeys: [journey], elements: [element], skipped: 0, deferred: [] }, runs: [[journey.expected]] };
}

test('a control of the page’s own content parses from its signature; a layout control or a revealed one does not', () => {
	assert.deepEqual(pageTarget('page|button|Copy|0'), { role: 'button', name: 'Copy', nth: 0 });
	assert.deepEqual(pageTarget('page|tab|a|b|2'), { role: 'tab', name: 'a|b', nth: 2 });
	assert.equal(pageTarget('header|3'), undefined);
	assert.equal(pageTarget('page|button|Menu|0 > menuitem|Copy|0'), undefined);
});

test('recorded rows are the same on two routes when the journeys through the control did the same, wherever the control sits in each page', () => {
	const a = recordedRows('/a', recording('/a', 0, row({ url: '/a' })));
	const b = recordedRows('/b', recording('/b', 2, row({ url: '/b' })));
	assert.equal(a.get('page|button|Copy|0'), b.get('page|button|Copy|2'), 'a step that stayed on its route reads the same, and the target is the control itself');
	const c = recordedRows('/c', recording('/c', 0, row({ url: '/c', added: ['Copied npm install y'] })));
	assert.notEqual(a.get('page|button|Copy|0'), c.get('page|button|Copy|0'), 'a step that answered otherwise is another part');
	const timed = recordedRows('/d', recording('/d', 0, row({ url: '/d', reaction: { regions: [{ x: 1, y: 2, width: 3, height: 4 }], changes: [], answeredMs: 37 } })));
	const untimed = recordedRows('/e', recording('/e', 0, row({ url: '/e', reaction: { regions: [], changes: [], answeredMs: 12 } })));
	assert.equal(timed.get('page|button|Copy|0'), untimed.get('page|button|Copy|0'), 'where and how fast the page answered vary from run to run, as two runs of one route are compared');
});

test('each recorded identity is owned by the first route of the site’s order that shows it; a route with no recording has none', () => {
	const survey = [
		{ route: '/a', layout: [], own: 1, prints: [['page|button|Copy|0', 'print-copy']] as const },
		{ route: '/b', layout: [], own: 1, prints: [['page|button|Copy|2', 'print-copy']] as const },
		{ route: '/c', layout: [], own: 1, prints: [['page|button|Copy|0', 'print-copy']] as const },
	];
	const recordings = new Map([
		['/a', recording('/a', 0, row({ url: '/a' }))],
		['/b', recording('/b', 2, row({ url: '/b' }))],
	]);
	const parts = recordedParts(survey, (route) => recordings.get(route));
	assert.deepEqual(Object.keys(parts.routes), ['/a', '/b']);
	assert.equal(parts.routes['/a']!['page|button|Copy|0'], parts.routes['/b']!['page|button|Copy|2']);
	const owners = partOwners(['/b', '/a', '/c'], parts);
	assert.deepEqual([...owners.values()], [{ route: '/b', signature: 'page|button|Copy|2' }]);
	const reprinted = recordedParts([{ ...survey[1]!, prints: [['page|button|Copy|2', 'another print']] }], (route) => recordings.get(route));
	assert.notEqual(reprinted.routes['/b']!['page|button|Copy|2'], parts.routes['/b']!['page|button|Copy|2'], 'the markup print is part of the identity');
});

test('the audit draws the same controls in every shard for a seed, about its share of them, and another sample for another seed', () => {
	const signatures = Array.from({ length: 4000 }, (_, i) => `page|button|C${i}|0`);
	const drawn = signatures.filter((s) => audited(7, '/docs', s, 0.05));
	assert.deepEqual(drawn, signatures.filter((s) => audited(7, '/docs', s, 0.05)));
	assert.ok(drawn.length > 150 && drawn.length < 250, `${drawn.length} of 4000 at 5%`);
	assert.notDeepEqual(drawn, signatures.filter((s) => audited(8, '/docs', s, 0.05)));
	assert.equal(audited(7, '/docs', signatures[0]!, 0), false);
	assert.equal(audited(7, '/docs', signatures[0]!, 1), true);
});

test('an element belongs to the nearest recorded instance whose root is above it', () => {
	const instances: PartInstance[] = [
		{ component: 'components/figure.tsrx', input: '{}', path: [0, 1, 4], tag: 'figure' },
		{ component: 'components/tabs.tsrx', input: '{}', path: [0, 1, 4, 2], tag: 'div' },
	];
	assert.deepEqual(instanceOf(instances, [0, 1, 4, 2, 0, 1]), { instance: instances[1], inside: [0, 1] });
	assert.deepEqual(instanceOf(instances, [0, 1, 4, 0]), { instance: instances[0], inside: [0] });
	assert.equal(instanceOf(instances, [0, 2]), undefined);
});

test('a component’s code on a page is its own actions’ closures and what the page hands its events to, without the page module’s own symbols', () => {
	const closures = (pageHash: string, registry: string) =>
		readClosures(
			JSON.stringify({
				version: 2,
				modules: ['components/fig.tsrx?markless-symbols', `virtual:markless:symbol:pages%2F${pageHash}.tsrx:h1`, 'lib/parts/registries/r.ts', `pages/${pageHash}.tsrx?markless-symbols`],
				moduleHashes: ['h-fig', `h-page-${pageHash}`, registry, `h-pagefile-${pageHash}`],
				closures: [[0], [1, 2, 3]],
				routes: [{ route: `pages/${pageHash}.tsrx`, consumers: [{ key: 'action:components/fig.tsrx#h9:click', kind: 'action', closure: 0 }, { key: `action:pages/${pageHash}.tsrx#h1:click`, kind: 'action', closure: 1 }] }],
			}),
		);
	const a = partCode(closures('a', 'h-registry'), 'pages/a.tsrx', 'components/fig.tsrx');
	const b = partCode(closures('b', 'h-registry'), 'pages/b.tsrx', 'components/fig.tsrx');
	assert.ok(a);
	assert.equal(a, b, 'the page modules hash with their paths; what they delegate to is the same');
	assert.notEqual(a, partCode(closures('b', 'h-other-registry'), 'pages/b.tsrx', 'components/fig.tsrx'), 'a page that hands its events to other code runs other code');
	assert.equal(partCode(closures('a', ''), 'pages/a.tsrx', 'components/fig.tsrx'), undefined, 'a module with no hash proves nothing');
});

const result = (route: string, elements: ElementCoverage[], failures: RouteResult['failures'] = []): RouteResult =>
	({ route, ok: failures.length === 0, failures, shots: [], dimensions: { behaviour: failures.length ? 'fail' : 'pass' }, coverage: { total: elements.length, exercised: elements.filter((e) => e.by).length, elements, skipped: 0 } }) as unknown as RouteResult;

test('a route that carries a control takes its owner’s findings, of its journeys and of its taps, under the owner’s signature for it', () => {
	const owner = result('/a', [{ element: 'button "Copy" #3', signature: 'page|button|Copy|2', layout: false, by: 'click button "Copy" #3', journeys: ['click button "Copy" #3'] }], [
		{ route: '/a', dimension: 'behaviour', check: 'click button "Copy" #3 (step 1)', expected: 'Copied', actual: 'nothing', hint: '' },
		{ route: '/a', dimension: 'behaviour', check: 'tap button "Copy" #3 on iPhone', expected: 'Copied', actual: 'nothing', hint: '' },
		{ route: '/a', dimension: 'behaviour', check: 'click button "Other"', expected: 'x', actual: 'y', hint: '' },
	]);
	const carrier = result('/b', [{ element: 'button "Copy"', signature: 'page|button|Copy|0', layout: false, shared: '/a', sharedAs: 'page|button|Copy|2' }]);
	const shared = shareLayout([owner, carrier]).find((r) => r.route === '/b')!;
	assert.deepEqual(shared.failures.map((f) => f.check), ['click button "Copy" #3 (step 1), on /a, which shows the same control', 'tap button "Copy" #3 on iPhone, on /a, which shows the same control']);
});

test('a carried control its owner did not exercise takes the owner’s verdict on it: none for what is not a control, the owner’s finding with its acceptance otherwise', () => {
	const covered = { element: 'button "Deploy Now"', signature: 'page|button|Deploy Now|0', layout: false, reason: 'it could not be used on the old page: button "Deploy Now" could not be used: occluded: covered by a.absolute "Deploy"' } satisfies ElementCoverage;
	const carrier = () => result('/b', [{ element: 'button "Deploy Now"', signature: 'page|button|Deploy Now|0', layout: false, shared: '/a' }]);
	// The owner found it is not a control (a card's button under its stretched link) and reported nothing for it: nor does /b.
	const quiet = shareLayout([result('/a', [covered]), carrier()]).find((r) => r.route === '/b')!;
	assert.deepEqual(quiet.failures, []);
	assert.ok(quiet.ok);
	// The owner reported it not exercised and accepted that automatically: /b carries the same finding, accepted the same way.
	const finding = { route: '/a', dimension: 'behaviour', check: 'not exercised: button "Deploy Now"', expected: 'a journey', actual: 'occluded', hint: '', accepted: { reason: 'refused alike', automatic: { rule: 'unreachable-alike' } } } as unknown as RouteResult['failures'][number];
	const loud = shareLayout([result('/a', [covered], [finding]), carrier()]).find((r) => r.route === '/b')!;
	assert.deepEqual(loud.failures.map((f) => [f.check, Boolean(f.accepted)]), [['not exercised: button "Deploy Now", on /a, which shows the same control', true]]);
});

test('an audited control whose rows differ from the ones its owner explored is red, by name; equal rows add nothing', () => {
	const owner = result('/a', [{ element: 'button "Copy"', signature: 'page|button|Copy|0', layout: false, by: 'j', journeys: ['j'], rows: 'rows-a' }]);
	const audit = (rows: string) => [{ element: 'button "Copy"', signature: 'page|button|Copy|1', layout: false, by: 'j', journeys: ['j'], audit: { owner: '/a', as: 'page|button|Copy|0' }, rows }] satisfies ElementCoverage[];
	assert.deepEqual(auditFailures('/b', audit('rows-a'), () => owner), []);
	const red = auditFailures('/b', audit('rows-b'), () => owner);
	assert.equal(red.length, 1);
	assert.equal(red[0]!.check, 'audit of the shared part button "Copy"');
	assert.match(red[0]!.actual, /on \/b differ from \/a's/);
	assert.ok(!shareLayout([owner, result('/b', audit('rows-b'))]).find((r) => r.route === '/b')!.ok, 'the route, and so the run, is red');
});
