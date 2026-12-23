// Counts of a few values as a list with shares and as the slices of a ring, in the same colours.
import { CHART_COLORS } from '@/lib/constants';
import { formatLongNumber } from '@/lib/format';
import type { MetricRow } from './metric-rows.ts';

export type Slice = { readonly label: string; readonly count: number; readonly color: string };
export type Counted = { readonly label: string; readonly count: number; readonly percent: number };

export const slicesOf = (rows: readonly Omit<Counted, 'percent'>[]): Slice[] =>
	rows.map(({ label, count }, i) => ({ label, count, color: CHART_COLORS[i % CHART_COLORS.length]! }));

/** Counted values as rows of the page's lists: words only, nothing to press. `write` writes the count. */
export const plainRows = (rows: readonly Counted[], write: (count: number) => string = formatLongNumber): MetricRow[] =>
	rows.map(({ label, count, percent }) => ({
		key: label,
		text: label,
		href: '',
		icon: '',
		glyph: '',
		look: '',
		external: '',
		count,
		shown: write(count),
		percent,
	}));

export const withShares = (rows: readonly { label: string; count: number }[]): Counted[] => {
	const all = rows.reduce((sum, { count }) => sum + count, 0);
	return all ? rows.map((row) => ({ ...row, percent: (100 * row.count) / all })) : [];
};
