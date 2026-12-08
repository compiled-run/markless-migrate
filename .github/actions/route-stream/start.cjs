// Starts the route stream detached, with the job's artifact credentials, which the runner gives an action's process and not
// a `run` step: the stream outlives this step and runs beside the Check step (scripts/route-stream.ts).
'use strict';
const { spawn } = require('node:child_process');
const { openSync } = require('node:fs');
const { join, resolve } = require('node:path');

const input = (name) => {
	const value = process.env[`INPUT_${name.toUpperCase()}`] ?? '';
	if (!value) throw new Error(`route-stream: the ${name} input is required`);
	return value;
};
const workspace = process.env.GITHUB_WORKSPACE ?? process.cwd();
const stop = resolve(workspace, input('stop'));
const out = openSync(`${stop}.log`, 'a');
// `node` on the PATH is the job's (actions/setup-node), which runs the repository's TypeScript as the other steps do.
const child = spawn('node', [join(workspace, 'scripts/route-stream.ts'), 'watch', resolve(workspace, input('dir')), input('name'), stop], { cwd: workspace, detached: true, stdio: ['ignore', out, out], env: process.env });
child.unref();
console.log(`route stream started (pid ${child.pid}), log ${stop}.log`);
