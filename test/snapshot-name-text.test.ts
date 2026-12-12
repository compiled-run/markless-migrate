import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshotName } from '../src/check/journeys.ts';

// A control whose name has a colon and whose text differs from it (a zoom menu's trigger named "Zoom: 100%" showing "100%"): the
// aria snapshot quotes the role and name as a YAML key and writes the text after it.
test('a quoted name followed by the control\'s own text is read back', () => {
	assert.equal(snapshotName(`- 'button "Zoom: 100%"': 100%`), 'Zoom: 100%');
	assert.equal(snapshotName(`- 'button "It''s: here"': it is here`), "It's: here");
	assert.equal(snapshotName(`- 'link "Anchor link for: tips"':`), 'Anchor link for: tips');
	assert.equal(snapshotName('- button'), '');
});
