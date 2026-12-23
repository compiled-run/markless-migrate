// Changes the query of the page being shown, keeping the rest of it (the original's updateParams).
import { navigate } from '@markless/router';

export type Params = Record<string, string | number | boolean | undefined | null>;

export function withParams(params: Params): string {
	const query = new URLSearchParams(location.search);
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') query.delete(key);
		else query.set(key, String(value));
	}
	const text = query.toString();
	return location.pathname + (text ? `?${text}` : '');
}

/** Done when the page shows the new address. */
export async function go(params: Params, replace = false): Promise<void> {
	const to = withParams(params);
	if (to !== location.pathname + location.search) await navigate(to as never, { replace });
}

let typedAt = 0;

/** A search field's text goes to the address with every key; one stretch of typing is one step for Back. */
export function searchFor(text: string): void {
	const now = Date.now();
	void go({ search: text, page: text ? 1 : undefined }, now - typedAt < 1000);
	typedAt = now;
}

export function sortBy(key: string, first: 'asc' | 'desc'): void {
	const query = new URLSearchParams(location.search);
	const descending = query.get('orderBy') === key ? query.get('sortDescending') !== 'true' : first === 'desc';
	void go({ orderBy: key, sortDescending: descending ? 'true' : undefined, page: 1 });
}
