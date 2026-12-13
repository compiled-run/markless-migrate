// A switch's cookie: the seconds it was written to live, the same whenever after the write the recorder reads it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cookieMaxAge } from '../src/convert/toggles.ts';

test("a cookie written for a week reads as a week, read at once or 0.9 s after the write", () => {
	const writtenAt = 1_765_000_000.25;
	const expires = writtenAt + 604800;
	// One recording of /view/new-york-v4/dashboard-01 read 604800, the other 604799 (reuse audit, run 49036467520).
	for (const later of [0, 0.0004, 0.4, 0.6, 0.9]) assert.equal(cookieMaxAge(expires, writtenAt + later), 604800, `read ${later} s after the write`);
	assert.equal(cookieMaxAge(writtenAt + 60.5, writtenAt), 61, 'a lifetime that is not whole seconds is rounded up');
});
