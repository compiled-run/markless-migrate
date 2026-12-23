// The kit's ArrayInput with SimpleFormIterator as the settings page uses it: one text input a row (and a colour for
// note statuses), Move up and Move down when the list can be reordered, the row's remove button, and Add. Up to 20
// rows; values move between the rows' inputs, as the form library moves them. Each row keeps its item's `value` in a
// hidden input, so a renamed item keeps its value.
import { state } from '@markless/core';
import { CircleArrowDownIcon } from '../icons/circle-arrow-down.tsrx';
import { CircleArrowUpIcon } from '../icons/circle-arrow-up.tsrx';
import { CirclePlusIcon } from '../icons/circle-plus.tsrx';
import { CircleXIcon } from '../icons/circle-x.tsrx';
import { ROWS, type Item } from '../../lib/settings-form.ts';
import { moveRow, removeRow, showRows } from '../../lib/rows.ts';
import { button, input } from '../../lib/ui.ts';

const LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const LI = 'flex flex-row items-start justify-between gap-2 pb-2 border-b border-border last:border-b-0 [&:has(label)>.simple-form-iterator-item-actions]:pt-10';
const COLOR = 'w-9 h-9 shrink-0 cursor-pointer appearance-none rounded border bg-transparent p-0.5 [&::-webkit-color-swatch-wrapper]:cursor-pointer [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:cursor-pointer [&::-webkit-color-swatch]:rounded-sm [&::-webkit-color-swatch]:border-none [&::-moz-color-swatch]:cursor-pointer [&::-moz-color-swatch]:rounded-sm [&::-moz-color-swatch]:border-none';

function at(items: Item[], i: number, key: 'value' | 'label' | 'color'): string {
	return items[i]?.[key] ?? (key === 'color' ? '#000000' : '');
}
/** No line under the last row shown: `last:` counts the hidden ones after it. From here on `showRows` sees to it. */
const line = (items: Item[], i: number) => (i === items.length - 1 ? 'border-bottom-width: 0px;' : '');

export function ListEditor({ name, items, reorder, color }: { name: string; items: Item[]; reorder: boolean; color: boolean }) @{
	let count = state(items.length);
	<div data-slot="form-item" class={`ra-input ra-input-${name} w-full flex flex-col gap-2`} role="group" aria-labelledby={`${name}-label`}>
		<label data-slot="label" class={LABEL} id={`${name}-label`}></label>
		<div class="w-full">
			<ul class="p-0 m-0 flex flex-col gap-2" data-list={name} attach={showRows(count)} onClick={(event: MouseEvent) => moveRow(event)}>
				@for (const i of ROWS; key i) {
					<li class={LI} hidden={i >= count} style={line(items, i)}>
						<div class={color ? 'flex flex-1 flex-col sm:flex-row gap-2' : 'flex flex-1 gap-2 flex-col'}>
							<div data-slot="form-item" class={color ? 'grid gap-2 flex-1' : 'grid gap-2'} role="group">
								<input data-slot="form-control" aria-invalid="false" class={input()} name={`${name}.${i}.label`} value={at(items, i, 'label')} />
							</div>
							<input type="hidden" name={`${name}.${i}.value`} value={at(items, i, 'value')} />
							@if (color) {
								<input class={COLOR} type="color" name={`${name}.${i}.color`} value={at(items, i, 'color')} />
							}
						</div>
						<div class="simple-form-iterator-item-actions flex flex-row h-9 items-center gap-1">
							@if (reorder) {
								<span class={`button-reorder button-reorder-${name}-${i}`}>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Move up" disabled={i === 0} class={button('ghost', 'icon')}>
										<CircleArrowUpIcon cls="h-4 w-4" />
									</button>
									<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Move down" disabled={i >= count - 1} class={button('ghost', 'icon')}>
										<CircleArrowDownIcon cls="h-4 w-4" />
									</button>
								</span>
							}
							<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={(event: MouseEvent) => {
								count = removeRow(event);
							}}>
								<CircleXIcon cls="h-5 w-5 text-red-500" />
							</button>
						</div>
					</li>
				}
			</ul>
			<div class="flex flex-row items-center gap-2">
				<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon', `button-add button-add-${name}`)} onClick={() => (count = Math.min(ROWS.length, count + 1))}>
					<CirclePlusIcon cls="h-5 w-5" />
				</button>
			</div>
		</div>
	</div>
}
