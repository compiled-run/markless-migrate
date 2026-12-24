import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { fieldGroups, newRow } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { button, menuPopup } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { FilterRecord } from './filter-record.tsrx';

const NAME = 'text-sm py-2 px-3 cursor-pointer outline-none rounded text-fg hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start truncate';
const NOTHING = 'text-fg-muted flex flex-row justify-center items-center filter-nothing';

type Offer = { readonly name: string; readonly text: string };

/** What a phone has in place of the list of names: a button that opens it. */
function AddMenu({ groups, onAdd }: { groups: readonly { readonly key: string; readonly label: string; readonly fields: readonly Offer[] }[]; onAdd: (name: string) => void }) @{
	let open = state(false);
	<div class="filter-add-row">
		<popover.root open={open} onChange={(next: boolean) => (open = next)}>
			<popover.trigger class={button('default', 'sm', 'filter-add')} aria-label={t('label.add')}><lucide.plus class="w-4 h-4" /></popover.trigger>
			<popover.content class={`${menuPopup} add-menu`} aria-label={t('label.add')} onClick={(event: MouseEvent) => {
				const name = (event.target as HTMLElement).closest<HTMLElement>('[data-name]')?.dataset.name;
				if (!name) return;
				open = false;
				onAdd(name);
			}}>
				@for (const group of groups; key group.key) {
					<div role="group" aria-label={group.label} class="flex flex-col">
						<div class="text-sm font-bold px-2 py-1.5" hidden={!group.label}>{group.label}</div>
						@for (const field of group.fields; key field.name) {
							<button type="button" class="text-sm px-2 py-1.5 rounded cursor-pointer outline-none hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start text-fg truncate" data-name={field.name} title={field.text}>{field.text}</button>
						}
					</div>
				}
			</popover.content>
		</popover.root>
	</div>
}

/** Filters by the fields every visit has: names on the left, the chosen ones on the right. */
export function FieldFilters() @{
	const form = filterForm();
	const groups = computed(() => fieldGroups(form.without));
	const rows = computed(() => form.rows.filter((row) => row.source === 'field'));
	const add = (name: string) => {
		const field = groups.flatMap((group) => group.fields).find((one) => one.name === name);
		if (field) form.rows = [...form.rows, newRow('field', field.name, field.text)];
	};
	<div class="filter-columns grid">
		<AddMenu groups={groups} onAdd={add} />
		<div class="filter-names flex flex-col border-r border-edge pr-3">
			@for (const group of groups; key group.key) {
				<div role="group" aria-label={group.label} class="flex flex-col mb-5">
					<div class="text-sm font-bold px-2 py-1.5">{group.label}</div>
					@for (const field of group.fields; key field.name) {
						<button type="button" class={NAME} onClick={() => add(field.name)}>{field.text}</button>
					}
				</div>
			}
		</div>
		<div class="flex flex-col gap-4" style="overflow:auto">
			<div class="flex flex-row items-center">
				<Choose value={form.match} label={t('label.match')} width="150px" options={[{ value: 'all', label: t('label.match-all') }, { value: 'any', label: t('label.match-any') }]} onChange={(next: string) => (form.match = next)} />
			</div>
			<div class="flex flex-col gap-4">
				@for (const row of rows; key row.id) {
					<FilterRecord row={row} />
				}
			</div>
			<div class={NOTHING} style="width:100%;min-height:70px;flex-grow:1" hidden={rows.length > 0}>{t('message.nothing-selected')}</div>
		</div>
	</div>
}

/** Filters by what a site sends itself: properties of its events or of its visitors. Asked for once they are looked at (`shown`). */
export function PropertyFilters({ source, shown }: { source: 'event' | 'session'; shown: boolean }) @{
	const form = filterForm();
	const names = computed(async ({ signal }) => (shown && form.website ? loadOffers({ website: form.website, of: `${source}-fields`, event: form.event, scope: form.scope }, signal) : null));
	const offered = computed(() => names ?? []);
	const isEmpty = computed(() => names?.length === 0);
	const rows = computed(() => form.rows.filter((row) => row.source === source));
	const groups = computed(() => [{ key: 'all', label: '', fields: offered.map((one) => ({ name: one.value, text: one.text })) }]);
	const add = (name: string) => {
		const one = offered.find((offer) => offer.value === name);
		if (one) form.rows = [...form.rows, newRow(source, one.value, one.text, one.dataType)];
	};
	<div style="min-height:120px;position:relative">
		@try {
			<div>
				<div class="filter-columns grid" hidden={offered.length === 0}>
					<AddMenu groups={groups} onAdd={add} />
					<div class="filter-names flex flex-col border-r border-edge pr-3">
						@for (const one of offered; key one.value) {
							<button type="button" class={NAME} title={one.text} onClick={() => add(one.value)}>{one.text}</button>
						}
					</div>
					<div class="flex flex-col gap-4" style="overflow:auto">
						<div class="flex flex-col gap-4">
							@for (const row of rows; key row.id) {
								<FilterRecord row={row} />
							}
						</div>
						<div class={NOTHING} style="width:100%;min-height:70px;flex-grow:1" hidden={rows.length > 0}>{t('message.nothing-selected')}</div>
					</div>
				</div>
				<div class={NOTHING} style="width:100%;min-height:70px" hidden={!isEmpty}>{t('message.no-data-available')}</div>
			</div>
		} @pending {
			<Dots />
		} @catch {
			<p role="alert" class="text-sm p-2">{t('message.error')}</p>
		}
	</div>
}
