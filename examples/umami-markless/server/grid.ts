// A list as the grid draws it: columns, rows of cells, the pager under them.
import { t } from '../lib/i18n.ts';
import { pager, sortedBy, when, type ListQuery, type PagerView } from './lists.ts';
import { prefs } from './prefs.ts';

export type Cell = {
	readonly key: string;
	readonly text: string;
	readonly title: string;
	readonly href: string;
	/** Its link leads to another site. */
	readonly out: boolean;
	readonly look: '' | 'muted' | 'code' | 'bold' | 'whole' | 'whole-bold' | 'state' | 'state-good' | 'state-warning';
	readonly icon: string;
	/** Words before the text with their own sign: what kind of thing happened. */
	readonly glyph: '' | 'event' | 'view' | 'help' | 'out';
	readonly lead: string;
	/** A visitor's face, by their session; it leads to `href` instead of the text. */
	readonly face: string;
	/** The points of a small line of the last days, drawn in the text's place; `title` says its total. */
	readonly line: string;
	/** The event whose data a button beside the text shows. */
	readonly data: string;
	/** The recording its button plays. */
	readonly play: string;
	readonly label: string;
	readonly end: boolean;
	/** As cards, each row names its columns itself, and sorts by them. */
	readonly sort: string;
	readonly first: string;
	readonly sorted: string;
};
/** What a row offers: the words of its edit and delete, and where its edit goes when that is a page. */
export type Actions = {
	/** Where a board is laid out. */ readonly design?: string;
	readonly edit?: string;
	readonly remove?: string;
	readonly href?: string;
};
export type GridRow = {
	readonly key: string;
	readonly cells: readonly Cell[];
	readonly menu: boolean;
} & Required<Actions>;
export type Column = {
	readonly key: string;
	readonly label: string;
	readonly sort: string;
	readonly first: 'asc' | 'desc';
	readonly sorted: string;
	readonly end: boolean;
};
export type GridView = {
	readonly search: string;
	readonly canSearch: boolean;
	readonly cards: boolean;
	readonly template: string;
	readonly columns: readonly Column[];
	readonly rows: readonly GridRow[];
	readonly empty: string;
	readonly pager: PagerView | null;
};

type Wide = { key: string; label: string; width?: string; sort?: string; first?: 'asc' | 'desc'; end?: boolean };
type Shown = string | number | undefined | null | (Partial<Cell> & { date?: string | Date });
type Options = {
	query?: ListQuery;
	canSearch?: boolean;
	actions?: (row: any) => Actions;
	menu?: boolean;
	actionWidth?: string;
	empty?: string;
};

/** `cells` gives what each column shows for a row, by the column's key. */
export function gridOf(
	list: { data: any[]; count?: number; page?: number; pageSize?: number; isCapped?: boolean },
	columns: readonly Wide[],
	cells: (row: any) => Record<string, Shown>,
	{ query = {}, canSearch = false, actions, menu = false, actionWidth, empty }: Options = {},
): GridView {
	const widths = columns.map(({ width = '1fr' }) => width);
	if (actions) widths.push(actionWidth ?? (menu ? '50px' : '1fr'));
	return {
		search: query.search ?? '',
		canSearch,
		cards: prefs().cards,
		template: widths.join(' '),
		columns: columns.map(({ key, label, sort = '', first = 'asc', end = false }) => ({
			key,
			label,
			sort,
			first,
			end,
			sorted: sort ? sortedBy(query, sort) : '',
		})),
		rows: list.data.map((row, i) => {
			const shown = cells(row);
			return {
				key: String(row.id ?? i),
				menu,
				design: '',
				edit: '',
				remove: '',
				href: '',
				...actions?.(row),
				cells: columns.map(({ key, label, end = false, sort = '', first = 'asc' }): Cell => {
					const value = shown[key];
					const cell = value && typeof value === 'object' ? value : { text: String(value ?? '') };
					const { date, ...rest } = cell as Partial<Cell> & { date?: string | Date };
					return {
						key,
						label,
						end,
						sort,
						first,
						sorted: sort ? sortedBy(query, sort) : '',
						text: '',
						href: '',
						out: false,
						look: '',
						icon: '',
						glyph: '',
						lead: '',
						face: '',
						line: '',
						data: '',
						play: '',
						title: '',
						...rest,
						...(date && { ...when(date), look: rest.look ?? 'whole' }),
					};
				}),
			};
		}),
		empty: list.data.length ? '' : (empty ?? t('message.no-data-available')),
		pager: list.count && list.pageSize ? pager(list as Parameters<typeof pager>[0]) : null,
	};
}
