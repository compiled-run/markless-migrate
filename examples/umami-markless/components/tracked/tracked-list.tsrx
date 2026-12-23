import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { TrackedListView } from '../../server/pages/tracked.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { PageHeader } from '../page.tsrx';
import { TrackedForm } from './tracked-form.tsrx';

/** All links, or all pixels, of a visitor or a team. */
export function TrackedList({ view }: { view: TrackedListView }) @{
	const kind = computed(() => view.kind);
	const host = computed(() => view.host);
	const teamId = computed(() => view.teamId);
	let adding = state(false);
	let removing = state('');
	const name = computed(() => view.names.find(({ id }) => id === removing)?.name ?? '');
	<div class="m-2 flex flex-col gap-6">
		<PageHeader title={view.title}>
			<button type="button" class={button('primary')} hidden={!view.canAdd} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t(view.kind === 'links' ? 'label.add-link' : 'label.add-pixel')}</span></button>
			<Dialog title={t(view.kind === 'links' ? 'label.add-link' : 'label.add-pixel')} width="600px" open={adding} onChange={(next: boolean) => (adding = next)}>
				<TrackedForm kind={kind} host={host} teamId={teamId} open={adding} onClose={() => (adding = false)} />
			</Dialog>
		</PageHeader>
		<div class={card}><Grid grid={view.grid} onAction={({ action, row }: { action: string; row: string }) => action === 'delete' && (removing = row)} /></div>
		<Confirm title={t('label.confirm')} label={t('label.delete')} open={removing !== ''} message={t('message.confirm-remove', { target: name })} onConfirm={() => api.remove(`/${view.kind}/${removing}`)} onClose={() => (removing = '')} />
	</div>
}
