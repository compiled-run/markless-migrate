import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { ReplaysPart, ReplaysView } from '../../server/pages/replays.ts';
import { go } from '../../lib/address.ts';
import { focusWhen } from '../../lib/behaviors.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { keepTab } from '../../lib/preferences.ts';
import { button, card, fieldBox, fieldInput, label } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { ReplayDialog } from '../replay-dialog.tsrx';
import { TabRow } from '../tabs.tsrx';
import { Controls } from './controls.tsrx';

/** The visits that were recorded, and those someone kept. */
export function Replays({ view, search, replay }: { view: ReplaysView; search: string; replay: string }) @{
	let chosen = state('');
	const website = computed(() => view.site.id);
	const tab = computed(() => chosen || view.part.tab);
	const part = computed(async () => (tab === view.part.tab ? view.part : loadPart('replays', { website, query: search }, { tab })));
	const items = [{ id: 'replays', label: t('label.replays') }, { id: 'saved', label: t('label.saved') }];
	<div class="flex flex-col gap-3">
		<Controls controls={view.controls} search={search} />
		<div class={card} style="min-width:0;width:100%;overflow:hidden">
			<div class="flex flex-col gap-6" style="min-width:0;width:100%">
				<TabRow items={items} value={tab} label={t('label.replays')} onChange={(next: string) => {
					chosen = next;
					keepTab('replays', next);
				}} />
				<div style="position:relative;min-height:300px">
					@try {
						<ReplaysTab part={part} tab={tab} website={website} replay={replay} />
					} @pending {
						<Dots />
					} @catch {
						<p role="alert">{t('message.error')}</p>
					}
				</div>
			</div>
		</div>
	</div>
}

function ReplaysTab({ part, tab, website, replay }: { part: ReplaysPart; tab: string; website: string; replay: string }) @{
	const ready = computed(() => part.tab === tab);
	const grid = computed(() => part.grid);
	const recorded = computed(() => part.tab === 'replays');
	<div style="min-height:inherit">
		<div hidden={ready} style="min-height:inherit"><Dots /></div>
		<div hidden={!ready}>
			<Grid grid={grid} onAction={({ action, row }: { action: string; row: string }) => action === 'play' && go({ replay: row })}>
				<div hidden={!recorded}><ReplayFilter shortest={part.shortest} /></div>
			</Grid>
		</div>
		<ReplayDialog replay={replay} website={website} listed={part.listed} />
	</div>
}

/** Leaves out the recordings that are too short to be worth a look. */
function ReplayFilter({ shortest }: { shortest: string }) @{
	let open = state(false);
	let seconds = state('');
	const title = `${t('label.replay')} ${t('label.filter')}`;
	const text = computed(() => (shortest ? `${title} (${shortest}s+)` : title));
	<div>
		<button type="button" class={button('outline')} onClick={() => {
			seconds = shortest;
			open = true;
		}}><span class="flex flex-row items-center gap-2"><lucide.listfilter class="w-4 h-4" />{text}</span></button>
		<Dialog title={title} width="auto" open={open} onChange={(next: boolean) => (open = next)}>
			<div class="flex flex-col gap-4" style="width:320px" attach={focusWhen(open)}>
				<div class="flex flex-col gap-2">
					<label for="shortest" class={label}>{t('label.min-duration-seconds')}</label>
					<span class="text-sm text-fg-muted">{t('message.replay-min-duration-description')}</span>
					<div role="group" class={fieldBox}>
						<input id="shortest" class={fieldInput} value={seconds} autocomplete="off" autofocus inputmode="numeric" placeholder="10" onInput={(event: InputEvent) => {
							const field = event.currentTarget as HTMLInputElement;
							if (/^\d*$/.test(field.value)) seconds = field.value;
							else field.value = seconds;
						}} />
					</div>
				</div>
				<div class="flex flex-row justify-between items-center gap-[var(--zen-gap)]">
					<button type="button" class={button()} onClick={() => (seconds = '5')}>{t('label.reset')}</button>
					<div class="flex flex-row justify-end items-center gap-[var(--zen-gap)]">
						<button type="button" class={button()} onClick={() => (open = false)}>{t('label.cancel')}</button>
						<button type="button" class={button('primary')} onClick={() => {
							open = false;
							void go({ minDuration: Number(seconds) || 0, page: 1 });
						}}>{t('label.apply')}</button>
					</div>
				</div>
			</div>
		</Dialog>
	</div>
}
