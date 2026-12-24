import type { UtmView } from '../../server/pages/utm.ts';
import { t } from '../../lib/i18n.ts';
import { card } from '../../lib/ui.ts';
import { PieChart } from '../charts/pie-chart.tsrx';
import { Controls } from './controls.tsrx';
import { MetricList } from './metric-list.tsrx';

/** What campaigns brought, by each of the five words their links carry. */
export function Utm({ view, search }: { view: UtmView; search: string }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		@for (const kind of view.kinds; key kind.key) {
			<div class={kind.rows.length ? card : ''}>
				<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={kind.rows.length > 0}>{t('message.no-data-available')}</div>
				<div class="two-columns grid gap-6" hidden={kind.rows.length === 0}>
					<div class="flex flex-col">
						<h2 class="font-semibold tracking-tight text-2xl"><span class="text-sm capitalize">{kind.title}</span></h2>
						<MetricList rows={kind.rows} title="" metric={t('label.views')} />
					</div>
					<div class="flex flex-col"><PieChart slices={kind.slices} height="300px" /></div>
				</div>
			</div>
		}
	</div>
}
