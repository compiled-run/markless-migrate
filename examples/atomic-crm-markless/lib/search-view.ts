// The search dialog's groups as fixed slots (six groups of ten results), each slot the text pieces it shows:
// the title (up to three highlighted terms), the subtitle and the second line, and the page it opens.
import type { Row } from './data.ts';
import { getSearchResultUrl, getSearchTerms, getSnippet, highlight, type TextPart } from './search-model.ts';

const GROUPS = [
	{ name: 'contacts', label: 'Contacts' },
	{ name: 'companies', label: 'Companies' },
	{ name: 'deals', label: 'Deals' },
	{ name: 'tasks', label: 'Tasks' },
	{ name: 'contact_notes', label: 'Contact notes' },
	{ name: 'deal_notes', label: 'Deal notes' },
];
const SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const PREVIEW = 3;

export interface SearchItem {
	readonly slot: number;
	readonly shown: boolean;
	readonly url: string;
	readonly titleClass: string;
	readonly t0: string;
	readonly m0: string;
	readonly t1: string;
	readonly m1: string;
	readonly t2: string;
	readonly m2: string;
	readonly t3: string;
	readonly subtitle: string;
	readonly second: TextPart[];
	/** A recently viewed contact's picture or initials, in place of the group's icon. */
	readonly avatar?: { readonly src: string | null; readonly first: string; readonly last: string };
}
export interface SearchGroup {
	readonly name: string;
	readonly label: string;
	readonly headingId: string;
	readonly count: number;
	readonly more: boolean;
	readonly items: SearchItem[];
}

interface Result {
	resource: string;
	record_id: number;
	title: string | null;
	subtitle: string | null;
	contact_id: number | null;
	deal_id: number | null;
	content: string | null;
}

function pieces(text: string, terms: string[]) {
	const parts = highlight(text, terms);
	const out = { t0: '', m0: '', t1: '', m1: '', t2: '', m2: '', t3: '' };
	const keys = ['t0', 'm0', 't1', 'm1', 't2', 'm2', 't3'] as const;
	let k = 0;
	for (const part of parts) {
		if (part.isMatch && k % 2 === 0) k++;
		if (!part.isMatch && k % 2 === 1) k++;
		const key = keys[Math.min(k, keys.length - 1)]!;
		out[key] += part.text;
	}
	return out;
}

/** The contacts lately viewed, as a group (search/RecentContactsGroup.tsx). */
export function recentGroup(contacts: Row[]): SearchGroup {
	return {
		name: 'recent_contacts',
		label: 'Recently viewed',
		headingId: 'search-recent-contacts',
		count: contacts.length,
		more: false,
		items: contacts.map((c, slot) => ({
			slot,
			shown: true,
			url: `/contacts/${c.id}/show`,
			titleClass: 'truncate',
			...pieces(`${c.first_name ?? ''} ${c.last_name ?? ''}`, []),
			subtitle: c.company_name ?? '',
			second: [],
			avatar: { src: (c.avatar?.src as string | undefined) ?? null, first: String(c.first_name ?? '').charAt(0).toUpperCase(), last: String(c.last_name ?? '').charAt(0).toUpperCase() },
		})),
	};
}

export interface SearchAnswer {
	readonly results: Result[];
	readonly q: string;
}
/** Asks the server's global_search; a phone only for what it has pages for (searchModel.ts, MOBILE_SEARCH_RESOURCES). */
export async function askSearch(q: string, phone: boolean): Promise<SearchAnswer> {
	const resources = GROUPS.map((g) => g.name).filter((name) => !phone || (name !== 'deals' && name !== 'deal_notes'));
	const res = await fetch('/api/rpc/global_search', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, resources, max_results: 10 }) });
	if (!res.ok) throw new Error(String(res.status));
	return { results: await res.json(), q };
}

export function searchResults(results: Result[], query: string, expanded: Set<string>, phone = false): SearchGroup[] {
	const terms = getSearchTerms(query);
	return GROUPS.map((g) => {
		const linked = results.flatMap((r) => {
			if (r.resource !== g.name) return [];
			const url = getSearchResultUrl(r, phone);
			return url ? [{ r, url }] : [];
		});
		const hidden = expanded.has(g.name) ? 0 : Math.max(0, linked.length - PREVIEW);
		const shown = linked.slice(0, linked.length - hidden);
		return {
			name: g.name,
			label: g.label,
			headingId: `search-group-${g.name}`,
			count: linked.length,
			more: hidden > 0,
			items: SLOTS.map((slot) => {
				const entry = shown[slot];
				if (!entry) return { slot, shown: false, url: '', titleClass: 'truncate', t0: '', m0: '', t1: '', m1: '', t2: '', m2: '', t3: '', subtitle: '', second: [] };
				const title = entry.r.title || '(no title)';
				const fromContent = !!entry.r.content && entry.r.content.startsWith(title);
				const snippet = entry.r.content ? getSnippet(title, entry.r.content, terms, fromContent ? 25 : undefined) : null;
				const displayed = fromContent && snippet ? snippet : title;
				const second = fromContent || !snippet ? [] : highlight(snippet, terms);
				return { slot, shown: true, url: entry.url, titleClass: fromContent ? 'line-clamp-2' : 'truncate', ...pieces(displayed, terms), subtitle: entry.r.subtitle ?? '', second };
			}),
		};
	});
}
