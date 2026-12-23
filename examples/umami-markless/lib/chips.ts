// The filters above a page follow its address at once, as in the original; the server's words for them come with the numbers.
import type { Chip } from '../server/filters.ts';
import { fieldTitle, isField, operatorText } from './fields.ts';
import { t } from './i18n.ts';
import { pageSearch } from './page-search.ts';

const words = new Map<string, string>();

/** What a value is called on the page it was pressed on, so that its chip need not start with the bare value. */
export function rememberWord(event: MouseEvent): void {
	const link = (event.target as HTMLElement).closest('a');
	if (link) for (const [, value] of new URL(link.href).searchParams) words.set(value, link.textContent ?? '');
}

/** Tells an element (`moved`) the page's search as soon as its address changes; the page itself has it with its numbers. */
export function onAddress(element: HTMLElement): () => void {
	const { navigation } = window as { navigation?: EventTarget };
	const tell = () => element.dispatchEvent(new CustomEvent('moved', { detail: pageSearch(location.search) || '?' }));
	navigation?.addEventListener('currententrychange', tell);
	return () => navigation?.removeEventListener('currententrychange', tell);
}

const without = (query: URLSearchParams, key: string): string => {
	const left = new URLSearchParams(query);
	left.delete(key);
	return left.toString();
};

function soon(query: URLSearchParams, key: string, raw: string): Chip {
	const rest = { key, raw, without: without(query, key) };
	if (key === 'segment' || key === 'cohort')
		return { ...rest, label: t(`label.${key}`), operator: operatorText('eq'), value: words.get(raw) ?? '' };
	if (/^[es]pf\d+$/.test(key)) {
		const [, operator = '', name = '', ...value] = raw.split('.');
		const title = t(key.startsWith('e') ? 'label.event-properties' : 'label.session-data');
		return {
			...rest,
			label: `${title}: ${decodeURIComponent(name)}`,
			operator: operatorText(operator),
			value: value.join('.'),
		};
	}
	const [, operator = 'eq', value = raw] = raw.match(/^([a-z]+)\.(.*)/) ?? [];
	return {
		...rest,
		label: fieldTitle(key.replace(/\d+$/, '')),
		operator: operatorText(operator),
		value: words.get(raw) ?? value,
	};
}

/** The chips of the address a page is at: the server's, but for those pressed since. */
export function chipsAt(chips: readonly Chip[], search: string, events: boolean): readonly Chip[] {
	const query = new URLSearchParams(search);
	const named = new Map(chips.map((chip) => [chip.key, chip]));
	const kept = chips.every((chip) => query.get(chip.key) === chip.raw);
	const fresh = [...query.keys()].filter(
		(key) =>
			!named.has(key) &&
			(isField(key) || /^(segment|cohort|spf\d+)$/.test(key) || (events && /^epf\d+$/.test(key))),
	);
	if (kept && !fresh.length) return chips;
	return [...query]
		.filter(([key]) => named.has(key) || fresh.includes(key))
		.map(([key, raw]) => {
			const chip = named.get(key);
			return chip?.raw === raw ? { ...chip, without: without(query, key) } : soon(query, key, raw);
		});
}
