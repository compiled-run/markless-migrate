import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { GridView } from '../../server/grid.ts';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { Confirm } from '../confirm.tsrx';
import { Dialog } from '../dialog.tsrx';
import { FormDialog } from '../form-dialog.tsrx';
import { CopyField } from '../form-fields.tsrx';
import { Grid } from '../grid.tsrx';
import { PageHeader } from '../page.tsrx';

export function ApiKeys({ grid }: { grid: GridView }) @{
	let adding = state(false);
	let made = state('');
	let removing = state({ id: '', name: '' });
	<div class="flex flex-col gap-6">
		<PageHeader title={t('label.api-keys')}>
			<button type="button" class={button('primary')} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t('label.create-api-key')}</span></button>
		</PageHeader>
		<div class={card}>
			<div class="flex flex-col justify-center items-center gap-5" hidden={!grid.empty}><lucide.keyround class="w-8 h-8 text-fg-muted" /><span class="text-sm text-center text-fg-muted">{grid.empty}</span></div>
			<div hidden={!!grid.empty}><Grid grid={grid} onAction={({ row }: { row: string }) => (removing = { id: row, name: grid.rows.find((one) => one.key === row)?.cells[0]?.text ?? '' })} /></div>
		</div>
		<FormDialog width="480px" title={t('label.create-api-key')} open={adding} path="/me/api-keys" submit={t('label.save')} fields={[{ name: 'name', label: t('label.name') }]} onClose={() => (adding = false)} onSaved={({ key }: { key: string }) => (made = key)} />
		<Dialog title={t('label.create-api-key')} width="480px" small open={made !== ''} onChange={(next) => next || (made = '')}>
			<div class="flex flex-col gap-4">
				<div role="alert" class="w-full rounded-lg border border-edge px-4 py-3 text-sm flex flex-row items-center gap-3"><lucide.trianglealert class="w-4 h-4 shrink-0" /><span class="font-medium">{t('message.api-key-created')}</span></div>
				<CopyField name="new-key" value={made} />
				<div class="flex flex-row justify-end"><button type="button" class={button('primary')} onClick={() => (made = '')}>{t('label.close')}</button></div>
			</div>
		</Dialog>
		<Confirm title={t('label.confirm')} label={t('label.delete')} open={removing.id !== ''} message={t('message.confirm-remove', { target: removing.name })} onConfirm={() => api.remove(`/me/api-keys/${removing.id}`)} onClose={() => (removing = { id: '', name: removing.name })} />
	</div>
}
