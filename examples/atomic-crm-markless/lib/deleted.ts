// ra-core's undoable delete: the record is gone from the page at once, "Element deleted" offers Undo, and the server is
// told when that message goes. Meanwhile a cookie names what is gone, and the server leaves it out of what this browser
// reads (server/gone.ts), so every page, its counts and its next page of rows are drawn without it.
import { removeMany } from './data.ts';
import { notify } from './notify.ts';
import { refresh } from './refresh.ts';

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

/**
 * Deletes `ids` once their message goes. A page that stays calls `refresh` after it. `list`: the list the visitor is sent to
 * instead, which still shows them, as the original's (it reads them afresh), and is read again once they are deleted.
 */
export function deleted(resource: string, ids: readonly number[], options: { message?: string; undo?: () => void; list?: string } = {}): void {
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
			if (options.list === location.pathname) await refresh();
		},
		undo: () => {
			release();
			if (options.undo) options.undo();
			// A form being filled in would lose what is in it; it does not show the record.
			else if (!/\/(create|\d+)$/.test(location.pathname)) void refresh();
		},
	});
}
