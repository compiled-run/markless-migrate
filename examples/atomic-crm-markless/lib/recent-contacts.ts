// The contacts viewed on this device in the last day (contacts/useRecentContacts.ts), kept where ra-core's store keeps
// them (`RaStoreCRM.contacts.recentlyViewed`), and offered by the search dialog before a query is typed.
import { getMany, type Row } from './data.ts';
import { redrawing } from './refresh.ts';

const KEY = 'RaStoreCRM.contacts.recentlyViewed';
const MAX = 5;
const PERIOD = 24 * 60 * 60 * 1000;
interface View {
	readonly id: number;
	readonly viewedAt: number;
}

function views(): View[] {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
		return Array.isArray(kept) ? (kept as View[]) : [];
	} catch {
		return [];
	}
}

/** Behaviour on a contact's page: `data-contact-viewed` is the contact's id. */
export const trackContact = (el: HTMLElement) => {
	const id = Number(el.dataset.contactViewed);
	if (id && !(redrawing() && views()[0]?.id === id)) localStorage.setItem(KEY, JSON.stringify([{ id, viewedAt: Date.now() }, ...views().filter((v) => v.id !== id).slice(0, MAX - 1)]));
};

/** The contacts, last viewed first. */
export async function recentContacts(): Promise<Row[]> {
	const since = Date.now() - PERIOD;
	const ids = views().filter((v) => v.viewedAt > since).slice(0, MAX).map((v) => v.id);
	const byId = new Map((await getMany('contacts', ids)).map((c: Row) => [c.id, c]));
	return ids.map((id) => byId.get(id)).filter((c): c is Row => c !== undefined);
}
