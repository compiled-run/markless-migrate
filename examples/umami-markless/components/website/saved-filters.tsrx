import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { Saved, SavedView } from '../../server/pages/saved-filters.ts';
import { api } from '../../lib/api.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { forgetOffers } from '../../lib/offers.ts';
import { button, card } from '../../lib/ui.ts';
import { CohortForm } from '../segments/cohort-form.tsrx';
import { SegmentForm } from '../segments/segment-form.tsrx';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { Grid } from '../grid.tsrx';

const NEW: Saved = { id: '', name: '', rows: [], match: 'all', type: 'path', value: '', date: '30day', dateText: '' };

/** A site's segments or its cohorts: the list, and the dialogs that write one or take it away.
 * The filter form holds all of what is written: of two shared forms filled by one press, only one would show (LOG 40). */
export function SavedFilters({ view }: { view: SavedView }) @{
	const form = filterForm();
	const segments = computed(() => (view.kind === 'segment' ? ['segment'] : []));
	const cohorts = computed(() => (view.kind === 'cohort' ? ['cohort'] : []));
	let removing = state('');
	const title = computed(() => t(`label.${view.kind}`));
	const gone = computed(() => t('message.confirm-remove', { target: view.saved.find(({ id }) => id === removing)?.name ?? '' }));
	const write = (id: string) => {
		const found = view.saved.find((one) => one.id === id) ?? NEW;
		form.website = view.site.id;
		form.name = found.name;
		form.rows = found.rows;
		form.match = found.match;
		form.without = view.kind === 'cohort' ? 'path event' : '';
		form.event = '';
		form.scope = '';
		form.id = id;
		form.type = found.type;
		form.value = found.value;
		form.date = found.date;
		form.dateText = found.dateText;
		form.tried = false;
		form.writing = true;
	};
	<div class={`${card} saved-list`}>
		<Grid grid={view.grid} onAction={({ action, row }: { action: string; row: string }) => {
			if (action === 'delete') removing = row;
			else write(row);
		}}>
			<button type="button" class={button('primary')} onClick={() => write('')}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{title}</span></button>
		</Grid>
		<Dialog title={title} width="800px" open={form.writing} onChange={(next: boolean) => (form.writing = next)}>
			<div class="contents">
				@for (const kind of segments; key kind) {
					<SegmentForm id={form.id} open={form.writing} onClose={() => (form.writing = false)} />
				}
			</div>
			<div class="contents">
				@for (const kind of cohorts; key kind) {
					<CohortForm date={view.date} onClose={() => (form.writing = false)} />
				}
			</div>
		</Dialog>
		<Confirm width={view.kind === 'segment' ? '600px' : '400px'} title={t('label.confirm')} label={t('label.delete')} open={removing !== ''} message={gone} onConfirm={async () => {
			await api.remove(`/websites/${view.site.id}/segments/${removing}`);
			forgetOffers();
		}} onClose={() => (removing = '')} />
	</div>
}
