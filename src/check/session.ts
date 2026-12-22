import type { StorageState } from './browser.ts';

/**
 * A run signs a role in once and opens every page with that sign-in, and a run lasts for hours: an app whose session ends after one
 * (Supabase's default) then shows its login page, or an error, on the side that has it, and the other side is compared with
 * that. A sign-in made by login steps is made again once it is this old; pages opened before keep theirs.
 */
export const RENEW_AFTER_MS = 20 * 60_000;

interface Kept {
	state: StorageState;
	at: number;
	readonly again: () => Promise<StorageState>;
	readonly every: number;
	pending?: Promise<void>;
}
// By the sign-in itself: every copy of a side's settings holds the same one, and a sign-in made for one journey is not in here.
const kept = new WeakMap<StorageState, Kept>();

export function renewable(state: StorageState, again: () => Promise<StorageState>, every = RENEW_AFTER_MS): StorageState {
	kept.set(state, { state, at: Date.now(), again, every });
	return state;
}

/** The sign-in to open a page with now: `state`, or the one made since in its place. One that fails leaves the last, and is tried again for the next page. */
export async function sessionNow(state: StorageState): Promise<StorageState>;
export async function sessionNow(state: StorageState | undefined): Promise<StorageState | undefined>;
export async function sessionNow(state: StorageState | undefined): Promise<StorageState | undefined> {
	const held = state && kept.get(state);
	if (!held) return state;
	if (Date.now() - held.at >= held.every)
		await (held.pending ??= held
			.again()
			.then((next) => {
				held.state = next;
				held.at = Date.now();
			})
			.catch(() => {})
			.finally(() => {
				held.pending = undefined;
			}));
	return held.state;
}

/** The same without asking for a new one: for the cookies of a single request. */
export const lastSession = (state: StorageState | undefined): StorageState | undefined => (state && kept.get(state)?.state) ?? state;
