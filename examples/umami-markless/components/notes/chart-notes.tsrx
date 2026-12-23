import { state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { ChartView } from '../../server/pages/overview.ts';
import { t } from '../../lib/i18n.ts';
import { button } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { TrafficChart } from '../website/traffic-chart.tsrx';
import { Notes } from './notes.tsrx';

/** The chart, with the notes written on it: all of its range from the button, one bar's from its dot. */
export function ChartNotes({ chart, websiteId, readonly }: { chart: ChartView; websiteId: string; readonly: boolean }) @{
	let open = state(false);
	let span = state('');
	const show = (which: string) => {
		span = which;
		open = true;
	};
	<div>
		<TrafficChart chart={chart} onNotes={show}>
			<button type="button" class={button('quiet')} onClick={() => show('')}><span class="flex flex-row items-center gap-2"><lucide.messagesquaretext class="w-4 h-4" />{t('label.notes')}</span></button>
		</TrafficChart>
		<Dialog title={t('label.notes')} quiet width="800px" open={open} onChange={(next) => (open = next)}>
			@if (open) {
				<Notes websiteId={websiteId} span={span} readonly={readonly} onClose={() => (open = false)} />
			}
		</Dialog>
	</div>
}
