import { computed, state } from '@markless/core';
import { lucide, popover } from '@markless/ui';
import { editorOf, operatorsOf, type Row, savedProperties, toggled, withOperator } from '../../lib/fields.ts';
import { filterForm } from '../../lib/filter-form.tsrx';
import type { Offered } from '../../server/pages/values.ts';
import { t } from '../../lib/i18n.ts';
import { loadOffers } from '../../lib/offers.ts';
import { button, fieldBox, fieldInput, label, menuPopup } from '../../lib/ui.ts';
import { Choose } from '../choice.tsrx';
import { Dots } from '../loading.tsrx';

const TRIGGER = button('outline', 'md', 'w-full picker');
const ITEM = 'pick text-sm flex items-center justify-between gap-3 px-2 py-1.5 rounded cursor-pointer outline-none w-full focus:bg-interactive hover:bg-interactive bg-transparent border-0 text-start text-fg';

/** One line of a filter form: what, how it is compared, and with what. */
export function FilterRecord({ row }: { row: Row }) @{
	const form = filterForm();
	const change = (next: Row) => (form.rows = form.rows.map((one) => (one.id === next.id ? next : one)));
	const editor = computed(() => editorOf(row));
	const operators = computed(() => operatorsOf(row.dataType));
	const first = computed(() => row.values[0] ?? '');
	<div class="flex flex-col gap-2" style="min-width:0">
		<span class={label} title={row.title}><span class="truncate">{row.title}</span></span>
		<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:minmax(0, 1fr) auto">
			<div class="grid gap-[var(--zen-gap)] cols" style="--cols:minmax(0, 1fr);--cols-md:200px minmax(0, 1fr)">
				<Choose value={row.operator} options={operators} name={t('label.filter')} onChange={(next: string) => change(withOperator(row, next))} />
				<div hidden={editor !== 'pick'} style="min-width:0"><ValuePicker row={row} /></div>
				<div hidden={editor !== 'boolean'}>
					<Choose value={first} options={[{ value: 'true', label: t('label.true') }, { value: 'false', label: t('label.false') }]} name={row.title} onChange={(next: string) => change({ ...row, values: [next], texts: [next] })} />
				</div>
				<div hidden={editor === 'pick' || editor === 'boolean'}>
					<div class={fieldBox}><input class={fieldInput} type={editor === 'date' ? 'date' : 'text'} inputmode={editor === 'number' ? 'numeric' : undefined} aria-label={row.title} value={first} onInput={(event: InputEvent) => {
						const value = (event.currentTarget as HTMLInputElement).value;
						change({ ...row, values: [value], texts: [value] });
					}} /></div>
				</div>
			</div>
			<div class="flex flex-col justify-start"><button type="button" class={button()} aria-label={`${t('label.remove')} ${row.title}`} onClick={() => (form.rows = form.rows.filter((one) => one.id !== row.id))}><lucide.x class="w-4 h-4" /></button></div>
		</div>
	</div>
}

function ValuePicker({ row }: { row: Row }) @{
	const form = filterForm();
	let open = state(false);
	let find = state('');
	const text = computed(() => row.texts.filter(Boolean).join(', ') || 'Select an item');
	let offers = state<readonly Offered[] | null>(null);
	let failed = state(false);
	const ask = async (text: string) => {
		find = text;
		try {
			const answer = await loadOffers({ website: form.website, of: row.source, name: row.name, dataType: String(row.dataType ?? ''), find: text, event: form.event, ...((form.event || form.scope) && { others: JSON.stringify(savedProperties(form.rows.filter((one) => one.id !== row.id), row.source)) }) });
			if (find === text) offers = answer;
		} catch {
			failed = true;
		}
	};
	// One handler for the list: in a row of a row drawn later, a handler gets the inner row but not the outer one (log 22)
	const pick = (event: MouseEvent) => {
		const { value, text = '' } = (event.target as HTMLElement).closest('button')?.dataset ?? {};
		if (value !== undefined) form.rows = form.rows.map((one) => (one.id === row.id ? toggled(one, value, text) : one));
	};
	const items = computed(() => (offers ?? []).map((one) => ({ ...one, on: row.values.includes(one.value) })));
	<popover.root open={open} onChange={(next: boolean) => {
		open = next;
		offers = null;
		failed = false;
		if (next) void ask('');
	}}>
		<popover.trigger class={TRIGGER} style="max-width:100%;overflow:hidden"><span class="truncate">{text}</span><lucide.chevrondown class="w-4 h-4" /></popover.trigger>
		<popover.content class={menuPopup} style="width:anchor-size(width);overflow:hidden" aria-label={row.title}>
			<div class="flex flex-col gap-2">
				<div class={fieldBox}>
					<lucide.search class="w-4 h-4 text-fg-muted ms-3" />
					<input type="search" class={fieldInput} autofocus aria-label={t('label.search')} value={find} onInput={(event: InputEvent) => ask((event.currentTarget as HTMLInputElement).value)} />
				</div>
				<div style="max-height:min(320px, calc(100dvh - 8rem));overflow-y:auto;min-height:70px;position:relative">
					<div role="group" aria-label={row.title} onClick={pick}>
						@for (const one of items; key one.value) {
							<button type="button" role="menuitemcheckbox" aria-checked={one.on ? 'true' : 'false'} class={ITEM} data-value={one.value} data-text={one.text}>
								<span class="truncate">{one.text}</span><span class="pick-mark"><lucide.check class="w-4 h-4" /></span>
							</button>
						}
						<div class="text-fg-muted flex flex-row justify-center items-center text-sm" style="min-height:70px" hidden={offers === null || failed || items.length > 0}>{t('message.no-data-available')}</div>
					</div>
					<div hidden={offers !== null || failed}><Dots /></div>
					<p role="alert" class="text-sm p-2" hidden={!failed}>{t('message.error')}</p>
				</div>
			</div>
		</popover.content>
	</popover.root>
}
