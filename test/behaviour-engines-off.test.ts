// The CI shard's settings (src/check/ci-settings.ts) name Firefox and WebKit for the behaviour stages; a run that must
// keep each route inside its time limit turns them off with the extra flags check.yml takes, which only add to them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHARD_CHECK } from '../src/check/ci-settings.ts';
import { wantedEngines } from '../src/check/engines.ts';

const named = (flags: readonly string[]) => flags.flatMap((f, i) => (f === '--behaviour-engine' ? [flags[i + 1]!] : []));

test('--no-behaviour-engines runs the behaviour stages in Chromium alone, even beside the shard settings that name Firefox and WebKit', () => {
	assert.deepEqual(wantedEngines(named(SHARD_CHECK.flags), undefined), ['firefox', 'webkit']);
	assert.deepEqual(wantedEngines(named(SHARD_CHECK.flags), true), []);
	assert.deepEqual(wantedEngines(undefined, undefined), []);
	assert.throws(() => wantedEngines(['opera'], undefined), /--behaviour-engine opera/);
});
