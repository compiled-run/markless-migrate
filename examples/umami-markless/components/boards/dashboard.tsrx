import { lucide } from '@markless/ui';
import type { DashboardView } from '../../server/pages/boards.ts';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { PageHeader } from '../page.tsrx';
import { BoardBody, BoardControls } from './board-view.tsrx';

/** A visitor's own board, or the words that there is nothing on it yet. */
export function OwnBoard({ view }: { view: DashboardView }) @{
	<div class="flex flex-col">
		<PageHeader title={t('label.dashboard')}><a href="/dashboard/edit" class={button()}><lucide.layoutdashboard class="w-4 h-4" />{t('label.design')}</a></PageHeader>
		<BoardControls controls={view.controls} search={view.search} />
		<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={!view.isEmpty}>{t('message.empty-dashboard')}</div>
		<div hidden={view.isEmpty}><BoardBody rows={view.rows} search={view.search} /></div>
	</div>
}
