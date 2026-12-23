// ra-core's undoable delete: "Element deleted" offers Undo, and the server is told when that message goes. What was loaded has the
// record until then: the component that shows it lays the deletion over it (`undo` takes that away again), and a cookie names what
// is gone, so that the server leaves it out of what this browser loads meanwhile (server/gone.ts).
import { readAgain } from './again.ts';
import { removeMany } from './data.ts';
import { notify } from './notify.ts';

const COOKIE = 'atomic_gone';
/** Longer than any message stays; a browser closed meanwhile has the record back. */
const SECONDS = 30;
/** What a cookie holds; more ids than fit are only hidden once they are deleted. */
const LONGEST = 3500;
const held = new Map<object, string>();

function write(): void {
	const value = [...held.values()].join('~');
	document.cookie = value && value.length < LONGEST ? `${COOKIE}=${value};path=/;max-age=${SECONDS};samesite=lax` : `${COOKIE}=;path=/;max-age=0`;
}

/** Deletes `ids` once their message goes. `list`: the list the visitor is sent to instead, which still shows them, as the
 * original's (it reads them afresh), and is read again once they are deleted. */
export function deleted(resource: string, ids: readonly number[], options: { message?: string; list?: string; undo?: () => void } = {}): void {
	const mine = {};
	const release = () => {
		held.delete(mine);
		write();
	};
	if (!options.list) held.set(mine, `${resource}.${ids.join('.')}`);
	write();
	notify(options.message ?? 'ra.notification.deleted', {
		messageArgs: { smart_count: ids.length },
		undoable: true,
		commit: async () => {
			try {
				await removeMany(resource, ids);
			} finally {
				release();
			}
			if (options.list === location.pathname) await readAgain();
		},
		undo: async () => {
			release();
			options.undo?.();
			// What was loaded in between was loaded without it.
			if (!options.list) await readAgain();
		},
	});
}
