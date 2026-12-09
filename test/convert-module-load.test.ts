// Loading convert loads no DOM library it needs only for one page's declared lists: happy-dom held 13 MB live from the start of every convert.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

test('importing convert loads none of happy-dom', () => {
	const probe = `import { registerHooks } from 'node:module';
const seen = [];
registerHooks({ resolve(specifier, context, next) { const r = next(specifier, context); if (r.url.includes('/happy-dom/')) seen.push(r.url); return r; } });
await import(${JSON.stringify(join(import.meta.dirname, '..', 'src', 'convert', 'index.ts'))});
console.log(seen.length);`;
	const run = spawnSync(process.execPath, ['--input-type=module', '-e', probe], { encoding: 'utf8' });
	assert.equal(run.status, 0, run.stderr);
	assert.equal(run.stdout.trim(), '0');
});
