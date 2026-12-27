import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pagesAtOnce } from '../src/check/journeys.ts';

test('a stage that waits keeps half the sessions at work, within its bounds, and no fewer than before on a small machine', () => {
	assert.deepEqual([2, 4, 10, 18].map((sessions) => pagesAtOnce(2, 6, sessions)), [2, 2, 5, 6]);
	assert.equal(pagesAtOnce(4, 8, 4), 4);
});
