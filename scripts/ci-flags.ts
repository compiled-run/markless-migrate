// Prints the settings the CI workflows and `dev --verdict` share: `check [concurrency] [timeout] [engine]` prints a shard's check flags (with an engine, that engine's own pass), `produce` the ones original.yml's dataset is produced under to match them, `probe <engine>` the probe's budgets as shell exports.
import { PROBE_ENGINES, SHARD_CONDITIONS, shardCheckArgs, type ProbeEngine } from '../src/check/ci-settings.ts';

const [what, a, b, c] = process.argv.slice(2);
if (what === 'check') process.stdout.write(`${shardCheckArgs(a, b, c).join(' ')}\n`);
else if (what === 'produce') process.stdout.write(`${SHARD_CONDITIONS.join(' ')}\n`);
else if (what === 'probe' && a && a in PROBE_ENGINES) process.stdout.write(`${Object.entries(PROBE_ENGINES[a as ProbeEngine]).map(([k, v]) => `export ${k}=${v}`).join('\n')}\n`);
else {
	process.stderr.write('usage: ci-flags.ts check [concurrency] [timeout] [firefox|webkit] | produce | probe <chromium|webkit>\n');
	process.exit(2);
}
