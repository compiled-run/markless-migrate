import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { TileView } from '../../server/pages/board-tiles.ts';
import { NO_TILE } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { PieChart } from '../charts/pie-chart.tsrx';
import { Dots } from '../loading.tsrx';
import { WeekDots } from '../week-dots.tsrx';
import { MetricList } from '../website/metric-list.tsrx';
import { MetricsBar } from '../website/metrics-bar.tsrx';
import { Steps } from '../website/steps.tsrx';
import { TrafficChart } from '../website/traffic-chart.tsrx';
import { WorldMap } from '../world-map.tsrx';

const MIDDLE = 'flex flex-col justify-center items-center gap-5';

/** The tile under its kind, as a list of none or one: an `@switch` over parts that are components is refused once the board it stands on can change (LOG 43). */
const kinds = (tile: TileView) => {
	const only = (kind: TileView['kind']) => (tile.kind === kind ? [tile] : []);
	return { metrics: only('metrics'), chart: only('chart'), bars: only('bars'), list: only('list'), pie: only('pie'), steps: only('steps'), world: only('world'), week: only('week'), text: only('text'), online: only('online'), note: only('note') };
};

/** What a tile of a board shows: one of the parts a site's own pages are made of. */
export function Tile({ tile }: { tile: TileView }) @{
	const shown = computed(() => kinds(tile));
	<div class="tile flex flex-col" style="width:100%;flex-grow:1;min-height:0">
		<div class="contents">@for (const one of shown.metrics; key one.kind) { <MetricsBar metrics={one.metrics} />}</div>
		<div class="contents">@for (const one of shown.chart; key one.kind) { <TrafficChart chart={one.chart} onNotes={() => undefined} />}</div>
		<div class="contents">@for (const one of shown.bars; key one.kind) { <BarChart chart={one.chart} />}</div>
		<div class="contents">@for (const one of shown.list; key one.kind) { <div class="p-2 tile-list"><MetricList rows={one.rows} title={one.title} metric={one.text} /></div>}</div>
		<div class="contents">@for (const one of shown.pie; key one.kind) {
			<div class="tile-pie grid gap-6">
				<div class="flex flex-col" style="min-width:0">
					<h2 class="font-semibold tracking-tight text-2xl" hidden={!one.name}><span class="text-sm capitalize">{one.name}</span></h2>
					<MetricList rows={one.rows} title={one.title} metric={one.text} />
				</div>
				<div class="flex flex-col" style="min-width:0;overflow:hidden"><PieChart slices={one.slices} height="var(--pie)" /></div>
			</div>}</div>
		<div class="contents">@for (const one of shown.steps; key one.kind) {
			<div class="grid gap-[var(--zen-gap)]">
				<div class="flex flex-row items-center gap-[var(--zen-gap)]"><span class="text-lg font-bold">{one.name}</span><span class="strict-badge" hidden={!one.strict}>{t('label.strict-order')}</span></div>
				<Steps of={one.of} steps={one.steps} />
			</div>}</div>
		<div class="contents">@for (const one of shown.world; key one.kind) { <WorldMap countries={one.world} />}</div>
		<div class="contents">@for (const one of shown.week; key one.kind) { <WeekDots week={one.week} />}</div>
		<div class="contents">@for (const one of shown.text; key one.kind) { <span class="text-sm" style="white-space:pre-wrap;word-break:break-word">{one.text}</span>}</div>
		<div class="contents">@for (const one of shown.online; key one.kind) { <div class="flex flex-col justify-center items-center gap-2" style="flex-grow:1;min-height:136px"><span class="text-6xl font-bold">{one.name}</span><span class="text-sm text-fg-muted">{one.text}</span></div>}</div>
		<div class="contents">@for (const one of shown.note; key one.kind) {
			<div class={MIDDLE} style="flex-grow:1;min-height:70px">
				<span class="inline-flex text-fg-muted" hidden={!one.broken}><lucide.link2off class="w-8 h-8" /></span>
				<span class="font-bold" hidden={!one.title}>{one.title}</span>
				<span class="text-fg-muted text-center" style="max-width:560px" hidden={!one.text}>{one.text}</span>
			</div>}</div>
	</div>
}

/** A tile the browser asks for: a live one every ten seconds, one the designer changed (`first` is null) at once. */
export function AskedTile({ first, wanted, live, search }: { first: TileView | null; wanted: string; live: boolean; search: string }) @{
	let tick = state(0);
	const tile = computed(async () => {
		if (tick === 0 && first) return first;
		if (!wanted) return NO_TILE;
		const { config, entity } = JSON.parse(wanted);
		return loadPart('tile', { website: entity?.entityId ?? '', query: search }, { config: JSON.stringify(config), entity: JSON.stringify(entity), look: String(tick) });
	});
	<div class="flex flex-col" style="flex-grow:1;min-height:0" attach={() => {
		const timer = setInterval(() => {
			if (live && !document.hidden) tick++;
		}, 10_000);
		return () => clearInterval(timer);
	}}>
		@try {
			<Tile tile={tile} />
		} @pending {
			<Dots />
		} @catch {
			<p role="alert">{t('message.error')}</p>
		}
	</div>
}
