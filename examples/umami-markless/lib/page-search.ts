/** A page's search without what only opens something over it: a visit, a replay, a list in full. */
export function pageSearch(search: string): string {
	const query = new URLSearchParams(search);
	query.delete('session');
	query.delete('replay');
	query.delete('view');
	const text = query.toString();
	return text ? `?${text}` : '';
}
