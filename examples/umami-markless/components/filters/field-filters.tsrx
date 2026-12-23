import { computed } from '@markless/core';
import { fieldGroups, newRow } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { FilterRecord } from './filter-record.tsrx';

const NAME = 'text-sm py-2 px-3 cursor-pointer outline-none rounded text-fg hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start truncate';
const NOTHING = 'text-fg-muted flex flex-row justify-center items-center';

/** Filters by the fields every visit has: names on the left, the chosen ones on the right. */
export function FieldFilters() @{
	const form = filterForm();
	const groups = computed(() => fieldGroups(form.without));
	const rows = computed(() => form.rows.filter((row) => row.source === 'field'));
	<div class="filter-columns grid">
		<div class="filter-names flex flex-col border-r border-edge pr-3">
			@for (const group of groups; key group.key) {
				<div role="group" aria-label={group.label} class="flex flex-col mb-5">
					<div class="text-sm font-bold px-2 py-1.5">{group.label}</div>
					@for (const field of group.fields; key field.name) {
						<button type="button" class={NAME} onClick={() => (form.rows = [...form.rows, newRow('field', field.name, field.text)])}>{field.text}</button>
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

/** Filters by what a site sends itself: properties of its events or of its visitors. */
export function PropertyFilters({ source }: { source: 'event' | 'session' }) @{
	const form = filterForm();
	const names = computed(async ({ signal }) => (form.website ? loadOffers({ website: form.website, of: `${source}-fields`, event: form.event, scope: form.scope }, signal) : []));
	const rows = computed(() => form.rows.filter((row) => row.source === source));
	<div style="min-height:120px;position:relative">
		@try {
			<div>
				<div class="filter-columns grid" hidden={names.length === 0}>
					<div class="filter-names flex flex-col border-r border-edge pr-3">
						@for (const one of names; key one.value) {
							<button type="button" class={NAME} title={one.text} onClick={() => (form.rows = [...form.rows, newRow(source, one.value, one.text, one.dataType)])}>{one.text}</button>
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
				<div class={NOTHING} style="width:100%;min-height:70px" hidden={names.length > 0}>{t('message.no-data-available')}</div>
			</div>
		} @pending {
			<Dots />
		} @catch {
			<p role="alert" class="text-sm p-2">{t('message.error')}</p>
		}
	</div>
}
