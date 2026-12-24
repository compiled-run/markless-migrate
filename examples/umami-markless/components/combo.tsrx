import { computed, state } from '@markless/core';
import { lucide } from '@markless/ui';
import { showList, walkList } from '../lib/combo.ts';
import { t } from '../lib/i18n.ts';
import { askAhead, loadOffers } from '../lib/offers.ts';
import { fieldBox, fieldInput, label as labelLook, option, popup } from '../lib/ui.ts';
import { Dots } from './loading.tsrx';

const MONTHS: Readonly<Record<string, string>> = { value: '', error: '' };

/**
 * A field whose text is the value, with the known values under it, narrowed by what is typed. They are given (`options`),
 * or asked for: values of the page's range (`value`) or of six months (`field`), what an event's data holds
 * (`event-fields`, `event`). `pick`: only a known value counts, and it can be cleared.
 * Not the kit's combobox: that one leaves its field empty whatever value it is given (umami-LOG.md, finding 41).
 */
export function Combo({ label = '', name = '', error = '', placeholder = '', pick = false, disabled = false, options, of = '', type = '', eventName = '', value, onChange }: { label?: string; name?: string; error?: string; placeholder?: string; pick?: boolean; disabled?: boolean; options?: readonly string[]; of?: '' | 'value' | 'field' | 'event-fields' | 'event' | 'error'; type?: string; eventName?: string; value: string; onChange: (value: string) => void }) @{
	let open = state(false);
	// The list keeps what it shows while it fades out
	let opened = state(false);
	let typed = state('');
	let offers = state<readonly string[]>([]);
	let asked = state(0);
	// Nothing is said to be missing before the first answer is here
	let answered = state(false);
	const shown = computed(() => (opened ? [...new Set([value ?? '', ...(options ?? offers)])].filter((one) => one && one.toLowerCase().includes(typed.toLowerCase())).map((one) => ({ text: one, on: one === value })) : []));
	// Named: a prop read in a handler that also calls a callback is undefined when the parent only hands it on (umami-LOG.md, 72)
	const ask = computed(() => ({ of, name: type, event: eventName }));
	// Not `!!of`: a prop with a default turns into its default when a handler reads it through a computed (umami-LOG.md, 76)
	const isWaiting = computed(() => !!ask.of && !answered);
	const isEmpty = computed(() => opened && !isWaiting && shown.length === 0);
	const find = async (text: string) => {
		typed = text;
		opened = true;
		if (!ask.of) return;
		const mine = asked + 1;
		asked = mine;
		const found = await loadOffers({ ...ask, find: ask.of === 'event-fields' ? '' : text, months: MONTHS[ask.of] ?? '6' });
		if (asked !== mine) return;
		offers = found.map((one) => one.text);
		answered = true;
	};
	const take = (next: string) => {
		open = false;
		onChange(next);
	};
	<div class="combo flex flex-col gap-2" attach={askAhead(ask)} onFocusout={(event: FocusEvent) => {
		const box = event.currentTarget as HTMLElement;
		if (box.contains(event.relatedTarget as Node | null)) return;
		open = false;
		if (pick) box.querySelector('input')!.value = value;
	}}>
		<span class={labelLook} hidden={!label}>{label}</span>
		<div class={fieldBox}>
			<input type="text" role="combobox" class={fieldInput} autocomplete="off" value={value} placeholder={placeholder} disabled={disabled} aria-label={label || name} aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={open ? 'true' : 'false'} aria-invalid={error ? 'true' : undefined} onClick={() => {
				if (open) return;
				open = true;
				find('');
			}} onInput={(event: InputEvent) => {
				const text = (event.currentTarget as HTMLInputElement).value;
				open = true;
				find(text);
				if (!pick) onChange(text);
			}} onKeydown={(event: KeyboardEvent) => {
				if (event.key === 'Escape') {
					if (!open) return;
					event.preventDefault();
					event.stopPropagation();
					open = false;
				} else if (event.key === 'Enter' && open) {
					event.preventDefault();
					const text = walkList(event);
					if (text) take(text);
				} else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
					event.preventDefault();
					if (open) walkList(event);
					else {
						open = true;
						find('');
					}
				}
			}} />
			<button type="button" class="order-last flex items-center bg-transparent border-0 cursor-pointer text-fg-muted" aria-label={t('label.remove')} hidden={!pick || !value} onClick={() => take('')}><lucide.x class="w-4 h-4" /></button>
			<button type="button" tabindex="-1" class="order-last px-2 h-full flex items-center bg-transparent border-0 cursor-pointer text-fg-muted" aria-label="Show options" disabled={disabled} onClick={(event: MouseEvent) => {
				(event.currentTarget as HTMLElement).parentElement!.querySelector('input')!.focus();
				open = !open;
				if (open) find('');
			}}><lucide.chevrondown class="w-4 h-4" /></button>
		</div>
		<div popover="manual" role="listbox" class={popup} aria-label={label || name} attach={showList(open)} onPointerdown={(event: PointerEvent) => event.preventDefault()} onMousedown={(event: MouseEvent) => event.preventDefault()} onClick={(event: MouseEvent) => {
			const text = (event.target as HTMLElement).closest<HTMLElement>('[role=option]')?.dataset.value;
			if (text) take(text);
		}}>
			<div class="grid gap-1 p-1" role="presentation" hidden={shown.length === 0}>
				@for (const one of shown; key one.text) {
					<div role="option" class={option} data-value={one.text} aria-selected={one.on ? 'true' : 'false'}>{one.text}</div>
				}
			</div>
			<div class="px-2 py-8 text-center text-sm text-fg-muted" hidden={!isEmpty}>{t('message.no-results-found')}</div>
			<div class="py-8" hidden={!isWaiting || shown.length > 0}><Dots /></div>
		</div>
		<span role="alert" class="text-sm text-status-error" hidden={!error}>{error}</span>
	</div>
}
