import { computed, state } from '@markless/core';
import { combobox, lucide } from '@markless/ui';
import { t } from '../lib/i18n.ts';
import { fieldBox, fieldInput, label as labelLook, option, popup } from '../lib/ui.ts';

/** A field whose text is the value, with the known values under it, narrowed by what is typed (the kit's ComboBox). */
export function Combo({ label, value, options, disabled = false, placeholder = '', onChange }: { label: string; value: string; options: readonly string[]; disabled?: boolean; placeholder?: string; onChange: (value: string) => void }) @{
	let open = state(false);
	let typed = state('');
	const shown = computed(() => options.filter((one) => one.toLowerCase().includes(typed.toLowerCase())));
	<combobox.root value={value} open={open} disabled={disabled} class="combo flex flex-col gap-2" onChange={(next) => {
		typed = '';
		onChange(String(next));
	}} onInput={(text: string) => {
		typed = text;
		onChange(text);
	}} onOpenChange={(next: boolean) => {
		open = next;
		if (next) typed = '';
	}}>
		<combobox.label class={labelLook}>{label}</combobox.label>
		<div class={fieldBox}>
			<combobox.input class={fieldInput} placeholder={placeholder} />
			<combobox.trigger class="order-last px-2 h-full flex items-center bg-transparent border-0 cursor-pointer text-fg-muted"><lucide.chevrondown class="w-4 h-4" /></combobox.trigger>
		</div>
		<combobox.content class={popup}>
			@for (const one of shown; key one) {
				<combobox.item value={one} class={option}><combobox.itemlabel>{one}</combobox.itemlabel></combobox.item>
			}
			<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={shown.length > 0}>{t('message.no-results-found')}</div>
		</combobox.content>
	</combobox.root>
}
