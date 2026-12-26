// A finished command that left something open ends all the same, with its own exit code and a line naming it.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const END = pathToFileURL(new URL('../src/check/end.ts', import.meta.url).pathname).href;
const run = (left: string) => spawnSync(process.execPath, ['--input-type=module', '-e', `import { createServer, connect } from 'node:net'; import { spawn } from 'node:child_process'; const { endWith } = await import(${JSON.stringify(END)}); ${left}; process.stdout.write('result'); endWith(3, 300);`], { encoding: 'utf8', timeout: 20_000 });

test('a command with nothing left open ends at once and says nothing', () => {
	const { status, stdout, stderr } = run('');
	assert.deepEqual({ status, stdout, stderr }, { status: 3, stdout: 'result', stderr: '' });
});

for (const [what, left, named] of [
	['a server', "await new Promise((up) => createServer().listen(0, '127.0.0.1', up))", /still open: .*Server/],
	['a socket', "const s = createServer(); await new Promise((up) => s.listen(0, '127.0.0.1', up)); const c = connect(s.address().port, '127.0.0.1'); await new Promise((up) => c.once('connect', up))", /still open: .*Socket to 127\.0\.0\.1:\d+/],
	['a child process', "globalThis.child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 3000)'], { stdio: 'ignore' })", /still open: .*child process .*node.* \(\d+\)/],
	['a timer', 'setInterval(() => {}, 1000)', /still open: .*Timeout/],
] as const)
	test(`${what} left open is named, and the command ends with its own exit code`, () => {
		const { status, stdout, stderr } = run(left);
		assert.equal(status, 3);
		assert.equal(stdout, 'result');
		assert.match(stderr, named);
	});
