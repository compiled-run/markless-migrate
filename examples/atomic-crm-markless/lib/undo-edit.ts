// Undo for a saved edit form (ra-core's undoable edit, as the "Element updated" toast offers it): the fields the save
// wrote go back to what the record had before, and the page shown is read again.
import { update, type Row } from './data.ts';
import { refresh } from './refresh.ts';

export function undoEdit(resource: string, before: Row, written: Record<string, unknown>): () => void {
	const back = Object.fromEntries(Object.keys(written).filter((k) => k in before).map((k) => [k, before[k]]));
	return () => {
		void update(resource, before.id, back).then(() => refresh());
	};
}
