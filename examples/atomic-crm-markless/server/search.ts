// What replaces the original's tsvector search (supabase/schemas/08_search.sql) on both engines: each searchable row
// keeps `search_text` (every searched field) and, where the original weights the name, `search_name`, both as
// ` word word ... ` in lower case without accents, split on anything that is not a letter or a digit, as the original's
// search_document() splits. A query matches when every one of its words starts a word of the text (`LIKE '% word%'`).

/** Lower case, accents dropped, words split on anything that is not a letter or a digit: ` helene dupont acme fr `. */
export function searchWords(...parts: readonly unknown[]): string {
	const text = parts
		.filter((p) => p !== null && p !== undefined && p !== '')
		.map(String)
		.join(' ')
		.normalize('NFD')
		.replace(/\p{M}+/gu, '')
		.toLowerCase();
	const words = text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
	return words.length ? ` ${words.join(' ')} ` : '';
}

/** The query's words, normalised as the documents are; empty for a blank query (which matches nothing). */
export function queryWords(query: string): string[] {
	return searchWords(query).trim().split(' ').filter(Boolean);
}

const emails = (v: unknown) => (Array.isArray(v) ? v.map((e) => (e as { email?: string })?.email ?? '').join(' ') : '');
const numbers = (v: unknown) => (Array.isArray(v) ? v.map((p) => (p as { number?: string })?.number ?? '').join(' ') : '');

/** The original's `jsonb_path_query_array(email_jsonb, '$[*]."email"')::text`: `["a@b.c", "d@e.f"]`. */
export const ftsArray = (v: unknown, key: 'email' | 'number') =>
	Array.isArray(v) ? `[${v.map((e) => JSON.stringify((e as Record<string, unknown>)?.[key] ?? null)).join(', ')}]` : null;

export function contactSearch(c: Record<string, unknown>) {
	return {
		search_name: searchWords(c.first_name, c.last_name),
		search_text: searchWords(c.first_name, c.last_name, c.title, c.background, emails(c.email_jsonb), numbers(c.phone_jsonb)),
		email_fts: ftsArray(c.email_jsonb, 'email'),
		phone_fts: ftsArray(c.phone_jsonb, 'number'),
	};
}

export function companySearch(c: Record<string, unknown>) {
	return {
		search_name: searchWords(c.name),
		search_text: searchWords(c.name, c.sector, c.description, c.website, c.phone_number, c.zipcode, c.city, c.state_abbr),
	};
}

export function dealSearch(d: Record<string, unknown>, categories: readonly string[]) {
	return { search_name: searchWords(d.name), search_text: searchWords(d.name, d.description, ...categories) };
}

export const taskSearch = (t: Record<string, unknown>) => ({ search_text: searchWords(t.text, t.type) });

export const noteSearch = (n: Record<string, unknown>) => {
	const titles = Array.isArray(n.attachments) ? n.attachments.map((a) => (a as { title?: string })?.title ?? '') : [];
	return { search_text: searchWords(n.text, ...titles) };
};
