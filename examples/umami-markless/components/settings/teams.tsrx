import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { GridView } from '../../server/grid.ts';
import { t } from '../../lib/i18n.ts';
import { button, card } from '../../lib/ui.ts';
import { FormDialog } from '../form-dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { PageHeader } from '../page.tsrx';

export function Teams({ grid, canCreate }: { grid: GridView; canCreate: boolean }) @{
	let joining = state(false);
	let adding = state(false);
	<div class="flex flex-col gap-6">
		<PageHeader title={t('label.teams')}>
			<div class="flex flex-row gap-3">
				<button type="button" class={button()} onClick={() => (joining = true)}><span class="flex flex-row items-center gap-2"><lucide.userplus class="w-4 h-4" />{t('label.join-team')}</span></button>
				<button type="button" class={button('primary')} hidden={!canCreate} onClick={() => (adding = true)}><span class="flex flex-row items-center gap-2"><lucide.plus class="w-4 h-4" />{t('label.create-team')}</span></button>
			</div>
		</PageHeader>
		<div class={card}><Grid grid={grid} /></div>
		<FormDialog title={t('label.join-team')} open={joining} path="/teams/join" submit={t('label.join')} fields={[{ name: 'accessCode', label: t('label.access-code') }]} onClose={() => (joining = false)} />
		<FormDialog title={t('label.create-team')} open={adding} path="/teams" submit={t('label.save')} fields={[{ name: 'name', label: t('label.name') }]} onClose={() => (adding = false)} />
	</div>
}
