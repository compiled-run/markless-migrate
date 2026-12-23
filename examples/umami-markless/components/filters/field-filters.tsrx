import { computed } from '@markless/core';
import { fieldGroups, newRow, type Row } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';
import { FilterRecord } from './filter-record.tsrx';

const NAME = 'text-sm py-2 px-3 cursor-pointer outline-none rounded text-fg hover:bg-interactive focus-visible:bg-interactive bg-transparent border-0 text-start truncate';

/** Filters by the fields every visit has: names on the left, the chosen ones on the right. */
export function FieldFilters({ rows, match = '', without = '', websiteId, onChange, onMatch }: { rows: readonly Row[]; match?: string; without?: string; websiteId: string; onChange: (rows: readonly Row[]) => void; onMatch: (match: string) => void }) @{
	const groups = computed(() => fieldGroups(without));
	<div class="filter-columns grid">
		<div class="filter-names flex flex-col border-r border-edge pr-3">
			@for (const group of groups; key group.key) {
				<div role="group" aria-label={group.label} class="flex flex-col mb-5">
					<div class="text-sm font-bold px-2 py-1.5">{group.label}</div>
					@for (const field of group.fields; key field.name) {
						<button type="button" class={NAME} data-name={field.name} onClick={(event: MouseEvent) => {
							const name = (event.currentTarget as HTMLElement).dataset.name!;
							onChange([...rows, newRow(name, field.text)]);
						}}>{field.text}</button>
					}
				</div>
			}
		</div>
		<div class="flex flex-col gap-4" style="overflow:auto">
			<div class="flex flex-row items-center" hidden={!match}>
				<Choose value={match} label={t('label.match')} width="150px" options={[{ value: 'all', label: t('label.match-all') }, { value: 'any', label: t('label.match-any') }]} onChange={(next: string) => onMatch(next)} />
			</div>
			<FilterRows rows={rows} source="field" websiteId={websiteId} onChange={onChange} />
		</div>
	</div>
}

function FilterRows({ rows, source, websiteId, onChange }: { rows: readonly Row[]; source: string; websiteId: string; onChange: (rows: readonly Row[]) => void }) @{
	<div class="flex flex-col gap-4" style="flex:1">
		@for (const row of rows; key row.id) {
			<FilterRecord row={row} source={source} websiteId={websiteId} onChange={(next: Row) => onChange(rows.map((one) => (one.id === next.id ? next : one)))} onRemove={(id: number) => onChange(rows.filter((one) => one.id !== id))} />
		} @empty {
			<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px;flex-grow:1">{t('message.nothing-selected')}</div>
		}
	</div>
}

/** Filters by what a site sends itself: properties of its events or of its visitors. */
export function PropertyFilters({ rows, source, websiteId, onChange }: { rows: readonly Row[]; source: 'event' | 'session'; websiteId: string; onChange: (rows: readonly Row[]) => void }) @{
	const names = computed(async ({ signal }) => loadOffers({ website: websiteId, of: `${source}-fields` }, signal));
	<div style="min-height:120px;position:relative">
		@try {
			@if (names.length > 0) {
				<div class="filter-columns grid">
					<div class="filter-names flex flex-col border-r border-edge pr-3">
						@for (const one of names; key one.value) {
							<button type="button" class={NAME} title={one.text} onClick={() => onChange([...rows, newRow(one.value, one.text, one.dataType)])}>{one.text}</button>
						}
					</div>
					<FilterRows rows={rows} source={source} websiteId={websiteId} onChange={onChange} />
				</div>
			} @else {
				<div class="text-fg-muted flex flex-row justify-center items-center" style="width:100%;min-height:70px">{t('message.no-data-available')}</div>
			}
		} @pending {
			<Dots />
		} @catch {
			<p role="alert" class="text-sm p-2">{t('message.error')}</p>
		}
	</div>
}
