import { computed } from '@markless/core';
import { loadPart } from '../lib/parts.ts';
import { t } from '../lib/i18n.ts';
import { popup } from '../lib/ui.ts';
import { Dots } from './loading.tsrx';

/** What came with an event, beside the button that asks for it. One for a whole list: `event` says for which row. */
export function EventDataPopover({ id, event, website, search }: { id: string; event: string; website: string; search: string }) @{
	const answer = computed(async () => (event ? { of: event, rows: await loadPart('event-data', { website, query: search }, { id: event }) } : { of: '', rows: [] }));
	<div id={id} popover="auto" class={`${popup} p-1 data-popover`} aria-label={t('label.properties')}>
		<div class="p-4" style="min-width:200px;min-height:60px;position:relative">
			@try {
				<div>
					<div class="grid gap-5" style="grid-template-columns:1fr 1fr" hidden={answer.of !== event}>
						@for (const row of answer.rows; key row.key) {
							<div class="flex flex-col"><span class="flex items-center gap-2 text-sm leading-none font-semibold select-none">{row.key}</span><span class="text-sm">{row.text}</span></div>
						}
					</div>
					<div hidden={answer.of === event}><Dots /></div>
				</div>
			} @pending {
				<Dots />
			} @catch {
				<p role="alert" class="text-sm">{t('message.error')}</p>
			}
		</div>
	</div>
}
