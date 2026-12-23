import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffFields, diffLines, diffLines as diffAt, fieldTemplates, lineTemplates, pixelNoiseLoads, stillClock, template } from '../src/check/noise.ts';

test('a line that never changed between OLD loads must match exactly', () => {
	const m = template('Home', 'Home');
	assert.equal(m.noisy, false);
	assert.ok(m.test('Home'));
	assert.ok(!m.test('Home page'));
});

test('a noisy line may vary only where the OLD loads differed, and digits stay digits', () => {
	const m = template('Page rendered at 2026-10-16T05:47:57.922Z', 'Page rendered at 2026-10-16T05:47:58.101Z');
	assert.ok(m.test('Page rendered at 2026-10-16T05:47:59.384Z'));
	assert.ok(!m.test('Page rendered at 2026-10-16T05:48:00.384Z'), 'the minute was stable in both OLD loads');
	assert.ok(!m.test('Page built at 2026-10-16T05:47:59.384Z'), 'a stable word changed');
	assert.ok(!m.test('Page rendered at 2026-10-16T05:47:ab.384Z'), 'digits became letters');
});

test('a third OLD load widens the varying positions it confirms', () => {
	const m = template('Page rendered at 05:47:57', 'Page rendered at 05:47:58', 'Page rendered at 05:48:01');
	assert.ok(m.test('Page rendered at 05:48:00'));
	assert.ok(!m.test('Page rendered at 06:48:00'), 'the hour never varied');
});

test('a noisy line whose token count changed still pins its stable words', () => {
	const m = template('Updated 5 seconds ago by Ana', 'Updated 1 minute ago by Ana');
	assert.ok(m.test('Updated 3 hours ago by Ana'));
	assert.ok(!m.test('Updated 3 hours ago by Bob'));
	assert.ok(!m.test('Edited 3 hours ago by Ana'));
});

test('a hyphen, caret or bracket seen in a varying stretch stays a literal inside the character class', () => {
	const m = template('Ad: x-ray specs, now', 'Ad: carbon-free hosting, -20%');
	assert.ok(m.test('Ad: carbon-free hosting, -20%'));
	assert.ok(m.test('Ad: x-ray specs, now'));
	const caret = template('Score a^b', 'Score [c]');
	assert.ok(caret.test('Score [c]'));
});

