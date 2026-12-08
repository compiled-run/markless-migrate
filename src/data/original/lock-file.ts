// datasets.lock as a file: where it is and how it is read. Apart from lock.ts so that what reads the lock does not load the
// list of producers, whose file paths the code closure (declaration-closure.ts) counts as code every reader can run.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TABLES } from './dataset.ts';
import type { ProducerVersions } from './store.ts';

export const LOCK_FILE = join(import.meta.dirname, '../../../datasets.lock');

export interface Lock {
	readonly v: 1;
	readonly producers: ProducerVersions;
}

export async function readLock(file = LOCK_FILE): Promise<Lock> {
	const lock = JSON.parse(await readFile(file, 'utf8')) as Lock;
	if (lock.v !== 1) throw new Error(`${file} is of version ${lock.v}; this checker reads version 1`);
	for (const t of TABLES) if (!lock.producers[t] || !Number.isInteger(lock.producers[t].version)) throw new Error(`${file} names no producer version for ${t}`);
	return lock;
}

