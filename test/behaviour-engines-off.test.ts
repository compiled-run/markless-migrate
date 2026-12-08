// --behaviour-engine runs the behaviour stages in Firefox and WebKit inside each route's check; --no-behaviour-engines turns
// that off whatever the other flags name. check.yml's shards name no engine: each engine runs as shards of its own (--engine-pass).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHARD_CHECK } from '../src/check/ci-settings.ts';
import { wantedEngines } from '../src/check/engines.ts';

const named = (flags: readonly string[]) => flags.flatMap((f, i) => (f === '--behaviour-engine' ? [flags[i + 1]!] : []));

test('--no-behaviour-engines runs the behaviour stages in Chromium alone, even beside flags that name Firefox and WebKit', () => {
	const flags = [...SHARD_CHECK.flags, '--behaviour-engine', 'firefox', '--behaviour-engine', 'webkit'];
	assert.deepEqual(wantedEngines(named(flags), undefined), ['firefox', 'webkit']);
	assert.deepEqual(wantedEngines(named(flags), true), []);
	// A shard's own check names no other engine: check.yml runs each engine's pass as shards of its own (ENGINE_PASSES).
	assert.deepEqual(wantedEngines(named(SHARD_CHECK.flags), undefined), []);
	assert.deepEqual(wantedEngines(undefined, undefined), []);
	assert.throws(() => wantedEngines(['opera'], undefined), /--behaviour-engine opera/);
});
