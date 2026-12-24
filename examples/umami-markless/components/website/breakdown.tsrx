import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import type { BreakdownPart, BreakdownView } from '../../server/pages/breakdown.ts';
import { fieldGroups } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { loadPart } from '../../lib/parts.ts';
import { button, option } from '../../lib/ui.ts';
import { Dialog } from '../dialog.tsrx';
import { Grid } from '../grid.tsrx';
import { Dots } from '../loading.tsrx';
import { Controls } from './controls.tsrx';
import { FullPanel } from './full-panel.tsrx';

/** The numbers for each combination of a few fields, which the visitor chooses. */
export function Breakdown({ view, search }: { view: BreakdownView; search: string }) @{
	let fields = state('path');
	let choosing = state(false);
	let draft = state('path');
	const website = computed(() => view.site.id);
	const own = computed(() => fields === view.part.fields);
	// One read, not `other ?? view.part`: with that every row stood twice once the page woke (umami-LOG.md, 74)
	const part = computed(async () => (own ? view.part : loadPart('breakdown', { website, query: search }, { fields })));
	<div class="flex flex-col gap-[var(--zen-gap)]">
		<Controls controls={view.controls} search={search} />
		<div class="flex flex-row justify-start items-center">
			<button type="button" class={button('outline')} onClick={() => {
				draft = fields;
				choosing = true;
			}}><span class="flex flex-row items-center gap-[var(--zen-gap)]"><lucide.listcheck class="w-4 h-4" />{t('label.fields')}</span></button>
		</div>
		@try {
			<Rows part={part} fields={fields} />
		} @pending {
			<div style="min-height:900px"><Dots /></div>
		} @catch {
			<p role="alert">{t('message.error')}</p>
		}
		<Dialog title={t('label.fields')} open={choosing} onChange={(open: boolean) => (choosing = open)}>
			<Fields value={draft} onPick={(next: string) => (draft = next)} onClose={() => (choosing = false)} onApply={() => {
				fields = draft;
				choosing = false;
			}} />
		</Dialog>
	</div>
}

function Rows({ part, fields }: { part: BreakdownPart; fields: string }) @{
	const grid = computed(() => part.grid);
	const sheet = computed(() => part.sheet);
	<FullPanel height="900px" file="breakdown" sheet={sheet}>
		<div class="breakdown-rows fades" style="overflow:auto;min-height:0;height:100%" data-fields={fields}><Grid grid={grid} bare={true} plain={true} /></div>
	</FullPanel>
}

/** Which fields to combine; nothing changes before it is applied. */
function Fields({ value, onPick, onClose, onApply }: { value: string; onPick: (value: string) => void; onClose: () => void; onApply: () => void }) @{
	const chosen = computed(() => value.split(',').filter(Boolean));
	const groups = computed(() => fieldGroups('event').map((group) => ({ ...group, fields: group.fields.map((field) => ({ ...field, on: chosen.includes(field.name) })) })));
	<div class="flex flex-col gap-6" style="min-height:236px">
		<div class="flex flex-col gap-3" style="overflow-y:auto;max-height:400px" role="listbox" aria-multiselectable="true" aria-label={t('label.fields')} onClick={(event: MouseEvent) => {
			const name = (event.target as HTMLElement).closest<HTMLElement>('[data-name]')?.dataset.name;
			if (name) onPick((chosen.includes(name) ? chosen.filter((one) => one !== name) : [...chosen, name]).join(','));
		}}>
			@for (const group of groups; key group.key) {
				<div role="group" aria-label={group.label}>
					<div class="px-3 py-2 text-sm font-semibold text-fg-muted">{group.label}</div>
					@for (const field of group.fields; key field.name) {
						<button type="button" role="option" class={`${option} w-full bg-transparent border-0 hover:bg-interactive`} data-name={field.name} aria-selected={field.on ? 'true' : 'false'}>{field.text}<span class="mark-on"><lucide.check class="w-4 h-4" /></span></button>
					}
				</div>
			}
		</div>
		<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:1fr 1fr">
			<button type="button" class={button()} onClick={() => onClose()}>{t('label.cancel')}</button>
			<button type="button" class={button('primary')} onClick={() => onApply()}>{t('label.apply')}</button>
		</div>
	</div>
}
