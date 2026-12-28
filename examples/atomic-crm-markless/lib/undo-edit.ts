// A saved edit form, as ra-core's undoable edit: "Element updated" and its Undo are there with the press, and the change is
// written behind it. Undo puts the fields the save wrote back to what the record had before.
import { changesOf, update, type Row } from './data.ts';
import { notify, withdraw } from './notify.ts';

/** Resolves once the change is written, so that a page asked for then shows it; a failed one takes the message back. */
export async function saveEdit(resource: string, before: Row, data: Record<string, unknown>, message = 'ra.notification.updated'): Promise<void> {
	const changes = changesOf(before, data);
	const some = Object.keys(changes).length > 0;
	const written = some ? update(resource, before.id, changes) : Promise.resolve();
	const back = Object.fromEntries(Object.keys(changes).filter((k) => k in before).map((k) => [k, before[k]]));
	const undo = () => written.then(() => (some ? update(resource, before.id, back) : undefined)).then(() => {}, () => {});
	const said = notify(message, { messageArgs: { smart_count: 1 }, undoable: true, undo });
	try {
		await written;
	} catch (error) {
		withdraw(said);
		throw error;
	}
}
