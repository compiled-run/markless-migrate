import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const SCRIPT = resolve(import.meta.dirname, '../scripts/convert-kept.sh');

// An app laid out as the pipeline's are (examples/<app>), whose convert finds the repository relative to itself, as
// scripts/convert.sh does ($APP/../..), and notes which store it converted from.
const CONVERT = `#!/usr/bin/env bash
set -euo pipefail
APP="$(cd "$(dirname "\${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$APP/../.."
cd "$APP"
[ -f "$ROOT/src/cli.ts" ] || { echo "no repository at $ROOT" >&2; exit 1; }
mkdir -p .migrate
cp .migrate/convert/marker .migrate/converted-from
echo "$ONLY" > .migrate/only
`;

test('both sides of an audit convert: the kept copy sits beside the app, so its scripts find the repository as the app does', async () => {
	const root = await mkdtemp(join(tmpdir(), 'convert-kept-'));
	try {
		const app = join(root, 'examples', 'app');
		await mkdir(join(root, 'src'), { recursive: true });
		await writeFile(join(root, 'src', 'cli.ts'), '');
		await mkdir(join(app, 'scripts'), { recursive: true });
		await writeFile(join(app, 'scripts', 'convert.sh'), CONVERT);
		await chmod(join(app, 'scripts', 'convert.sh'), 0o755);
		await mkdir(join(app, '.migrate', 'convert'), { recursive: true });
		await writeFile(join(app, '.migrate', 'convert', 'marker'), 'fresh');
		await writeFile(join(app, '.migrate', 'state.json'), '{}');
		// The kept store lives elsewhere (the runner's temp), as the pipeline unpacks it.
		const store = join(root, 'tmp', 'kept');
		await mkdir(store, { recursive: true });
		await writeFile(join(store, 'marker'), 'kept');
		const routes = join(root, 'tmp', 'routes.txt');
		await writeFile(routes, '/a\n');
		const log = join(root, 'tmp', 'log.txt');
		const kept = execFileSync('bash', [SCRIPT, app, store, routes, log], { encoding: 'utf8' }).trim();
		assert.equal(kept, `${app}.kept`);
		assert.equal(await readFile(join(`${app}.state`, 'converted-from'), 'utf8'), 'fresh');
		assert.equal(await readFile(join(`${app}.kept.state`, 'converted-from'), 'utf8'), 'kept');
		assert.equal((await readFile(join(`${app}.kept.state`, 'only'), 'utf8')).trim(), routes);
		assert.ok(existsSync(join(`${app}.kept.state`, 'state.json')), "the app's state is copied, its recordings store is not");
		assert.ok(!existsSync(store), 'the kept store is moved into the copy');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('a side whose convert fails fails the script, with the end of its log', async () => {
	const root = await mkdtemp(join(tmpdir(), 'convert-kept-'));
	try {
		const app = join(root, 'examples', 'app');
		await mkdir(join(app, 'scripts'), { recursive: true });
		await writeFile(join(app, 'scripts', 'convert.sh'), CONVERT);
		await mkdir(join(app, '.migrate', 'convert'), { recursive: true });
		await writeFile(join(app, '.migrate', 'convert', 'marker'), 'fresh');
		await mkdir(join(root, 'kept'), { recursive: true });
		// No src/cli.ts: no repository where the app looks.
		assert.throws(() => execFileSync('bash', [SCRIPT, app, join(root, 'kept'), '/dev/null', join(root, 'log.txt')], { encoding: 'utf8', stdio: 'pipe' }), /no repository at/);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
