import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinSurveys, layoutOwners, parseLayoutSurvey, surveyRows, type SurveyRow } from '../src/check/layout-survey.ts';
import { identityOwners } from '../src/check/control-identity.ts';

const rows: SurveyRow[] = [
	{ route: '/', layout: ['header|button|Menu|0', 'nav|link|Docs|0'], own: 39 },
	{ route: '/docs', layout: ['header|button|Menu|0', 'nav|link|Docs|0'], own: 3 },
	{ route: '/blocks', layout: ['header|button|Menu|0'], own: 0, failed: true },
];

test('the first page of the site with room owns a shared control; a full one hands the next to the page after it', () => {
	assert.deepEqual([...layoutOwners(rows)], [['header|button|Menu|0', '/'], ['nav|link|Docs|0', '/docs']]);
});

test('past every page’s room, the least loaded page owns it', () => {
	assert.deepEqual([...layoutOwners([{ route: '/a', layout: ['header|x'], own: 50 }, { route: '/b', layout: ['header|x'], own: 45 }])], [['header|x', '/b']]);
});

test('a survey must cover every route the check explores, for the role it checks as', () => {
	const survey = parseLayoutSurvey(JSON.stringify({ version: 2, roles: [{ role: null, routes: rows }] }), 'survey.json');
	assert.equal(surveyRows(survey, undefined, ['/docs']), survey.roles[0]!.routes);
	assert.throws(() => surveyRows(survey, undefined, ['/docs', '/charts']), /does not cover 1 route this check explores \(\/charts\)/);
	assert.throws(() => surveyRows(survey, 'admin', ['/docs']), /no role admin survey/);
	assert.throws(() => parseLayoutSurvey('{"version":0,"roles":[]}', 'old.json'), /version 0, not 2/);
});

test('surveys of slices dealt in turn join into the survey of every route, in the site order the owners follow', () => {
	const whole = { version: 2 as const, roles: [{ role: null, routes: rows }] };
	const slices = [
		{ version: 2 as const, roles: [{ role: null, routes: [rows[0]!, rows[2]!] }] },
		{ version: 2 as const, roles: [{ role: null, routes: [rows[1]!] }] },
	];
	const joined = joinSurveys(slices, ['/', '/docs', '/blocks']);
	assert.deepEqual(joined, whole);
	assert.deepEqual([...layoutOwners(joined.roles[0]!.routes)], [...layoutOwners(rows)]);
	assert.throws(() => joinSurveys([...slices, slices[1]!], ['/', '/docs', '/blocks']), /\/docs is in more than one layout survey slice/);
	assert.throws(() => joinSurveys(slices, ['/', '/docs']), /\/blocks is not a route of the site's targets/);
	assert.throws(() => joinSurveys([slices[0]!, { version: 2, roles: [{ role: 'admin', routes: [rows[1]!] }] }], ['/', '/docs', '/blocks']), /different roles/);
});

test('each control identity is explored by the first route of the survey that shows it, whatever room it has', () => {
	const owners = identityOwners([
		{ route: '/a', layout: [], own: 60, same: [['page|button|Copy|0', 'id-copy']] },
		{ route: '/b', layout: [], own: 1, same: [['page|button|Copy|0', 'id-copy'], ['page|tab|npm|0', 'id-npm']] },
		{ route: '/c', layout: [], own: 1, same: [['page|tab|npm|0', 'id-npm-other']] },
	]);
	assert.deepEqual([...owners], [['id-copy', '/a'], ['id-npm', '/b'], ['id-npm-other', '/c']]);
});
