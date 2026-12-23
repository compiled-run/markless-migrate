import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { GridView } from '../../server/grid.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { FormDialog } from '../form-dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { PageHeader } from '../page.tsrx';

type Kind = 'users' | 'websites' | 'teams';

/** Everyone's users, sites or teams: the list, what adds to it, and what removes from it. */
export function AdminList({ kind, grid, names }: { kind: Kind; grid: GridView; names?: Record<string, string> }) @{
	let adding = state(false);
	let removing = state('');
	const isUsers = kind === 'users';
	const question = computed(() => (isUsers ? t('message.confirm-delete', { target: Object.entries(names ?? {}).find(([id]) => id === removing)?.[1] ?? '' }) : t('message.action-confirmation', { confirmation: 'DELETE' })));
	const fields = isUsers
		? [{ name: 'username', label: t('label.username'), test: 'input-username' }, { name: 'password', label: t('label.password'), kind: 'password' as const, test: 'input-password' }, { name: 'role', label: t('label.role'), kind: 'select' as const, options: [{ value: 'view-only', label: t('label.view-only') }, { value: 'user', label: t('label.user') }, { value: 'admin', label: t('label.admin') }] }]
		: [{ name: 'name', label: t('label.name') }, { name: 'ownerId', label: t('label.team-owner'), kind: 'user' as const, optional: true }];
	<div class="flex flex-col gap-6">
		<PageHeader title={t(`label.${kind}`)}>
			<button type="button" class={button('primary')} data-test="button-create-user" hidden={kind === 'websites'} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t(isUsers ? 'label.create-user' : 'label.create-team')}</span></button>
		</PageHeader>
		<div class={card}><Grid grid={grid} onAction={({ row }: { row: string }) => (removing = row)} /></div>
		<FormDialog title={t(isUsers ? 'label.create-user' : 'label.create-team')} open={adding} path={`/${kind}`} submit={t('label.save')} fields={fields} submitTest="button-submit" onClose={() => (adding = false)} />
		<Confirm small title={t('label.delete')} label={isUsers ? 'Confirm' : t('label.delete')} typed={isUsers ? '' : 'DELETE'} open={removing !== ''} message={question} onConfirm={() => api.remove(`/${kind}/${removing}`)} onClose={() => (removing = '')} />
	</div>
}
