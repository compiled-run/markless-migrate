// The kit's ArrayInput with SimpleFormIterator as the settings page uses it: one text input a row (and a colour for
// note statuses), Move up and Move down when the list can be reordered, the row's remove button, and Add. The rows are
// state; the fields carry their place in their names, by which the form is read (lib/settings-form.ts `readItems`). Each
// row keeps its item's `value` in a hidden input, so a renamed item keeps its value.
import { computed, state } from '@markless/core';
import { CircleArrowDownIcon } from '../icons/circle-arrow-down.tsrx';
import { CircleArrowUpIcon } from '../icons/circle-arrow-up.tsrx';
import { CirclePlusIcon } from '../icons/circle-plus.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import type { Item } from '../../lib/settings-form.ts';
import { focusRow } from '../../lib/rows.ts';
import { button, input } from '../../lib/ui.ts';

const LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const LI = 'flex flex-row items-start justify-between gap-2 pb-2 border-b border-border last:border-b-0 [&:has(label)>.simple-form-iterator-item-actions]:pt-10';
const COLOR = 'w-9 h-9 shrink-0 cursor-pointer appearance-none rounded border bg-transparent p-0.5 [&::-webkit-color-swatch-wrapper]:cursor-pointer [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:cursor-pointer [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-none [&::-moz-color-swatch]:cursor-pointer [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-none';

export function ListEditor({ name, items, reorder, color }: { name: string; items: Item[]; reorder: boolean; color: boolean }) @{
	let rows = state(items.map((item, key) => ({ key, value: item.value, label: item.label, color: item.color ?? '#000000' })));
	let made = state(items.length);
	/** Typed since, by row. Not drawn from: it is in its field, and goes into the rows as they are moved. */
	let typed = state<Record<number, { label?: string; color?: string }>>({});
	const shown = computed(() => rows.map((row, i) => ({ ...row, i, first: i === 0, last: i === rows.length - 1 })));
	const type = (key: number, fields: { label?: string; color?: string }) => {
		typed = { ...typed, [key]: { ...typed[key], ...fields } };
	};
	const asTyped = () => rows.map((row) => ({ ...row, ...typed[row.key] }));
	const add = () => {
		rows = [...asTyped(), { key: made, value: '', label: '', color: '#000000' }];
		made++;
		focusRow(name, rows.length - 1);
	};
	const remove = (key: number) => {
		rows = asTyped().filter((row) => row.key !== key);
	};
	const move = (i: number, by: number) => {
		const next = asTyped();
		next.splice(i + by, 0, ...next.splice(i, 1));
		rows = next;
		focusRow(name, i + by, by < 0 ? 'Move up' : 'Move down');
	};

	<div data-slot="form-item" class={`ra-input ra-input-${name} w-full flex flex-col gap-2`} role="group" aria-labelledby={`${name}-label`}>
		<label data-slot="label" class={LABEL} id={`${name}-label`}></label>
		<div class="w-full">
			<ul class="p-0 m-0 flex flex-col gap-2" data-list={name}>
				@for (const row of shown; key row.key) {
					<li class={LI}>
						<div class={color ? 'flex flex-1 flex-col sm:flex-row gap-2' : 'flex flex-1 gap-2 flex-col'}>
							<div data-slot="form-item" class={color ? 'grid gap-2 flex-1' : 'grid gap-2'} role="group">
								<input data-slot="form-control" aria-invalid="false" class={input()} name={`${name}.${row.i}.label`} value={row.label} onInput={(event: Event) => type(row.key, { label: (event.target as HTMLInputElement).value })} />
							</div>
							<input type="hidden" name={`${name}.${row.i}.value`} value={row.value} />
							@if (color) {
								<input class={COLOR} type="color" name={`${name}.${row.i}.color`} value={row.color} onInput={(event: Event) => type(row.key, { color: (event.target as HTMLInputElement).value })} />
							}
						</div>
						<div class="simple-form-iterator-item-actions flex flex-row h-9 items-center gap-1">
							@if (reorder) {
								<span class={`button-reorder button-reorder-${name}-${row.i}`}>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Move up" disabled={row.first} data-disabled={row.first ? '' : undefined} class={button('ghost', 'icon')} onClick={() => move(row.i, -1)}>
										<CircleArrowUpIcon cls="h-4 w-4" />
									</button>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Move down" disabled={row.last} data-disabled={row.last ? '' : undefined} class={button('ghost', 'icon')} onClick={() => move(row.i, 1)}>
										<CircleArrowDownIcon cls="h-4 w-4" />
									</button>
								</span>
							}
							<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={() => remove(row.key)}>
								<CircleXIcon cls="h-5 w-5 text-red-500" />
							</button>
						</div>
					</li>
				}
			</ul>
			<div class="flex flex-row items-center gap-2">
				<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon', `button-add button-add-${name}`)} onClick={add}>
					<CirclePlusIcon cls="h-5 w-5" />
				</button>
			</div>
		</div>
	</div>
}
