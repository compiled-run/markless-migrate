import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { BoardForm as Form, BoardsView } from '../../server/pages/boards.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { PageHeader } from '../page.tsrx';
import { BoardForm } from './board-form.tsrx';

/** All boards of a visitor or a team. */
export function BoardList({ view, form }: { view: BoardsView; form: Form }) @{
	let adding = state(false);
	let removing = state('');
	const id = computed(() => form.id);
	const from = computed(() => form.from);
	const home = computed(() => form.home);
	const name = computed(() => view.names.find((one) => one.id === removing)?.name ?? '');
	<div class="m-2 flex flex-col">
		<PageHeader title={t('label.boards')}>
			<button type="button" class={button('primary')} hidden={!view.canAdd} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t('label.add-board')}</span></button>
		</PageHeader>
		<div class={card}><Grid grid={view.grid} onAction={({ action, row }: { action: string; row: string }) => action === 'delete' && (removing = row)} /></div>
		<Dialog title={t('label.add-board')} width="600px" open={adding} onChange={(next: boolean) => (adding = next)}>
			<BoardForm mode="new" form={form} id={id} from={from} home={home} open={adding} onClose={() => (adding = false)} />
		</Dialog>
		<Confirm title={t('label.confirm')} label={t('label.delete')} open={removing !== ''} message={t('message.confirm-remove', { target: name })} onConfirm={() => api.remove(`/boards/${removing}`)} onClose={() => (removing = '')} />
	</div>
}
