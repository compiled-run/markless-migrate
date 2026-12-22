// SettingsPageMobile.tsx's InlineEditRow: a label and its value; a tap turns the value into a field, which leaving it or
// Enter saves and Escape drops. It tells the list with a `rowsave` event ({ name, value }), if the value changed.
import { state } from '@markless/core';
import { focusSoon } from '../../lib/popups.ts';

const ITEM = 'group/item flex w-full flex-wrap items-center rounded-md border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted border-transparent gap-2.5 px-3 py-2.5';
const CONTENT = 'flex flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0 [&+[data-slot=item-content]]:flex-none';
const TITLE = 'line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug underline-offset-4 font-normal text-muted-foreground';

export function EditRow({ name, label, value, type }: { name: string; label: string; value: string; type: string }) @{
	// State, not props: where the browser draws the row, a prop made of others is not there (LOG M28).
	let title = state(label);
	let field = state(name);
	let kind = state(type);
	let shown = state(value);
	let editing = state(false);
	const save = (event: Event) => {
		if (!editing) return;
		const el = event.target as HTMLInputElement;
		const text = el.value.trim();
		const row = el.closest('[data-edit-row]')!;
		editing = false;
		if (text === shown) return;
		shown = text;
		row.dispatchEvent(new CustomEvent('rowsave', { bubbles: true, detail: { name: field, value: text } }));
	};
	const key = (event: KeyboardEvent) => {
		if (event.key === 'Enter') {
			event.preventDefault();
			(event.target as HTMLElement).blur();
		} else if (event.key === 'Escape') {
			event.preventDefault();
			editing = false;
		}
	};
	const edit = () => {
		if (editing) return;
		editing = true;
		focusSoon(`[data-edit-row="${field}"] input`);
	};

	<div data-slot="item" data-variant="default" data-size="sm" data-edit-row={name} class={editing ? ITEM : `${ITEM} cursor-pointer`} onClick={edit}>
		<div data-slot="item-content" class={CONTENT}><div data-slot="item-title" class={TITLE}>{title}</div></div>
		<div data-slot="item-actions" class="flex items-center gap-2">
			@if (editing) {
				<input type={kind} value={shown} aria-label={title} class="bg-transparent text-right !text-base outline-none w-48" onFocus={(event: FocusEvent) => (event.target as HTMLInputElement).select()} onBlur={save} onKeyDown={key} />
			} @else {
				<span class="min-h-6 text-base">{shown}</span>
			}
		</div>
	</div>
}
