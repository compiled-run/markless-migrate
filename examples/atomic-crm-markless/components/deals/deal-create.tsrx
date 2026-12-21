// acrm/deals/DealCreate.tsx with DealInputs.tsx: "Create Deal" in a dialog over the board. Saving creates the deal
// at index 0 of its stage for the signed-in user, moves the other deals of that stage down one (one update each, as
// the original), and goes back to the board. "Create <name>" in Contacts opens the contact sheet.
import { state } from '@markless/core';
import { navigate } from '@markless/router';
import { ChoicesInput } from '../choices-input.tsrx';
import { CompanyInput } from '../company-input.tsrx';
import { ContactSheet } from '../contact-sheet.tsrx';
import { ContactsInput } from '../contacts-input.tsrx';
import { CircleXIcon, SaveIcon, XIcon } from '../icons.tsrx';
import { SelectField } from '../select-field.tsrx';
import { DEAL_CATEGORIES, DEAL_STAGES } from '../../lib/config.ts';
import { create, getList, update } from '../../lib/data.ts';
import { field } from '../../lib/forms.ts';
import { button, dialog, formLabel, input, separator, textarea } from '../../lib/ui.ts';

const CONTENT = 'lg:max-w-4xl overflow-y-auto max-h-9/10 top-1/20 translate-y-0';
const TOOLBAR = 'sticky flex pt-4 pb-4 md:pb-0 bottom-0 bg-linear-to-b from-transparent to-card to-10% flex-row justify-end gap-2';
const DATE = 'ra-input ra-input-expected_closing_date scheme-light dark:scheme-dark relative [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-3 [&::-webkit-calendar-picker-indicator]:opacity-100 appearance-none';
const ids = (value: string) => (value ? value.split(',').map(Number) : []);

export function DealCreate({ meId, sales }: { meId: number; sales: { value: string; label: string }[] }) @{
	let errors = state<string[]>([]);
	let saving = state(false);
	const close = () => void navigate('/deals', { scroll: false });
	const save = async (event: SubmitEvent) => {
		event.preventDefault();
		const form = event.target as HTMLFormElement;
		const missing = [['name', field(form, 'name').trim()], ['company_id', field(form, 'company_id')], ['amount', field(form, 'amount')], ['stage', field(form, 'stage')]].filter(([, v]) => !v).map(([k]) => k!);
		errors = missing;
		if (missing.length) return;
		saving = true;
		try {
			const stage = field(form, 'stage');
			const deal = await create('deals', {
				name: field(form, 'name'),
				description: field(form, 'description') || null,
				company_id: Number(field(form, 'company_id')),
				contact_ids: ids(field(form, 'contact_ids')),
				categories: field(form, 'categories') ? field(form, 'categories').split(',') : [],
				amount: Number(field(form, 'amount')),
				expected_closing_date: field(form, 'expected_closing_date') || null,
				stage,
				sales_id: meId,
				index: 0,
			});
			const others = await getList('deals', { filter: { 'archived_at@is': null }, sort: { field: 'index', order: 'DESC' }, pagination: { page: 1, perPage: 100 } });
			await Promise.all(others.data.filter((d) => d.stage === deal.stage && d.id !== deal.id).map((d) => update('deals', d.id, { index: d.index + 1 })));
			await navigate('/deals', { scroll: false });
		} finally {
			saving = false;
		}
	};

	<div data-base-ui-portal="" data-slot="dialog-portal">
		<div data-open="" role="presentation" data-slot="dialog-overlay" class={dialog.backdrop} aria-hidden="true" onClick={close}></div>
		<div data-open="" role="dialog" tabindex="-1" data-slot="dialog-content" class={dialog.content(CONTENT)} aria-labelledby="deal-create-title" onKeyDown={(event: KeyboardEvent) => event.key === 'Escape' && close()}>
			<h2 id="deal-create-title" data-slot="dialog-title" class="text-xl font-semibold">Create Deal</h2>
			<form onSubmit={save}>
				<div class="flex flex-col gap-10 p-1">
					<div class="flex flex-col gap-4 flex-1">
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error={errors.includes('name') ? 'true' : 'false'} for="deal-name"><span>Name<span aria-hidden="true">{'\u2009*'}</span></span></label>
							<input id="deal-name" data-slot="form-control" aria-invalid={errors.includes('name') ? 'true' : 'false'} class={input()} name="name" />
							<p class="text-sm text-destructive" hidden={!errors.includes('name')}>Required</p>
						</div>
						<div data-slot="form-item" class="grid gap-2" role="group">
							<label data-slot="form-label" class={formLabel()} data-error="false" for="deal-description"><span>Description</span></label>
							<textarea id="deal-description" data-slot="form-control" class={textarea()} rows="3" name="description" aria-invalid="false"></textarea>
						</div>
					</div>
					<div class="flex gap-6 flex-row">
						<div class="flex flex-col gap-4 flex-1">
							<h6 class="text-lg font-semibold">Linked to</h6>
							<CompanyInput id="deal-company" name="company_id" text="Company" initialId={null} initialName="" required={true} />
							<p class="text-sm text-destructive" hidden={!errors.includes('company_id')}>Required</p>
							<ContactsInput id="deal-contacts" name="contact_ids" text="Contacts" initial={[]} />
						</div>
						<div data-orientation="vertical" role="none" data-slot="separator" class={separator()}></div>
						<div class="flex flex-col gap-4 flex-1">
							<h6 class="text-lg font-semibold">Misc</h6>
							<ChoicesInput id="deal-categories" name="categories" text="Categories" choices={DEAL_CATEGORIES} initial={[]} />
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error={errors.includes('amount') ? 'true' : 'false'} for="deal-amount"><span>Budget<span aria-hidden="true">{'\u2009*'}</span></span></label>
								<input id="deal-amount" data-slot="form-control" aria-invalid={errors.includes('amount') ? 'true' : 'false'} class={input()} type="number" step="any" name="amount" value="0" />
							</div>
							<div data-slot="form-item" class="grid gap-2" role="group">
								<label data-slot="form-label" class={formLabel()} data-error="false" for="deal-closing"><span>Expected closing date</span></label>
								<input id="deal-closing" data-slot="form-control" aria-invalid="false" class={input(DATE)} type="date" name="expected_closing_date" />
							</div>
							<SelectField id="deal-stage" name="stage" text="Stage" required={true} options={DEAL_STAGES} initial="opportunity" cls="grid gap-2 w-full min-w-20" clearable={true} />
						</div>
					</div>
				</div>
				<div role="toolbar" class={TOOLBAR}>
					<button type="button" tabindex="0" data-slot="button" class={button('ghost', 'default', 'cursor-pointer')} onClick={close}>
						<CircleXIcon />
						Cancel
					</button>
					<button type="submit" tabindex="0" data-slot="button" disabled={saving} class={button('default', 'default', 'cursor-pointer')}>
						<SaveIcon cls="h-4 w-4" />
						Save
					</button>
				</div>
			</form>
			<button type="button" tabindex="0" data-slot="dialog-close" class={button('ghost', 'icon-sm', 'absolute top-4 right-4')} onClick={close}>
				<XIcon />
				<span class="sr-only">Close</span>
			</button>
		</div>
		<ContactSheet sales={sales} meId={meId} />
	</div>
}
