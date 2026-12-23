import { computed, state } from '@markless/core';
import type { SessionsPart, SessionsView } from '../../server/pages/sessions.ts';
import { NO_GRID } from '../../lib/empty.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { keepTab } from '../../lib/preferences.ts';
import { card } from '../../lib/ui.ts';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { TabRow } from '../tabs.tsrx';
import { Controls } from './controls.tsrx';
import { Properties } from './properties.tsrx';

const NONE: SessionsPart = { tab: '' };

/** A site's visitors, and what the site says about them. */
export function Sessions({ view, search }: { view: SessionsView; search: string }) @{
	let chosen = state('');
	const website = computed(() => view.header.id);
	const tab = computed(() => chosen || view.part.tab);
	const other = computed(async () => (tab === view.part.tab ? NONE : loadPart('sessions', { website, query: search }, { tab })));
	const part = computed(() => (other.tab === tab ? other : view.part));
	const items = [{ id: 'activity', label: t('label.activity') }, { id: 'properties', label: t('label.properties') }];
	<div class="flex flex-col gap-3">
		<Controls controls={view.controls} />
		<div class={card} style="min-width:0;width:100%;overflow:hidden">
			<div class="flex flex-col gap-6" style="min-width:0;width:100%">
				<TabRow items={items} value={tab} label={t('label.sessions')} onChange={(next: string) => {
					chosen = next;
					keepTab('sessions', next);
				}} />
				<div style="position:relative;min-height:300px">
					@try {
						<SessionsTab part={part} tab={tab} website={website} search={search} />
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

function SessionsTab({ part, tab, website, search }: { part: SessionsPart; tab: string; website: string; search: string }) @{
	const shown = computed(() => (part.tab === tab ? tab : ''));
	const grid = computed(() => part.grid ?? NO_GRID);
	const fields = computed(() => part.fields ?? []);
	<div style="min-height:inherit">
		<div hidden={shown !== ''} style="min-height:inherit"><Dots /></div>
		<div hidden={shown !== 'activity'}><Grid grid={grid} /></div>
		<div hidden={shown !== 'properties'}><Properties source="session" fields={fields} website={website} search={search} /></div>
	</div>
}
