// What a part shows before it has anything: parts are always on the page, so that they keep what they do.
import type { ChartView } from '../server/charts.ts';
import type { GridView } from '../server/grid.ts';
import type { TileView } from '../server/pages/board-tiles.ts';

export const NO_CHART: ChartView = {
	unit: 'day',
	stacked: false,
	times: [],
	labels: [],
	opens: [],
	series: [],
	marks: [],
	spans: [],
};
export const NO_GRID: GridView = {
	search: '',
	canSearch: true,
	cards: false,
	template: '',
	columns: [],
	rows: [],
	empty: '',
	pager: null,
};
export const NO_TILE: TileView = {
	kind: 'none',
	metrics: [],
	chart: NO_CHART,
	rows: [],
	slices: [],
	title: '',
	text: '',
	of: 'goals',
	name: '',
	strict: false,
	steps: [],
	world: [],
	week: { days: [], hours: [], columns: [] },
	broken: false,
};
