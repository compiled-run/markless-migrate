import { lucide } from '@markless/ui';
import type { RetentionView } from '../../server/pages/retention.ts';
import { go } from '../../lib/address.ts';
import { t } from '../../lib/i18n.ts';
import { Choose } from '../choice.tsrx';
import { Controls } from './controls.tsrx';
import { FullPanel } from './full-panel.tsrx';

const GRID = 'retention-row grid gap-1';
const open = (date: string) => go({ date, offset: undefined });

/** The visitors first seen on each day of a month, and what part of them came back so many days later. */
export function Retention({ view, search }: { view: RetentionView; search: string }) @{
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} date={false}>
			<div class="flex flex-row gap-[var(--zen-gap)]">
				<Choose value={view.month} options={view.months} name={t('label.month')} onChange={(date: string) => open(date)} />
				<Choose value={view.month} options={view.years} name="Year" onChange={(date: string) => open(date)} />
			</div>
		</Controls>
		<FullPanel height="900px">
			<div class="flex flex-col py-6 px-3 md:px-6" style="position:absolute;top:40px;left:0;right:0;bottom:0">
				<div class="flex flex-col gap-1" style="overflow:auto">
					<div class={`${GRID} items-center`} style="height:50px">
						<span class="text-sm font-bold text-center">{t('label.cohort')}</span>
						@for (const day of view.days; key day) {
							<span class="text-sm font-bold text-center text-nowrap">{`${t('label.day')} ${day}`}</span>
						}
					</div>
					@for (const row of view.rows; key row.key) {
						<div class={GRID}>
							<div class="flex flex-col justify-center gap-1">
								<span class="text-sm font-bold">{row.date}</span>
								<div class="flex flex-row items-center gap-[var(--zen-gap)]"><span class="inline-flex items-center justify-center shrink-0"><lucide.users class="w-4 h-4" /></span><span class="text-sm">{row.visitors}</span></div>
							</div>
							@for (const cell of row.cells; key cell.key) {
								<div class="retention-cell" style={cell.shade ? `background-color:color-mix(in srgb, var(--zen-primary) ${cell.shade}%, var(--zen-surface-raised))` : undefined}>{cell.text}</div>
							}
						</div>
					}
					<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={view.rows.length > 0}>{t('message.no-data-available')}</div>
				</div>
			</div>
		</FullPanel>
	</div>
}
