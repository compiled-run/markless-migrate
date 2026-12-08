/** The flags of a shard's check that set the conditions the original is observed under: original.yml produces its dataset with the same, so the check can read it. */
export const SHARD_CONDITIONS = ['--server-clock'] as const;

/** What check.yml gives each shard's `check` besides its routes, origins and site targets: `dev --verdict` runs the same. */
export const SHARD_CHECK = { concurrency: 1, timeoutSeconds: 3600, flags: ['--control-webkit', '--busy-cpu', ...SHARD_CONDITIONS, '--behaviour-engine', 'firefox', '--behaviour-engine', 'webkit'] } as const;

/**
 * The estimated seconds of routes a first-wave shard of check.yml may hold: an hour, less the 20 minutes a run spent before
 * its first shard's Check step began (check run 47723841170: queued at 00:39:24, Check began at 00:58:57, through the gate,
 * the plan, the original and the four survey slices). Estimates are each route's newest time on a hosted runner.
 */
export const FIRST_WAVE_SECONDS = 2400;

export type ProbeEngine = 'chromium' | 'webkit';

/** The dead-controls probe's budgets per engine in probe-dead-controls.yml. */
export const PROBE_ENGINES: Readonly<Record<ProbeEngine, Readonly<Record<string, string>>>> = {
	chromium: { MAX_ACTIONS: '30', KEY_MAX: '24', INPUT_MAX: '24', CONCURRENCY: '2' },
	webkit: { MAX_ACTIONS: '15', KEY_MAX: '8', INPUT_MAX: '8', CONCURRENCY: '1' },
};

/** `check` arguments of one shard: the workflow's inputs when given, else the defaults above. */
export function shardCheckArgs(concurrency?: string, timeout?: string): string[] {
	return ['--concurrency', concurrency || String(SHARD_CHECK.concurrency), '--timeout', timeout || String(SHARD_CHECK.timeoutSeconds), ...SHARD_CHECK.flags];
}
