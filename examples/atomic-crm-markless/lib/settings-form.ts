// What the settings form (pages/settings.tsrx, acrm/settings/SettingsPage.tsx) saves: `transformFormValues`, each
// list item given a value from its label when it has none (`ensureValues`, lib/toSlug.ts), and its checks
// (`validateItemsInUse`: no duplicate value, no stage or category removed while a deal still uses it).
import { getList, type Row } from './data.ts';
import { field } from './forms.ts';

export const toSlug = (label: string): string =>
	label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

export const ROWS = Array.from({ length: 20 }, (_, i) => i);

export interface Item {
	value: string;
	label: string;
	color?: string;
}

/** The rows of the list `name` shown in the form, in order. */
export function readItems(form: HTMLFormElement, name: string, withColor = false): Item[] {
	const count = form.querySelectorAll(`[data-list="${name}"] > li:not([hidden])`).length;
	return ROWS.slice(0, count).map((i) => {
		const label = field(form, `${name}.${i}.label`);
		const item: Item = { value: field(form, `${name}.${i}.value`) || toSlug(label), label };
		if (withColor) item.color = field(form, `${name}.${i}.color`);
		return item;
	});
}

export function inUseError(items: Item[], deals: { stage?: string; categories?: string[] }[], key: 'stage' | 'categories', displayName: string): string {
	const slugs = items.map((i) => i.value || toSlug(i.label));
	const seen = new Set<string>();
	const duplicates = new Set<string>();
	for (const slug of slugs) {
		if (seen.has(slug)) duplicates.add(slug);
		seen.add(slug);
	}
	if (duplicates.size) return `Duplicate ${displayName}: ${[...duplicates].join(', ')}`;
	const values = new Set(slugs);
	const inUse = [...new Set(deals.flatMap((d) => [d[key]].flat() as string[]).filter((v) => v && !values.has(v)))];
	return inUse.length ? `Cannot remove ${displayName} that are still used by deals: ${inUse.join(', ')}` : '';
}

/** The deals, whose stages and categories cannot be taken away. The original has them from the page's start; read again after a write. */
let deals: Promise<Row[]> | undefined;
let listening = false;
export function dealsInUse(): Promise<Row[]> {
	if (!listening) addEventListener('atomicwrote', () => (deals = undefined));
	listening = true;
	deals ??= getList('deals', { pagination: { page: 1, perPage: 1000 } }).then((found) => found.data);
	deals.catch(() => (deals = undefined));
	return deals;
}
/** On the settings' form. */
export const dealsAhead = (_form: HTMLElement) => {
	const wait = setTimeout(() => void dealsInUse().catch(() => {}), 300);
	return () => clearTimeout(wait);
};

/** The app's name in the header, before the page is drawn again with it. */
export const showTitle = (title: string): void => {
	const shown = document.querySelector('header h1');
	if (shown) shown.textContent = title;
};
