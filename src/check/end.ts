// A command that has written its result ends, whatever it left open: anything still open keeps Node running, and a check
// that did so held its CI machine for hours after its report. What was open is named, so its owner can be made to close it.
import type { ChildProcess } from 'node:child_process';
import type { Socket } from 'node:net';

/** How long a finished command may take to end by itself. */
export const END_MS = 10_000;

/** What keeps this process running, each kind once with its count; a socket with where it leads, a child process with its command. */
export function stillOpen(): string[] {
	const counts = new Map<string, number>();
	const add = (name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);
	const handles = (process as unknown as { _getActiveHandles?: () => object[] })._getActiveHandles?.() ?? [];
	for (const handle of handles) {
		const { fd, remoteAddress, remotePort, spawnfile, pid } = handle as Partial<Socket & ChildProcess> & { fd?: number };
		// The process's own input and outputs are always open and never keep it.
		if (fd !== undefined && fd >= 0 && fd <= 2) continue;
		add(spawnfile ? `child process ${spawnfile} (${pid})` : remoteAddress ? `${handle.constructor.name} to ${remoteAddress}:${remotePort}` : handle.constructor.name);
	}
	for (const name of process.getActiveResourcesInfo()) if (!/^(PipeWrap|TTYWrap|TCPSocketWrap|ProcessWrap)$/.test(name)) add(name);
	return [...counts].map(([name, n]) => (n > 1 ? `${n} ${name}` : name));
}

/** Sets the exit code of a finished command. The process then ends by itself, or after `ms` by force, with a line naming what was still open. */
export function endWith(code: number, ms = END_MS): void {
	process.exitCode = code;
	setTimeout(() => {
		process.stderr.write(`markless-migrate: finished ${ms / 1000} s ago and ended by force, still open: ${stillOpen().join(', ') || 'nothing Node names'}\n`);
		process.exit(code);
	}, ms).unref();
}
