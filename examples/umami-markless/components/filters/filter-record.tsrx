import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { editorOf, operatorsOf, type Row, withOperator } from '../../lib/fields.ts';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { button, fieldBox, fieldInput, label, menuPopup } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';

const TRIGGER = button('outline', 'md', 'w-full picker');
const ITEM = 'pick text-sm flex items-center justify-between gap-3 px-2 py-1.5 rounded cursor-pointer outline-none w-full focus:bg-interactive hover:bg-interactive bg-transparent border-0 text-start text-fg';

/** One line of a filter form: what, how it is compared, and with what. */
export function FilterRecord({ row, source, websiteId, onChange, onRemove }: { row: Row; source: string; websiteId: string; onChange: (row: Row) => void; onRemove: (id: number) => void }) @{
	const editor = computed(() => editorOf(row));
	const operators = computed(() => operatorsOf(row.dataType));
	const first = computed(() => row.values[0] ?? '');
	<div class="flex flex-col gap-2" style="min-width:0">
		<span class={label} title={row.title}><span class="truncate">{row.title}</span></span>
		<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:minmax(0, 1fr) auto">
			<div class="grid gap-[var(--zen-gap)] cols" style="--cols:minmax(0, 1fr);--cols-md:200px minmax(0, 1fr)">
				<Choose value={row.operator} options={operators} name={t('label.filter')} onChange={(next: string) => onChange(withOperator(row, next))} />
				<div hidden={editor !== 'pick'} style="min-width:0"><ValuePicker row={row} source={source} websiteId={websiteId} onChange={onChange} /></div>
				<div hidden={editor !== 'boolean'}>
					<Choose value={first} options={[{ value: 'true', label: t('label.true') }, { value: 'false', label: t('label.false') }]} name={row.title} onChange={(next: string) => onChange({ ...row, values: [next], texts: [next] })} />
				</div>
				<div hidden={editor === 'pick' || editor === 'boolean'}>
					<div class={fieldBox}><input class={fieldInput} type={editor === 'date' ? 'date' : 'text'} inputmode={editor === 'number' ? 'numeric' : undefined} aria-label={row.title} value={first} onInput={(event: InputEvent) => {
						const value = (event.currentTarget as HTMLInputElement).value;
						onChange({ ...row, values: [value], texts: [value] });
					}} /></div>
				</div>
			</div>
			<div class="flex flex-col justify-start"><button type="button" class={button()} aria-label={`${t('label.remove')} ${row.title}`} onClick={() => onRemove(row.id)}><lucide.x class="w-4 h-4" /></button></div>
		</div>
	</div>
}

function toggled(row: Row, value: string, text: string): Row {
	const at = row.values.indexOf(value);
	if (at >= 0) return { ...row, values: row.values.filter((_, i) => i !== at), texts: row.texts.filter((_, i) => i !== at) };
	return { ...row, values: [...row.values.filter(Boolean), value], texts: [...row.texts.filter(Boolean), text] };
}

function ValuePicker({ row, source, websiteId, onChange }: { row: Row; source: string; websiteId: string; onChange: (row: Row) => void }) @{
	let open = state(false);
	let find = state('');
	const text = computed(() => row.texts.filter(Boolean).join(', ') || 'Select an item');
	const offers = computed(async ({ signal }) => (open ? await loadOffers({ website: websiteId, of: source, name: row.name, dataType: String(row.dataType ?? ''), find }, signal) : []));
	const items = computed(() => offers.map((one) => ({ ...one, on: row.values.includes(one.value) })));
	<popover.root open={open} onChange={(next: boolean) => {
		open = next;
		find = '';
	}}>
		<popover.trigger class={TRIGGER} style="max-width:100%;overflow:hidden"><span class="truncate">{text}</span><lucide.chevrondown class="w-4 h-4" /></popover.trigger>
		<popover.content class={menuPopup} style="width:anchor-size(width);overflow:hidden" aria-label={row.title}>
			<div class="flex flex-col gap-2">
				<div class={fieldBox}>
					<lucide.search class="w-4 h-4 text-fg-muted ms-3" />
					<input type="search" class={fieldInput} autofocus aria-label={t('label.search')} value={find} onInput={(event: InputEvent) => (find = (event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div style="max-height:min(320px, calc(100dvh - 8rem));overflow-y:auto;min-height:70px;position:relative">
					@try {
						<div role="group" aria-label={row.title}>
							@for (const one of items; key one.value) {
								<button type="button" role="menuitemcheckbox" aria-checked={one.on ? 'true' : 'false'} class={ITEM} onClick={() => onChange(toggled(row, one.value, one.text))}>
									<span class="truncate">{one.text}</span><span class="pick-mark"><lucide.check class="w-4 h-4" /></span>
								</button>
							} @empty {
								<div class="text-fg-muted flex flex-row justify-center items-center text-sm" style="min-height:70px">{t('message.no-data-available')}</div>
							}
						</div>
					} @pending {
						<Dots />
					} @catch {
						<p role="alert" class="text-sm p-2">{t('message.error')}</p>
					}
				</div>
			</div>
		</popover.content>
	</popover.root>
}
