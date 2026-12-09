// datasets.lock: each table's producer version, and the code-closure digest of the producer that version was proved with.
// A digest that moved with its version unchanged is a pull request's to settle: a canary re-production shows whether the
// rows changed (bump the version) or not (record the digest).
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { declarationKey } from '../../declaration-closure.ts';
import { TABLES, type Table } from './dataset.ts';

export { LOCK_FILE, readLock, type Lock } from './lock-file.ts';
import { LOCK_FILE, readLock, type Lock } from './lock-file.ts';

const here = (file: string) => join(import.meta.dirname, file);
const check = (file: string) => join(import.meta.dirname, '../../check', file);

/** The code that produces each table, by its top-level names. */
export const PRODUCERS: Readonly<Record<Table, readonly { readonly file: string; readonly names: readonly string[] }[]>> = {
	routes: [{ file: here('produce.ts'), names: ['observeRoute', 'writeRoute', 'clientOnly'] }],
	served: [{ file: here('produce.ts'), names: ['observeRoute', 'writeRoute'] }],
	responses: [{ file: here('produce.ts'), names: ['observeLoads', 'writeRoute'] }],
	loads: [{ file: here('produce.ts'), names: ['observeLoads', 'writeRoute'] }],
	layout_survey: [{ file: check('journeys.ts'), names: ['survey'] }],
	controls: [{ file: here('produce.ts'), names: ['observeJourneys', 'writeRoute'] }],
	journeys: [{ file: here('produce.ts'), names: ['observeJourneys', 'writeRoute'] }],
	replays: [{ file: here('produce.ts'), names: ['observeJourneys', 'writeRoute'] }],
	forced_states: [{ file: here('produce.ts'), names: ['observeForcedStates', 'writeForcedStates'] }],
	probes: [{ file: here('produce.ts'), names: ['observeOriginalProbes', 'writeProbes'] }],
	shortcuts: [{ file: check('shortcuts.ts'), names: ['observeOldShortcuts'] }, { file: here('produce.ts'), names: ['writeShortcuts'] }],
	control_parity: [{ file: here('produce.ts'), names: ['observeParity', 'writeParity'] }],
	touch: [{ file: here('produce.ts'), names: ['observeTouchOriginal', 'writeTouch'] }],
	menus: [{ file: here('produce.ts'), names: ['writeMenus'] }, { file: check('menus.ts'), names: ['observeOldMenus'] }],
};

// The old server runs the request recorder when its start command preloads it; what it records is part of every row.
const SERVER_RECORDER = check('record-server.cjs');

export async function producerClosures(): Promise<Record<Table, string>> {
	const recorder = await readFile(SERVER_RECORDER, 'utf8');
	const out = {} as Record<Table, string>;
	for (const t of TABLES) out[t] = PRODUCERS[t].length ? await declarationKey(PRODUCERS[t], { 'record-server.cjs': recorder }) : 'none';
	return out;
}

export async function writeLock(lock: Lock, file = LOCK_FILE): Promise<void> {
	await writeFile(file, `${JSON.stringify(lock, null, '\t')}\n`);
}

export interface LockDrift {
	readonly table: Table;
	readonly locked: { readonly version: number; readonly closure: string };
	readonly closure: string;
}

/** Tables whose producer code no longer has the digest the lock names. */
export async function drift(lock: Lock): Promise<LockDrift[]> {
	const now = await producerClosures();
	return TABLES.filter((t) => lock.producers[t].closure !== now[t]).map((t) => ({ table: t, locked: lock.producers[t], closure: now[t] }));
}

/**
 * datasets.lock for a check that reads the original's dataset (`tables`, the ones it reads): refused while the lock is behind
 * the producers' code for one of them. A dataset of a version holds what the code that version was settled with observed; a
 * changed producer with the lock left behind would replay the new side with the changed code and judge it against rows the
 * earlier code made, so every difference between the two codes reads as the port's. `original produce` refuses the same lock.
 */
export async function lockForReading(tables: readonly Table[], file = LOCK_FILE): Promise<Lock> {
	const lock = await readLock(file);
	const moved = (await drift(lock)).filter((d) => tables.includes(d.table));
	if (moved.length) throw new Error(`datasets.lock is behind the producers' code for ${moved.map((d) => d.table).join(', ')}: the original's dataset of that version was made by other code than this checker's, so it is not read. Run \`node scripts/datasets-lint.ts --update\` (and bump a version if its rows are meant to change), or check without --original`);
	return lock;
}
