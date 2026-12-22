#!/usr/bin/env node
// interactive.mjs <script> [args]: runs a script of this folder at the priority of an app a person is using.
// On macOS a terminal, a tmux or an agent may run at a lower class, and everything it starts inherits that: timers are delayed, the slow
// cores are preferred, and a hidden Chromium draws 10 to 15 frames a second instead of 60. launchd starts the script in a class of its own.
// On other systems the script is simply run.
import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { HERE, WORK } from './config.mjs';

const args = process.argv.slice(2);
if (process.platform !== 'darwin') {
	const child = spawn(process.execPath, args, { cwd: HERE, stdio: 'inherit' });
	for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
	child.on('exit', (code) => process.exit(code ?? 1));
} else {
	const dir = path.join(WORK, 'run');
	mkdirSync(dir, { recursive: true });
	const label = `run.markless.navigation-bench.${process.pid}`;
	const [plist, log, exit] = ['plist', 'log', 'exit'].map((end) => path.join(dir, `${label}.${end}`));
	const text = (s) => `<string>${String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</string>`;
	const env = Object.entries(process.env).filter(([name]) => ['PATH', 'HOME', 'TMPDIR', 'LANG', 'PLAYWRIGHT_BROWSERS_PATH'].includes(name) || name.startsWith('BENCH_'));
	writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key>${text(label)}<key>ProcessType</key><string>Interactive</string><key>RunAtLoad</key><true/>
<key>WorkingDirectory</key>${text(HERE)}<key>StandardOutPath</key>${text(log)}<key>StandardErrorPath</key>${text(log)}
<key>EnvironmentVariables</key><dict>${env.map(([k, v]) => `<key>${k}</key>${text(v)}`).join('')}</dict>
<key>ProgramArguments</key><array>${['/bin/sh', '-c', 'out="$0"; "$@"; echo $? > "$out"', exit, process.execPath, ...args].map(text).join('')}</array></dict></plist>\n`);
	writeFileSync(log, '');
	const domain = `gui/${process.getuid()}`;
	const done = (code) => { spawnSync('launchctl', ['bootout', `${domain}/${label}`]); for (const file of [plist, log, exit]) rmSync(file, { force: true }); process.exit(code); };
	const started = spawnSync('launchctl', ['bootstrap', domain, plist], { encoding: 'utf8' });
	if (started.status !== 0) { console.error(`launchctl could not start the run (is someone logged in on this Mac?): ${started.stderr}`); done(1); }
	const pid = () => spawnSync('launchctl', ['print', `${domain}/${label}`], { encoding: 'utf8' }).stdout.match(/\bpid = (\d+)/)?.[1];
	// The job is `sh` running node: the signal goes to node, which finishes the sample in hand.
	for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { const parent = pid(); const child = parent && spawnSync('pgrep', ['-P', parent], { encoding: 'utf8' }).stdout.trim(); if (child) process.kill(Number(child.split('\n')[0]), 'SIGTERM'); });
	let read = 0;
	const show = () => { const size = statSync(log).size; if (size <= read) return; const fd = openSync(log, 'r'); const buffer = Buffer.alloc(size - read); readSync(fd, buffer, 0, buffer.length, read); closeSync(fd); read = size; process.stdout.write(buffer); };
	setInterval(() => {
		show();
		if (existsSync(exit) && readFileSync(exit, 'utf8').trim()) show(), done(Number(readFileSync(exit, 'utf8')));
		else if (!pid() && !existsSync(exit)) console.error('the run ended without a result'), done(1);
	}, 500);
}