test('lines that only some OLD loads had are optional, everything else is required', () => {
	const diffLines = (...args: Parameters<typeof diffAt>) => {
		const { at: _, ...rest } = diffAt(...args);
		return rest;
	};
	const three = lineTemplates(['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'c']);
	assert.deepEqual(diffLines(three, ['a', 'c']), { missing: [], unexpected: [], changed: [] });
	assert.deepEqual(diffLines(three, ['a', 'b']), { missing: ['c'], unexpected: [], changed: [] });
	const templates = lineTemplates(['a', 'ad slot', 'b'], ['a', 'b']);
	assert.deepEqual(diffLines(templates, ['a', 'b']), { missing: [], unexpected: [], changed: [] });
	assert.deepEqual(diffLines(templates, ['a']), { missing: ['b'], unexpected: [], changed: [] });
});

test('line diffs name missing, unexpected and changed lines', () => {
	const templates = lineTemplates(['title', 'one', 'two'], ['title', 'one', 'two']);
	const diff = diffLines(templates, ['title', 'uno', 'two', 'three']);
	assert.deepEqual(diff.changed, [{ expected: 'one', actual: 'uno' }]);
	assert.deepEqual(diff.unexpected, ['three']);
	assert.deepEqual(diff.missing, []);
	assert.deepEqual(diff.at, { missing: [], unexpected: [3], changed: [{ expected: 1, actual: 1 }] }, 'where each line sits, to tell identical lines apart');
});

test('field diffs report changed, missing and added keys, but not keys only one OLD load had', () => {
	const expected = fieldTemplates({ title: 'A', canonical: '/a', 'jsonld[0].dateModified': '2026-10-16' }, { title: 'A', canonical: '/a', 'meta:ad': 'x', 'jsonld[0].dateModified': '2026-10-17' });
	assert.deepEqual(diffFields(expected, { title: 'A', canonical: '/a', 'jsonld[0].dateModified': '2026-10-18' }), []);
	assert.deepEqual(diffFields(expected, { title: 'B', 'meta:robots': 'noindex', 'jsonld[0].dateModified': '2026-10-18' }), [
		{ key: 'title', expected: 'A', actual: 'B' },
		{ key: 'canonical', expected: '/a', actual: undefined },
		{ key: 'meta:robots', expected: undefined, actual: 'noindex' },
	]);
});

// The second OLD load runs with the drawn seed, the first and third with the shared one.
const link = (token: string) => `- /url: https://libraries.example.com/?target=_scene&token=${token}&theme=light&version=2`;

test('a value the second OLD load drew differently, that the shared-seed loads agree on, is held to its shape: place, character classes and length', () => {
	const m = template(link('oMO3Et8805cVWIQlko87V'), link('9x_TQ-k2LmPa0Rv7bYw3Z'), link('oMO3Et8805cVWIQlko87V'));
	assert.ok(m.test(link('hvS9a7jkBOc2YJKrBk2je')), 'a token drawn at another point of the stream');
	assert.ok(!m.test(link('')), 'no token');
	assert.ok(!m.test(link('hvS9a7jkBOc2YJKrBk2j')), 'one character short');
	assert.ok(!m.test(link('hvS9a7jkBOc2YJKrBk2je1')), 'one character long');
	assert.ok(!m.test(link('hvS9a7jkBOc2YJKrBk2j.')), 'a character the draws never held');
	assert.ok(!m.test(link('hvS9a7jkBOc2YJKrBk2je').replace('theme=light', 'theme=dark')), 'the rest of the line is still exact');
	assert.deepEqual(m.drawn?.(link('hvS9a7jkBOc2YJKrBk2je')), ['hvS9a7jkBOc2YJKrBk2je']);
	const plain = template(link('oMO3Et8805cVWIQlko87V'), link('hvS9a7jkBOc2YJKrBk2je'), link('oMO3Et8805cVWIQlko87V'));
	assert.ok(plain.test(link('9x_TQ-k2LmPa0Rv7bYw3Z')), 'draws of letters and digits are an id alphabet, which holds _ and - too');
	assert.ok(!plain.test(link('9x.TQ+k2LmPa0Rv7bYw3Z')), 'but nothing else');
	const digits = template('Order 48213', 'Order 90577', 'Order 48213');
	assert.ok(digits.test('Order 11111'));
	assert.ok(!digits.test('Order 1111a'), 'digits alone stay digits');
});

test('a stretch the shared-seed loads disagree on is server or clock noise, not a draw: no length bound and nothing read as drawn', () => {
	const m = template('Visitors 98', 'Visitors 99', 'Visitors 100');
	assert.ok(m.test('Visitors 1000'));
	assert.equal(m.drawn, undefined);
	assert.equal(template(link('oMO3Et8805cVWIQlko87V'), link('9x_TQ-k2LmPa0Rv7bYw3Z')).drawn, undefined, 'two loads cannot tell a draw from noise');
});

test('a short draw is held to its shape but not to differing: two seeds can roll the same die', () => {
	const m = template('Rolled 3', 'Rolled 5', 'Rolled 3');
	assert.ok(m.test('Rolled 6'));
	assert.ok(!m.test('Rolled 12'));
	assert.equal(m.drawn, undefined);
});

test('with the port\'s lines and fields under the drawn seed, a value the port writes the same with both seeds is changed', () => {
	const templates = lineTemplates(['Scene', link('oMO3Et8805cVWIQlko87V')], ['Scene', link('9x_TQ-k2LmPa0Rv7bYw3Z')], ['Scene', link('oMO3Et8805cVWIQlko87V')]);
	const drawn = ['Scene', link('hvS9a7jkBOc2YJKrBk2je')];
	assert.deepEqual(diffLines(templates, drawn, ['Scene', link('Wq0e_4nZ8sYv-LpK3oTcR')]).changed, []);
	const fixed = ['Scene', link('V1StGXR8_Z5jdHi6B-myT')];
	assert.deepEqual(diffLines(templates, fixed, fixed).changed, [{ expected: link('oMO3Et8805cVWIQlko87V'), actual: link('V1StGXR8_Z5jdHi6B-myT') }]);
	assert.deepEqual(diffLines(templates, fixed).changed, [], 'without a second port load only the shape is compared');
	const fields = fieldTemplates({ id: 'oMO3Et8805cVWIQlko87V' }, { id: '9x_TQ-k2LmPa0Rv7bYw3Z' }, { id: 'oMO3Et8805cVWIQlko87V' });
	assert.deepEqual(diffFields(fields, { id: 'hvS9a7jkBOc2YJKrBk2je' }, { id: 'Wq0e_4nZ8sYv-LpK3oTcR' }), []);
	assert.deepEqual(diffFields(fields, { id: 'V1StGXR8_Z5jdHi6B-myT' }, { id: 'V1StGXR8_Z5jdHi6B-myT' }), [{ key: 'id', expected: 'oMO3Et8805cVWIQlko87V', actual: 'V1StGXR8_Z5jdHi6B-myT' }]);
	assert.deepEqual(diffFields(fields, {}, {}), [{ key: 'id', expected: 'oMO3Et8805cVWIQlko87V', actual: undefined }]);
});

test('pixels and styles count as noise only on loads with the shared seed, and every load where none had the drawn seed', () => {
	type Load = { readonly id: number; readonly drawnSeed?: true };
	const first: Load = { id: 1 }, drawn: Load = { id: 2, drawnSeed: true }, third: Load = { id: 3 }, second: Load = { id: 2 };
	assert.deepEqual(pixelNoiseLoads([first, drawn, third]), [third]);
	// A drawn load alone matched the first, so it is kept.
	assert.deepEqual(pixelNoiseLoads([first, drawn]), [drawn]);
	// The original's dataset: three loads produced with the shared seed.
	assert.deepEqual(pixelNoiseLoads([first, second, third]), [second, third]);
	assert.deepEqual(pixelNoiseLoads([first]), []);
});

const name = (value: string) => `- textbox "Your name": ${value}`;

test('a word the seed picks from a list is held to its alphabet at any length, and still to differing', () => {
	const m = template(name('Incredible Sparrow'), name('Optimistic Loris'), name('Incredible Sparrow'));
	assert.ok(m.test(name('Dutiful Salmon')), 'a pick of another length');
	assert.ok(m.test(name('Amazing Pheasant')));
	assert.ok(!m.test(name('Dutiful 5almon')), 'a digit the picks never held');
	assert.ok(!m.test(name('')), 'no name');
	const templates = lineTemplates([name('Incredible Sparrow')], [name('Optimistic Loris')], [name('Incredible Sparrow')]);
	assert.deepEqual(diffLines(templates, [name('Dutiful Salmon')], [name('Amazing Pheasant')]).changed, []);
	assert.deepEqual(diffLines(templates, [name('Dutiful Salmon')], [name('Dutiful Salmon')]).changed, [{ expected: name('Incredible Sparrow'), actual: name('Dutiful Salmon') }], 'the same name under both seeds');
	const fields = fieldTemplates({ name: 'Incredible Sparrow' }, { name: 'Optimistic Loris' }, { name: 'Incredible Sparrow' });
	assert.deepEqual(diffFields(fields, { name: 'Dutiful Salmon' }, { name: 'Amazing Pheasant' }), []);
	assert.deepEqual(diffFields(fields, { name: 'Dutiful Salmon' }, { name: 'Dutiful Salmon' }), [{ key: 'name', expected: 'Incredible Sparrow', actual: 'Dutiful Salmon' }]);
});

test('an id word that differs in every OLD load is compared whole: its alphabet at any length, the rest of the line exact', () => {
	const m = template(link('OIhHg7azVXPmAbxkdPbzY'), link('P2b3fAo6T3kEho4X2m77s'), link('oMO3Et8805cVWIQlko87V'));
	assert.ok(m.test(link('u6hTtTR5wPXoPmOGS-wOL')), 'the port\'s own random value, with a - the old loads never held');
	assert.ok(m.test(link('Zk3')), 'no length bound');
	assert.ok(!m.test(link('u6hTtTR5wPXoPmOGS.wOL')), 'a . is no id character');
	assert.ok(!m.test(link('u6hTtTR5wPXoPmOGS+wOL')), 'a + is no id character');
	assert.ok(!m.test(link('')), 'no token');
	assert.ok(!m.test(link('u6hTtTR5wPXoPmOGS-wOL').replace('theme=light', 'theme=dark')), 'the rest of the line is still exact');
	assert.equal(m.drawn, undefined, 'not a draw: nothing to hold to differing');
	const room = (a: string, b: string) => `/#room=${a},${b}`;
	const key = template(room('55bd21c25946abb223ca', 'n3AjQYq-TPSniDw63aDu-A'), room('0f3a9c1be27d44a8e6b1', 'Xk2pQ9sLm4RtVb7Wc1Yd0e'), room('a17e3d9b0c5f2e8d4a61', 'Bq5_Tz8NwKc3Hy6Jm2Pf9g'));
	assert.ok(key.test(room('9e0b7c2d4f1a6e3b8c5d', 'H7v-Ls2Qd9Pw4Kx1Zn6Tbg')));
	assert.ok(!key.test(room('9e0b7c2d4f1a6e3b8c5d', 'H7v-Ls2Qd9Pw4Kx1Zn6Tbg').replace('room', 'rooms')));
});

test('a digits-only word that differs in every OLD load keeps the token rule: digits stay digits', () => {
	const m = template('Visitors 98', 'Visitors 99', 'Visitors 100');
	assert.ok(m.test('Visitors 7'));
	assert.ok(!m.test('Visitors 9a'));
	assert.ok(!m.test('Visitors abc'));
});

test("a reading of the still clock that the drawn seed's load read later (a timer that fired first on a busy machine) is the clock's, not a draw: the port's same reading under both seeds is no constant", () => {
	const time = Date.UTC(2026, 0, 15, 12, 0, 0);
	const saved = (from: number, to: number) => `changed: localStorage version-dataState: "${time + from}" → "${time + to}"`;
	stillClock(time);
	try {
		const templates = lineTemplates([saved(1100, 2300)], [saved(1100, 3300)], [saved(1100, 2300)]);
		assert.deepEqual(diffLines(templates, [saved(1100, 2300)], [saved(1100, 2300)]).changed, []);
		// Where every OLD load read the same, the reading is held exactly.
		const steady = lineTemplates([saved(1100, 2300)], [saved(1100, 2300)], [saved(1100, 2300)]);
		assert.deepEqual(diffLines(steady, [saved(1100, 1400)], [saved(1100, 1400)]).changed, [{ expected: saved(1100, 2300), actual: saved(1100, 1400) }]);
		// A number the seed draws is still a draw.
		const drawn = lineTemplates(['roll: 4810275519'], ['roll: 9173640285'], ['roll: 4810275519']);
		assert.deepEqual(diffLines(drawn, ['roll: 5550001234'], ['roll: 5550001234']).changed, [{ expected: 'roll: 4810275519', actual: 'roll: 5550001234' }]);
	} finally {
		stillClock(undefined);
	}
});

test('of two OLD loads alone, a long id that differs is a random id at any length; what a page could write by hand is not', () => {
	const at = (state: string) => `cookie github: (none) → code=MOCK_CODE&state=${state}`;
	const random = template(at('fxecitnmwaqkyh1p9utm223m'), at('d1wxlv6xu4tvq8r790yqvyhh'));
	for (const other of ['w5rhrzjxvhnk1lhg5nggdttx', 'i7sqx1krw2ik9doau15e02pw', 'ae63goielx40ja32e27wp1yta', '71b6f7556e01136dd800']) assert.ok(random.test(at(other)), other);
	assert.ok(!random.test(at('')), 'an empty state is a difference');
	assert.ok(!random.test('cookie github: (none) → code=OTHER_CODE&state=d1wxlv6xu4tvq8r790yqvyhh'), 'the rest of the line is exact');
	// Short words, and long ones that are nearly the same, keep the narrow rule.
	assert.ok(!template(at('step1'), at('step2')).test(at('done')));
	assert.ok(!template(at('build-2026-12-21-a1'), at('build-2026-12-21-a2')).test(at('release-7-of-december')));
});
