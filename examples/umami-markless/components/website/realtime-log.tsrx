import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { LogRow } from '../../server/pages/realtime.ts';
import { go } from '../../lib/address.ts';
import { t } from '../../lib/i18n.ts';
import { SearchInput } from '../data-grid.tsrx';
import { LightningIcon } from '../icons.tsrx';
import { ToggleGroup } from '../toggle-group.tsrx';

const HEIGHT = 50; // of a row
const DRAWN = 16; // rows at a time: ten show, and a few over and under them

/** What happened, newest first, narrowed by kind and by words. Half an hour of a busy site is thousands of rows, so only those in view are drawn. */
export function RealtimeLog({ log }: { log: readonly LogRow[] }) @{
	let find = state('');
	let kind = state('all');
	let first = state(0);
	const rows = computed(() => {
		const words = find.toLowerCase();
		return log.filter((row) => (kind === 'all' || row.kind === kind) && row.find.includes(words));
	});
	// The rows are keyed by their place in the window, so they stay and take new words. Keyed by event, every row that
	// left would be held until the page is left: Markless keeps a removed row whose inside has a list (LOG 52).
	const shown = computed(() => rows.slice(first, first + DRAWN).map((row, place) => ({ ...row, place })));
	const room = computed(() => `height:${rows.length * HEIGHT}px;padding-top:${first * HEIGHT}px`);
	<div class="flex flex-col gap-3">
		<h2 class="font-semibold tracking-tight text-base">{t('label.activity')}</h2>
		<div class="log-head flex flex-row justify-between items-center gap-4">
			<div class="w-full max-w-md"><SearchInput value={find} placeholder={t('label.search')} onInput={(text: string) => (find = text)} /></div>
			<ToggleGroup value={kind} items={[{ id: 'all', label: t('label.all') }, { id: 'pageview', label: t('label.views') }, { id: 'session', label: t('label.visitors') }, { id: 'event', label: t('label.events') }]} onChange={(next: string) => (kind = next)} />
		</div>
		<div class="flex flex-col gap-3">
			<div class="log thin-scroll" hidden={rows.length === 0} onScroll={(event: Event) => {
				const at = Math.floor((event.currentTarget as HTMLElement).scrollTop / HEIGHT);
				// Three rows wait on either side, so most turns of the wheel change nothing here
				if (Math.abs(at - 3 - first) > 1) first = Math.max(0, at - 3);
			}} onClick={(event: MouseEvent) => {
				const session = (event.target as HTMLElement).closest<HTMLElement>('[data-session]')?.dataset.session;
				if (session) go({ session }, true);
			}}><div role="list" class="log-room" style={room}>
				@for (const row of shown; key row.place) {
					<div role="listitem" class="log-row flex flex-row items-center gap-[var(--zen-gap)]">
						<div class="flex flex-row" style="min-width:30px">
							<button type="button" class="relative bg-transparent border-0 p-0 cursor-pointer" aria-label={t('label.session')} data-session={row.session}>
								<img src={`/api/view/avatar/${row.session}`} alt="Avatar" width="32" height="32" style="border-radius:100%;width:32px" />
								<span class="log-on" role="img" title={t('label.online')} aria-label={t('label.online')} hidden={!row.active}></span>
							</button>
						</div>
						<div class="flex flex-row" style="min-width:100px"><span class="text-sm text-nowrap">{row.time}</span></div>
						<div class="flex flex-row items-center gap-2" style="min-width:0;flex:1">
							<span class="inline-flex items-center justify-center shrink-0">
								@if (row.kind === 'pageview') {
									<lucide.eye class="w-4 h-4" />
								} @else if (row.kind === 'session') {
									<lucide.user class="w-4 h-4" />
								} @else {
									<LightningIcon />
								}
							</span>
							<span class="text-sm truncate">
								@for (const piece of row.pieces; key piece.key) {
									<a href={piece.href || undefined} class={piece.look === 'bold' ? 'font-bold' : ''} target={piece.href ? '_blank' : undefined} rel="noreferrer noopener">{piece.text}</a>
								}
							</span>
						</div>
					</div>
				}
			</div></div>
			<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px" hidden={rows.length > 0}>{t('message.no-data-available')}</div>
		</div>
	</div>
}
