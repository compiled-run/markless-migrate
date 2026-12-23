// The kit's ArrayInput with SimpleFormIterator as the contact's form uses it (ContactInputs.tsx: emails, phone numbers): a
// text and its type a row, the row's remove button, and Add. The rows are state; what is typed stays in its field, and the
// form reads the rows as they stand (lib/forms.ts `rowsOf`).
import { state } from '@markless/core';
import { CirclePlusIcon } from './icons/circle-plus.tsrx';
import { CircleXIcon } from './icons/circle-x.tsrx';
import { SelectField } from './select-field.tsrx';
import { focusRow } from '../lib/rows.ts';
import { button, input } from '../lib/ui.ts';

const LABEL = 'flex items-center gap-2 font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50 peer-data-disabled:cursor-not-allowed peer-data-disabled:opacity-50 text-muted-foreground text-sm';
const TYPES = [
	{ value: 'Work', label: 'Work' },
	{ value: 'Home', label: 'Home' },
	{ value: 'Other', label: 'Other' },
];

export interface Typed {
	readonly text: string;
	readonly type: string;
}

const EMPTY: Typed = { text: '', type: 'Work' };
/** A row, its fields named by its own key: they stay as they are when another row goes. */
const named = (name: string, part: string, key: number, item: Typed) => ({ key, ...item, select: `${name}-${key}`, value: `${name}.${key}.${part}`, kind: `${name}.${key}.type` });

/** `name`: the record's field, `part`: the name of a row's text in it. A new contact starts with one empty row. */
export function TypedList({ formId, name, part, label, placeholder, items }: { formId: string; name: string; part: string; label: string; placeholder: string; items: Typed[] }) @{
	let rows = state((items.length ? items : [EMPTY]).map((item, key) => named(name, part, key, item)));
	let made = state(Math.max(1, items.length));
	const add = () => {
		rows = [...rows, named(name, part, made, EMPTY)];
		made++;
		focusRow(name, rows.length - 1);
	};
	const remove = (key: number) => {
		rows = rows.filter((row) => row.key !== key);
	};

	<div data-slot="form-item" class={`ra-input ra-input-${name} w-full flex flex-col gap-2`} role="group" aria-labelledby={`${formId}-${name}-label`}>
		<label data-slot="label" class={LABEL} id={`${formId}-${name}-label`}><span>{label}</span></label>
		<div class="w-full [&>ul>li]:border-b-0 [&>ul>li]:pb-0">
			<ul class="p-0 m-0 flex flex-col gap-2" data-list={name}>
				@for (const row of rows; key row.key) {
					<li class="flex flex-row items-start justify-between gap-2">
						<div class="flex flex-1 flex-col sm:flex-row gap-2">
							<div data-slot="form-item" class="grid gap-2 w-full" role="group">
								<input data-slot="form-control" placeholder={placeholder} aria-invalid="false" class={input()} value={row.text} name={row.value} />
							</div>
							<SelectField id={row.select} name={row.kind} text="" required={false} options={TYPES} initial={row.type} cls="grid gap-2 w-24 min-w-24" />
						</div>
						<div class="simple-form-iterator-item-actions flex flex-row items-center">
							<button type="button" tabindex="0" data-slot="tooltip-trigger" data-tip="Remove" data-tip-plain="" class={button('ghost', 'icon', 'button-remove')} onClick={() => remove(row.key)}>
								<CircleXIcon cls="h-5 w-5 text-red-500" />
							</button>
						</div>
					</li>
				}
			</ul>
			<div class="flex flex-row items-center gap-2">
				<button type="button" tabindex="0" data-slot="tooltip-trigger" aria-label="Add" data-tip-plain="" class={button('ghost', 'icon')} onClick={add}>
					<CirclePlusIcon cls="h-5 w-5" />
				</button>
			</div>
		</div>
	</div>
}
