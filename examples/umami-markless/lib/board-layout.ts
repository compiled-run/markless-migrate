// Where the tiles of a board stand in its designer: rows under each other, tiles beside each other, a grip between any
// two. Sizes are shares of a hundred, as the original saves them (react-resizable-panels).
import type { Config } from './board-parts.ts';

export type Column = { readonly id: string; readonly size?: number; readonly component: Config | null };
export type Row = { readonly id: string; readonly size?: number; readonly columns: readonly Column[] };

export const MOST_COLUMNS = 4;
const [LEAST_HEIGHT, MOST_HEIGHT, END, GRIP, LEAST_WIDTH] = [150, 600, 60, 12, 300];

const newColumn = (): Column => ({ id: crypto.randomUUID(), component: null });
export const newRow = (): Row => ({ id: crypto.randomUUID(), columns: [newColumn()] });

/** Shares that add up to 100: those without one split what the others leave. */
function shares(sizes: readonly (number | undefined)[]): number[] {
	const open = sizes.filter((size) => size == null).length;
	const taken = sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0);
	const each = open ? Math.max((100 - taken) / open, 100 / sizes.length / 4) : 0;
	const all = sizes.map((size) => size ?? each);
	const sum = all.reduce((a, b) => a + b, 0);
	return all.map((size) => (100 * size) / sum);
}

export const heightOf = (rows: readonly Row[]): number => (rows.length || 1) * MOST_HEIGHT + END;
/** Pixels the rows share, without the grips. The room under the last row, with the button for one more, takes part. */
const room = (rows: readonly Row[]) => heightOf(rows) - rows.length * GRIP;

export function heights(rows: readonly Row[]): number[] {
	const all = room(rows);
	const set = rows.reduce((sum, { size }) => sum + (size ?? 0), 0);
	const even = Math.max(0, 100 - set) / (rows.filter(({ size }) => size == null).length + 1);
	return rows.map(({ size }) => Math.min(MOST_HEIGHT, Math.max(LEAST_HEIGHT, ((size ?? even) / 100) * all)));
}

export type Tile = {
	readonly key: string;
	readonly row: string;
	readonly style: string;
	readonly config: Config | null;
	readonly canRemove: boolean;
};
export type Grip = {
	readonly key: string;
	readonly way: 'row' | 'column';
	readonly row: string;
	readonly at: number;
	readonly style: string;
	readonly now: number;
};
export type Tools = {
	readonly key: string;
	readonly style: string;
	readonly first: boolean;
	readonly last: boolean;
	readonly full: boolean;
};

export function layoutOf(rows: readonly Row[]): {
	readonly tiles: readonly Tile[];
	readonly grips: readonly Grip[];
	readonly tools: readonly Tools[];
	readonly height: number;
	readonly end: number;
} {
	const tiles: Tile[] = [];
	const grips: Grip[] = [];
	const tools: Tools[] = [];
	const tall = heights(rows);
	let top = 0;
	rows.forEach(({ id, columns }, i) => {
		const height = tall[i]!;
		const place = `top:${top.toFixed(1)}px;height:${height.toFixed(1)}px`;
		const wide = shares(columns.map(({ size }) => size));
		const between = (columns.length - 1) * GRIP;
		let before = 0;
		columns.forEach((column, at) => {
			const left = `calc((100% - ${between}px) * ${(before / 100).toFixed(5)} + ${at * GRIP}px)`;
			tiles.push({
				key: column.id,
				row: id,
				config: column.component,
				canRemove: columns.length > 1,
				style: `${place};left:${left};width:calc((100% - ${between}px) * ${(wide[at]! / 100).toFixed(5)})`,
			});
			before += wide[at]!;
			if (at < columns.length - 1)
				grips.push({
					key: `${column.id}|`,
					way: 'column',
					row: id,
					at,
					now: Math.round(wide[at]!),
					style: `${place};width:${GRIP}px;left:calc((100% - ${between}px) * ${(before / 100).toFixed(5)} + ${at * GRIP}px)`,
				});
		});
		tools.push({
			key: id,
			first: i === 0,
			last: i === rows.length - 1,
			full: columns.length >= MOST_COLUMNS,
			style: `top:${(top + height / 2).toFixed(1)}px`,
		});
		top += height;
		grips.push({
			key: `${id}-`,
			way: 'row',
			row: id,
			at: i,
			now: Math.round((100 * height) / room(rows)),
			style: `top:${top.toFixed(1)}px;height:${GRIP}px;left:0;width:100%`,
		});
		top += GRIP;
	});
	return { tiles, grips, tools, height: heightOf(rows), end: top };
}

