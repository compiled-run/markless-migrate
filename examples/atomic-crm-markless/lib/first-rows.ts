// What a picker of companies or contacts offers before a word is typed. The original reads it as the form or dialog that holds
// the picker comes; so does the port (`firstAhead` on the picker's element, `readAhead`), and the picker, opened, has it at once.
import { getList, type ListResult } from './data.ts';

type Resource = 'companies' | 'contacts_summary';
/** Someone else's new company is found by its name until then; what is written here counts at once. */
const KEPT = 300_000;
const kept = new Map<string, { readonly at: number; readonly rows: Promise<ListResult> }>();
let listening = false;

export function firstRows(resource: Resource, perPage = 25, quiet = true): Promise<ListResult> {
	if (!listening) addEventListener('atomicwrote', () => kept.clear());
	listening = true;
	const key = `${resource}:${perPage}`;
	const has = kept.get(key);
	if (has && Date.now() - has.at < KEPT) return has.rows;
	const rows = getList(resource, { sort: { field: 'id', order: 'DESC' }, pagination: { page: 1, perPage }, quiet });
	kept.set(key, { at: Date.now(), rows });
	// Said by the picker, when it asks again.
	rows.catch(() => kept.delete(key));
	return rows;
}

/** As a dialog with a picker of contacts opens: asked for by a press, so the header's sign turns for it. */
export const readAhead = (): void => void firstRows('contacts_summary', 25, false).catch(() => {});

/** Behaviour on a picker: `data-first` is what it offers (`companies:25`). Not in the way of the page itself. */
export const firstAhead = (el: HTMLElement) => {
	const [resource, perPage] = (el.dataset.first ?? '').split(':');
	const wait = setTimeout(() => void firstRows(resource as Resource, Number(perPage)).catch(() => {}), 200);
	return () => clearTimeout(wait);
};
