import { computed, state } from '@markless/core';
import type { EventsPart, EventsView } from '../../server/pages/events.ts';
import type { GridView } from '../../server/grid.ts';
import { NO_CHART, NO_GRID } from '../../lib/empty.ts';
import { openBeside } from '../../lib/behaviors.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { keepTab } from '../../lib/preferences.ts';
import { card } from '../../lib/ui.ts';
import { BarChart } from '../charts/bar-chart.tsrx';
import { EventDataPopover } from '../event-data.tsrx';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { TabRow } from '../tabs.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';
import { MetricsBar } from './metrics-bar.tsrx';
import { Properties } from './properties.tsrx';

const NONE: EventsPart = { tab: '' };

/** A site's events. The page brings the tab last chosen; another one is asked for when it is opened. */
export function Events({ view, search }: { view: EventsView; search: string }) @{
	let chosen = state('');
	const website = computed(() => view.header.id);
	const tab = computed(() => chosen || view.part.tab);
	const other = computed(async () => (tab === view.part.tab ? NONE : loadPart('events', { website, query: search }, { tab })));
	const items = [{ id: 'chart', label: t('label.chart') }, { id: 'activity', label: t('label.activity') }, { id: 'properties', label: t('label.properties') }];
	<div class="flex flex-col gap-3">
		<Controls controls={view.controls} events={true} />
		<MetricsBar metrics={view.metrics} />
		<div class={card} style="min-width:0;width:100%;overflow:hidden">
			<div class="flex flex-col gap-6" style="min-width:0;width:100%">
				<TabRow items={items} value={tab} label={t('label.events')} onChange={(next: string) => {
					chosen = next;
					keepTab('events', next);
				}} />
				<div style="position:relative;min-height:300px">
					@try {
						<EventsTab part={other.tab === tab ? other : view.part} tab={tab} website={website} search={search} />
					} @pending {
						<Dots />
					} @catch {
						<p role="alert">{t('message.error')}</p>
					}
				</div>
			</div>
		</div>
	</div>
}

function EventsTab({ part, tab, website, search }: { part: EventsPart; tab: string; website: string; search: string }) @{
	const shown = computed(() => (part.tab === tab ? tab : ''));
	const chart = computed(() => part.chart ?? NO_CHART);
	const rows = computed(() => part.rows ?? []);
	const grid = computed(() => part.grid ?? NO_GRID);
	const fields = computed(() => part.fields ?? []);
	<div style="min-height:inherit">
		<div hidden={shown !== ''} style="min-height:inherit"><Dots /></div>
		<div class="flex flex-col gap-6" hidden={shown !== 'chart'}>
			<div class="border-b border-edge pb-6 flex flex-col"><BarChart chart={chart} /></div>
			<MetricList rows={rows} title={t('label.event')} metric={t('label.count')} />
		</div>
		<div hidden={shown !== 'activity'}><Activity first={grid} website={website} search={search} /></div>
		<div hidden={shown !== 'properties'}><Properties source="event" fields={fields} website={website} search={search} /></div>
	</div>
}

/** What happened, newest first: everything, page views, or events. */
function Activity({ first, website, search }: { first: GridView; website: string; search: string }) @{
	let kind = state('all');
	let event = state('');
	const other = computed(async () => (kind === 'all' ? null : loadPart('activity', { website, query: search }, { kind })));
	<div>
		@try {
			<Grid grid={other ?? first} onAction={({ row, button }) => {
				event = row;
				openBeside('event-data', button);
			}}>
				<ToggleGroup value={kind} items={[{ id: 'all', label: t('label.all') }, { id: 'views', label: t('label.views') }, { id: 'events', label: t('label.events') }]} onChange={(next: string) => (kind = next)} />
			</Grid>
		} @catch {
			<p role="alert">{t('message.error')}</p>
		}
		<EventDataPopover id="event-data" event={event} website={website} search={search} />
	</div>
}