/** A grip moved by `by` pixels; `width` is that of the whole board. The two beside it share the difference. */
export function moved(
	rows: readonly Row[],
	{ way, row, at }: Pick<Grip, 'way' | 'row' | 'at'>,
	by: number,
	width: number,
): Row[] {
	if (way === 'row') {
		const all = room(rows);
		const tall = heights(rows);
		const next = tall[at + 1];
		const most = Math.min(
			MOST_HEIGHT - tall[at]!,
			next == null ? all - tall.reduce((a, b) => a + b, 0) - END : next - LEAST_HEIGHT,
		);
		const least = Math.max(LEAST_HEIGHT - tall[at]!, next == null ? -Infinity : next - MOST_HEIGHT);
		const change = Math.max(least, Math.min(most, by));
		return rows.map((one, i) => ({
			...one,
			size: (100 * (tall[i]! + (i === at ? change : i === at + 1 ? -change : 0))) / all,
		}));
	}
	return rows.map((one) => {
		if (one.id !== row) return one;
		const wide = shares(one.columns.map(({ size }) => size));
		const all = width - (one.columns.length - 1) * GRIP;
		const least = (100 * LEAST_WIDTH) / all;
		const change = Math.max(
			Math.min(0, least - wide[at]!),
			Math.min(Math.max(0, wide[at + 1]! - least), (100 * by) / all),
		);
		return {
			...one,
			columns: one.columns.map((column, i) => ({
				...column,
				size: wide[i]! + (i === at ? change : i === at + 1 ? -change : 0),
			})),
		};
	});
}

/** What is saved: every size written down. */
export function measured(rows: readonly Row[]): Row[] {
	const tall = heights(rows);
	return rows.map((row, i) => {
		const wide = shares(row.columns.map(({ size }) => size));
		return {
			...row,
			size: (100 * tall[i]!) / room(rows),
			columns: row.columns.map((column, at) => ({ ...column, size: wide[at]! })),
		};
	});
}

const change = (rows: readonly Row[], id: string, make: (row: Row) => Row): Row[] =>
	rows.map((row) => (row.id === id ? make(row) : row));
/** A row with another number of tiles gives each the same room again. */
const even = (columns: readonly Column[]): Column[] => columns.map(({ size: _size, ...column }) => column);
export const addColumn = (rows: readonly Row[], id: string): Row[] =>
	change(rows, id, (row) => ({ ...row, columns: [...even(row.columns), newColumn()] }));
export const removeColumn = (rows: readonly Row[], id: string, column: string): Row[] =>
	change(rows, id, (row) => ({ ...row, columns: even(row.columns.filter((one) => one.id !== column)) }));
export const setPart = (rows: readonly Row[], column: string, component: Config | null): Row[] =>
	rows.map((row) => ({
		...row,
		columns: row.columns.map((one) => (one.id === column ? { ...one, component } : one)),
	}));
const unsized = ({ size: _size, ...row }: Row): Row => row;
export const addRow = (rows: readonly Row[]): Row[] => [...rows.map(unsized), newRow()];
export const removeRow = (rows: readonly Row[], id: string): Row[] => rows.filter((row) => row.id !== id).map(unsized);
export function moveRow(rows: readonly Row[], id: string, by: -1 | 1): Row[] {
	const all = [...rows];
	const at = all.findIndex((row) => row.id === id);
	const other = all[at + by];
	if (!other) return all;
	all[at + by] = all[at]!;
	all[at] = other;
	return all;
}
