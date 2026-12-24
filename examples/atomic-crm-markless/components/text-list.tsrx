// The kit's ArrayInput with SimpleFormIterator for a list of texts (a company's links, the user's other addresses): a field
// a row, the row's remove button, Add, and while there are rows the button that clears them. The rows are state;
// what is typed stays in its field, and the form reads the rows as they stand (lib/forms.ts `rowsOf`).
import { state } from '@markless/core';
import { ClearRows } from './clear-rows.tsrx';
import { CirclePlusIcon } from './icons/circle-plus.tsrx';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { button, input } from '../lib/ui.ts';

const LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';

/** A row, its field named by its own key: it stays as it is when another row goes. */
const named = (list: string, key: number, text: string) => ({ key, text, name: `${list}.${key}` });

/** `wrong`: what a row says once the form has found it wrong. `edited`: a row was added or taken out, with the texts there are now. */
export function TextList({ id, name, label, placeholder, items, wrong, edited }: { id: string; name: string; label: string; placeholder: string; items: string[]; wrong: string; edited: (texts: string[]) => void }) @{
	let rows = state(items.map((text, key) => named(name, key, text)));
	let made = state(items.length);
	/** What stands in the fields, but for a row that goes. */
	const texts = (without?: number) =>
		[...document.querySelectorAll<HTMLInputElement>(`#${CSS.escape(id)} [data-list] input`)].filter((field) => field.name !== `${name}.${without}`).map((field) => field.value);
	const add = () => {
		edited([...texts(), '']);
		rows = [...rows, named(name, made, '')];
		made++;
	};
	const remove = (key: number) => {
		edited(texts(key));
		rows = rows.filter((row) => row.key !== key);
	};
	const clear = () => {
		edited([]);
		rows = [];
	};

	<div data-slot="form-item" id={id} class={`ra-input ra-input-${name} w-full flex flex-col gap-2`} role="group" aria-labelledby={`${id}-label`} onRowsclear={clear}>
		<label data-slot="label" class={LABEL} id={`${id}-label`}><span>{label}</span></label>
		<div class="w-full">
			<ul class="p-0 m-0 flex flex-col gap-2" data-list={name}>
				@for (const row of rows; key row.key) {
					<li class="flex flex-row items-start justify-between gap-2 pb-2 border-b border-border last:border-b-0 [&:has(label)>.simple-form-iterator-item-actions]:pt-10">
						<div class="flex flex-1 gap-2 flex-col">
							<div data-slot="form-item" class="grid gap-2" role="group">
								<input data-slot="form-control" placeholder={placeholder || undefined} aria-invalid="false" class={input()} value={row.text} name={row.name} />
								@if (wrong) {
									<p class="text-sm text-destructive" data-wrong="" hidden={true}>{wrong}</p>
								}
							</div>
						</div>
						<div class="simple-form-iterator-item-actions flex flex-row h-9 items-center gap-1">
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
				@if (rows.length) {
					<ClearRows list={id} />
				}
			</div>
		</div>
	</div>
}
